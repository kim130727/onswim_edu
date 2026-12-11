"""Authenticated entry points for the opt-in local Studio workflow."""

from datetime import timedelta
from pathlib import Path
from sqlite3 import DatabaseError, OperationalError

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.db.models import CharField, Q, Value
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce
from django.http import FileResponse
from django.utils import timezone
from rest_framework import parsers, serializers
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from psycopg import Error as PostgresError

from modu_math_web.learning.models import ProblemPublication, StudioEditLease, StudioProblemAssignment, StudioTranslationLink
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin, is_manager
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.problem_bank.editor_core import (
    compile_answer_review, compile_layout_patches, compile_tutor_flow, validate,
)
from modu_math_web.problem_bank.repository import Conflict, encode
from modu_math_web.problem_bank.revision_delta import make_delta
from modu_math_web.problem_bank.studio_merge import StudioMergeConflict, merge_layout_revision
from modu_math_web.problem_bank.studio_assets import StudioAssetStore
from modu_math_web.problem_bank.studio_revisions import RevisionIntegrityError, StudioRevisionStore
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore

from .services.problems import validate_problem_id
from .services.student_preview import preview_from_artifacts


class StudioConflict(APIException):
    status_code = 409


class StudioUnavailable(APIException):
    status_code = 503
    default_detail = "The local Studio database is not ready."


class DraftPatch(serializers.Serializer):
    parent_revision = serializers.IntegerField(min_value=1)
    expected_version = serializers.CharField(max_length=32, allow_null=True)
    patches = serializers.ListField(child=serializers.DictField(), max_length=200, required=False)
    answer_review = serializers.DictField(required=False)
    tutor_flow = serializers.ListField(child=serializers.DictField(), max_length=200, required=False)


class DraftCommit(serializers.Serializer):
    expected_version = serializers.CharField(max_length=32)
    reason = serializers.CharField(max_length=1000)


class ReviewDecision(serializers.Serializer):
    decision = serializers.ChoiceField(choices=("approve", "reject"))
    reason = serializers.CharField(max_length=1000)
    expected_approved = serializers.IntegerField(min_value=1, required=False)


class Page(serializers.Serializer):
    offset = serializers.IntegerField(min_value=0, default=0)
    limit = serializers.IntegerField(min_value=1, max_value=100, default=25)


class PreviewQuery(serializers.Serializer):
    approved = serializers.IntegerField(min_value=1)


class RetentionQuery(serializers.Serializer):
    keep_recent = serializers.IntegerField(min_value=1, max_value=1000, default=10)


class AssetUpload(serializers.Serializer):
    name = serializers.RegexField(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$")
    expected_version = serializers.CharField(max_length=32)
    file = serializers.FileField()
    visibility = serializers.ChoiceField(choices=("editor", "student"), default="editor")


class PreviewGrade(serializers.Serializer):
    revision = serializers.CharField(max_length=32)
    answer = serializers.JSONField(allow_null=True)


class RebaseDraft(serializers.Serializer):
    expected_approved = serializers.IntegerField(min_value=1)


class AssignmentGrant(serializers.Serializer):
    user_id = serializers.IntegerField(min_value=1)
    role = serializers.ChoiceField(choices=StudioProblemAssignment.Role.values)


class AssignmentSearch(serializers.Serializer):
    q = serializers.CharField(min_length=1, max_length=150)


class CatalogPage(Page):
    q = serializers.CharField(required=False, allow_blank=True, max_length=150)
    subject = serializers.CharField(required=False, max_length=32)
    language = serializers.CharField(required=False, max_length=16)
    grade = serializers.IntegerField(required=False, min_value=1, max_value=12)


class TranslationSource(serializers.Serializer):
    source_editor_id = serializers.CharField(max_length=512)


class TranslationReviewed(serializers.Serializer):
    source_revision = serializers.IntegerField(min_value=1)
    translation_revision = serializers.IntegerField(min_value=1)


class LeaseSession(serializers.Serializer):
    session = serializers.UUIDField(required=False)
    force = serializers.BooleanField(default=False)


def _store():
    path = settings.STUDIO_DB_PATH
    postgres = settings.STUDIO_POSTGRES_URL
    if not settings.DEBUG or not (path or postgres) or connection.vendor != "sqlite":
        raise NotFound("Local Studio workflow is disabled.")
    if path and postgres:
        raise StudioUnavailable("Configure either SQLite or local PostgreSQL for Studio.")
    try:
        if postgres:
            return PostgresStudioRevisionStore(postgres)
        return StudioRevisionStore(Path(path))
    except (OSError, ValueError, DatabaseError, PostgresError) as exc:
        raise StudioUnavailable() from exc


def _author(request):
    return f"user:{request.user.pk}"


def _source(request, editor_id, *, edit=True):
    try:
        key = validate_problem_id(editor_id)
    except ValueError as exc:
        raise NotFound("Studio problem not found.") from exc
    paths = [key] if key.endswith(".dsl.py") else [key, f"{key}/problem.dsl.py"]
    publications = list(ProblemPublication.objects.select_related("problem").filter(
        source_path__in=paths,
    ).only("owner_id", "source_path", "problem__problem_id", "problem__language")[:2])
    if len(publications) != 1:
        raise NotFound("Studio problem not found.")
    publication = publications[0]
    if is_admin(request.user):
        return key, publication, True
    roles = set(publication.studio_assignments.filter(user=request.user, active=True).values_list("role", flat=True))
    editor = publication.owner_id == request.user.pk or StudioProblemAssignment.Role.EDITOR in roles
    reviewer = StudioProblemAssignment.Role.REVIEWER in roles
    if not editor and (edit or not reviewer):
        raise NotFound("Studio problem not found.")
    return key, publication, reviewer


def _administrator(request):
    if not is_admin(request.user):
        raise PermissionDenied("Studio administrator permission is required.")


def _values(serializer, data):
    parsed = serializer(data=data)
    parsed.is_valid(raise_exception=True)
    return parsed.validated_data


def _run(action, *args, **kwargs):
    try:
        return action(*args, **kwargs)
    except (Conflict, RevisionIntegrityError) as exc:
        raise StudioConflict(str(exc)) from exc
    except FileNotFoundError as exc:
        raise NotFound(str(exc)) from exc
    except (OperationalError, PostgresError) as exc:
        raise StudioUnavailable() from exc
    except (ValueError, KeyError, TypeError) as exc:
        raise ValidationError(str(exc)) from exc


def _bundle(artifacts):
    return {key: artifacts[key] for key in ("semantic", "solvable", "layout", "renderer", "assets") if key in artifacts}


def _can_write_draft(request, publication):
    lease = StudioEditLease.objects.filter(publication=publication, expires_at__gt=timezone.now()).first()
    if lease and (
        lease.user_id != request.user.pk
        or str(lease.session) != request.headers.get("X-Studio-Edit-Session", "")
    ):
        raise StudioConflict("Another editor or tab temporarily holds the Studio edit lock.")


def _draft_response(store, editor_id, author):
    revision, approved = _run(store.get_approved, editor_id)
    draft = _run(store.get_draft, editor_id, author)
    if draft:
        draft["artifacts"] = _bundle(draft["artifacts"])
    return {"approved_revision": revision, "approved": _bundle(approved), "draft": draft}


@api_view(["GET", "PATCH"])
@permission_classes([IsTeacherOrAdmin])
def studio_draft(request, editor_id):
    store = _store()
    editor_id, publication, _ = _source(request, editor_id)
    author = _author(request)
    if request.method == "PATCH":
        _can_write_draft(request, publication)
        values = _values(DraftPatch, request.data)
        draft = _run(store.get_draft, editor_id, author)
        expected = values["expected_version"]
        parent = values["parent_revision"]
        if (draft["version"] if draft else None) != expected:
            raise StudioConflict("The draft changed in another session.")
        if draft:
            if draft["parent_revision"] != parent:
                raise StudioConflict("The draft is based on a different revision.")
            artifacts = draft["artifacts"]
        else:
            _, artifacts = _run(store.revision_for_user, editor_id, parent, author=author)
        if "patches" in values:
            artifacts, _ = _run(compile_layout_patches, artifacts, values["patches"])
        if "answer_review" in values:
            artifacts = _run(compile_answer_review, artifacts, values["answer_review"])
        if "tutor_flow" in values:
            artifacts = _run(compile_tutor_flow, artifacts, values["tutor_flow"])
        version = _run(
            store.save_draft, editor_id, author, parent_revision=parent, expected_version=expected,
            artifacts=artifacts,
        )
        # A second tab may save immediately after this request. Return exactly
        # the content and version accepted by this write.
        return Response({"version": version, "parent_revision": parent, "artifacts": _bundle(artifacts)})
    return Response(_draft_response(store, editor_id, author))


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_draft_preview(request, editor_id):
    store = _store()
    editor_id, publication, _ = _source(request, editor_id)
    draft = _run(store.get_draft, editor_id, _author(request))
    if draft is None:
        raise NotFound("Save a Studio draft before previewing it.")
    attempt = _values(PreviewGrade, request.data) if request.method == "POST" else None
    if attempt and attempt["revision"] != draft["version"]:
        raise StudioConflict("The saved draft has changed. Reload the preview.")
    problem, content = _run(
        preview_from_artifacts, publication.source_path, publication.problem.language,
        draft["artifacts"], draft["version"], publication.problem.problem_id,
    )
    return Response({"correct": problem.check_answer(attempt["answer"])} if attempt else content)


def _assets():
    if not settings.STUDIO_ASSET_ROOT:
        raise NotFound("Local Studio asset storage is disabled.")
    return StudioAssetStore(settings.STUDIO_ASSET_ROOT)


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
@parser_classes([parsers.MultiPartParser])
def studio_attach_asset(request, editor_id):
    store = _store()
    assets = _assets()
    editor_id, publication, _ = _source(request, editor_id)
    _can_write_draft(request, publication)
    author = _author(request)
    values = _values(AssetUpload, request.data)
    draft = _run(store.get_draft, editor_id, author)
    if not draft or draft["version"] != values["expected_version"]:
        raise StudioConflict("The draft changed. Reload it before attaching an asset.")
    metadata = _run(assets.put, values["file"])
    metadata["visibility"] = values["visibility"]
    artifacts = draft["artifacts"]
    artifacts.setdefault("assets", {})[values["name"]] = metadata
    version = _run(
        store.save_draft, editor_id, author, parent_revision=draft["parent_revision"],
        expected_version=draft["version"], artifacts=artifacts,
    )
    return Response({"version": version, "parent_revision": draft["parent_revision"], "artifacts": _bundle(artifacts)}, status=201)


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_revision_asset(request, editor_id, revision, name):
    store = _store()
    assets = _assets()
    editor_id, _, reviewer = _source(request, editor_id, edit=False)
    _, artifacts = _run(store.revision_for_user, editor_id, revision, author=_author(request), reviewer=reviewer)
    metadata = artifacts.get("assets", {}).get(name)
    if not metadata:
        raise NotFound("The Studio revision does not reference this asset.")
    path = _run(assets.verify, metadata)
    response = FileResponse(path.open("rb"), content_type=metadata["content_type"], as_attachment=True, filename=name)
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_revisions(request, editor_id):
    store = _store()
    editor_id, publication, reviewer = _source(request, editor_id, edit=request.method == "POST")
    author = _author(request)
    if request.method == "POST":
        _can_write_draft(request, publication)
        values = _values(DraftCommit, request.data)
        revision = _run(store.commit, editor_id, author, **values)
        return Response({"revision": revision}, status=201)
    page = _values(Page, request.query_params)
    items = _run(store.revision_history, editor_id, author=author, reviewer=reviewer, **page)
    return Response({"items": [{**item, "can_rebase": item["author"] == author} for item in items]})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_comparison(request, editor_id, revision):
    store = _store()
    editor_id, _, reviewer = _source(request, editor_id, edit=False)
    item, candidate = _run(
        store.revision_for_user, editor_id, revision, author=_author(request), reviewer=reviewer,
    )
    approved_revision, approved = _run(store.get_approved, editor_id)
    return Response({
        "revision": revision,
        "status": item["status"],
        "approved_base": item["approved_base_id"],
        "current_approved": approved_revision,
        "can_decide": is_admin(request.user),
        "approved": _bundle(approved),
        "candidate": _bundle(candidate),
        "changes": make_delta(_bundle(approved), _bundle(candidate)),
    })


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_comparison_preview(request, editor_id, revision):
    store = _store()
    editor_id, publication, reviewer = _source(request, editor_id, edit=False)
    expected = _values(PreviewQuery, request.query_params)["approved"]
    _, candidate = _run(
        store.revision_for_user, editor_id, revision, author=_author(request), reviewer=reviewer,
    )
    approved_revision, approved = _run(store.get_approved, editor_id)
    if expected != approved_revision:
        raise StudioConflict("The approved revision has changed. Reload the comparison.")

    def render(artifacts, source_revision):
        _, content = _run(
            preview_from_artifacts,
            publication.source_path, publication.problem.language, artifacts,
            str(source_revision), publication.problem.problem_id,
        )
        return content

    return Response({"approved": render(approved, approved_revision), "candidate": render(candidate, revision)})


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_submit(request, editor_id, revision):
    store = _store()
    editor_id, _, _ = _source(request, editor_id)
    author = _author(request)
    item, artifacts = _run(store.revision_for_user, editor_id, revision, author=author)
    if item["author"] != author:
        raise PermissionDenied("You can only submit your own Studio revision.")
    _run(validate, artifacts)
    _run(store.submit_for_review, editor_id, revision, author=author)
    return Response({"revision": revision, "status": "submitted"})


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_rebase(request, editor_id, revision):
    store = _store()
    editor_id, publication, _ = _source(request, editor_id)
    _can_write_draft(request, publication)
    author = _author(request)
    expected = _values(RebaseDraft, request.data)["expected_approved"]
    item, authored = _run(store.revision_for_user, editor_id, revision, author=author)
    if item["author"] != author:
        raise PermissionDenied("You can only rebase your own Studio revision.")
    approved_id, current = _run(store.get_approved, editor_id)
    base_id = item["approved_base_id"]
    if approved_id != expected or base_id is None or base_id == approved_id or item["status"] == "approved":
        raise StudioConflict("The revision is not eligible to rebase onto this approval.")
    base = _run(store.get_revision, editor_id, base_id)
    try:
        candidate = merge_layout_revision(base, authored, current)
    except StudioMergeConflict as exc:
        return Response({"detail": str(exc), "conflicts": exc.conflicts}, status=409)
    except (ValueError, KeyError, TypeError) as exc:
        raise ValidationError(str(exc)) from exc
    if encode(candidate) == encode(current):
        raise StudioConflict("The approved revision already contains these changes.")
    version = _run(
        store.save_draft, editor_id, author, parent_revision=approved_id, expected_version=None, artifacts=candidate,
    )
    return Response({"version": version, "parent_revision": approved_id, "artifacts": _bundle(candidate)}, status=201)


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_decision(request, editor_id, revision):
    store = _store()
    _administrator(request)
    editor_id, _, _ = _source(request, editor_id)
    values = _values(ReviewDecision, request.data)
    reviewer = _author(request)
    if values["decision"] == "approve":
        if "expected_approved" not in values:
            raise ValidationError({"expected_approved": "Confirm the revision shown in the review comparison."})
        _, artifacts = _run(store.revision_for_user, editor_id, revision, author=reviewer, reviewer=True)
        _run(validate, artifacts)
        _run(
            store.approve, editor_id, revision, reviewer=reviewer,
            expected_approved=values["expected_approved"], reason=values["reason"],
        )
        status = "approved"
    else:
        _run(store.reject, editor_id, revision, reviewer=reviewer, reason=values["reason"])
        status = "rejected"
    return Response({"revision": revision, "status": status})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_review_queue(request):
    store = _store()
    page = _values(Page, request.query_params)
    editor_ids = None
    if not is_admin(request.user):
        paths = StudioProblemAssignment.objects.filter(
            user=request.user, role=StudioProblemAssignment.Role.REVIEWER, active=True,
        ).exclude(publication__source_path__isnull=True).exclude(
            publication__source_path="",
        ).values_list("publication__source_path", flat=True)
        editor_ids = sorted({key for path in paths for key in (path, path.removesuffix("/problem.dsl.py"))})
        if not editor_ids:
            raise PermissionDenied("Studio reviewer permission is required.")
    return Response({"items": _run(store.review_queue, editor_ids=editor_ids, **page)})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_capabilities(request):
    _store()
    admin = is_admin(request.user)
    reviewer = admin or StudioProblemAssignment.objects.filter(
        user=request.user, role=StudioProblemAssignment.Role.REVIEWER, active=True,
    ).exists()
    return Response({"can_review": reviewer, "can_decide": admin, "assets_enabled": bool(settings.STUDIO_ASSET_ROOT)})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_catalog(request):
    _store()
    filters = _values(CatalogPage, request.query_params)
    rows = ProblemPublication.objects.exclude(source_path__isnull=True).exclude(source_path="").exclude(
        bank_source_present=False,
    ).annotate(
        subject=Coalesce(KeyTextTransform("subject", "problem__catalog_data"), Value("math"), output_field=CharField()),
        title=Coalesce(KeyTextTransform("title", "problem__catalog_data"), "problem__problem_id", output_field=CharField()),
    )
    if not is_admin(request.user):
        rows = rows.filter(Q(owner=request.user) | Q(studio_assignments__user=request.user, studio_assignments__active=True))
    if filters.get("q"):
        term = filters["q"]
        rows = rows.filter(Q(title__icontains=term) | Q(source_path__icontains=term))
    if "subject" in filters:
        rows = rows.filter(subject=filters["subject"])
    if "language" in filters:
        rows = rows.filter(problem__language=filters["language"])
    if "grade" in filters:
        rows = rows.filter(problem__grade=filters["grade"])
    offset, limit = filters["offset"], filters["limit"]
    page = list(rows.order_by("source_path").values(
        "source_path", "problem__language", "problem__grade", "subject", "title", "status",
    ).distinct()[offset:offset + limit + 1])
    return Response({"items": [
        {
            "editor_id": row["source_path"].removesuffix("/problem.dsl.py"),
            "language": row["problem__language"],
            "grade": row["problem__grade"],
            "subject": row["subject"],
            "title": row["title"],
            "status": row["status"],
        }
        for row in page[:limit]
    ], "next_offset": offset + limit if len(page) > limit else None})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_admin_stats(request):
    store = _store()
    _administrator(request)
    return Response(_run(store.storage_summary))


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_retention_preview(request, editor_id):
    store = _store()
    _administrator(request)
    editor_id, _, _ = _source(request, editor_id)
    values = _values(RetentionQuery, request.query_params)
    return Response({"editor_id": editor_id, "candidates": _run(store.preview_prune, editor_id, **values)})


@api_view(["GET", "PUT", "DELETE"])
@permission_classes([IsTeacherOrAdmin])
def studio_edit_lease(request, editor_id):
    _store()
    _, publication, _ = _source(request, editor_id)
    session = None
    if request.method != "GET":
        values = _values(LeaseSession, request.data)
        session = values.get("session")
        if request.method == "DELETE" and values["force"]:
            _administrator(request)
        elif not session:
            raise ValidationError({"session": "An editor session identifier is required."})
        with transaction.atomic():
            ProblemPublication.objects.select_for_update().only("pk").get(pk=publication.pk)
            lease = StudioEditLease.objects.filter(publication=publication).first()
            now = timezone.now()
            active = lease and lease.expires_at > now
            owned = active and lease.user_id == request.user.pk and lease.session == session
            if request.method == "DELETE":
                if active and not (owned or values["force"]):
                    raise StudioConflict("The Studio edit lock is held by another session.")
                if lease:
                    lease.delete()
                return Response(status=204)
            if active and not owned:
                raise StudioConflict("The Studio edit lock is held by another session.")
            StudioEditLease.objects.update_or_create(publication=publication, defaults={
                "user": request.user, "session": session, "expires_at": now + timedelta(seconds=90),
            })
    current = StudioEditLease.objects.filter(
        publication=publication, expires_at__gt=timezone.now(),
    ).select_related("user").first()
    return Response({"lease": None if not current else {
        "username": current.user.get_username(),
        "expires_at": current.expires_at,
        "mine": current.user_id == request.user.pk and str(current.session) == (
            str(session) if session else request.headers.get("X-Studio-Edit-Session")
        ),
    }})


def _translation_state(store, link):
    source = link.source.source_path.removesuffix("/problem.dsl.py")
    translation = link.translation.source_path.removesuffix("/problem.dsl.py")
    revisions = _run(store.approved_revisions, (source, translation))
    current_source, current_translation = revisions[source], revisions[translation]
    return {
        "source_editor_id": source,
        "source_language": link.source.problem.language,
        "translation_language": link.translation.problem.language,
        "current_source_revision": current_source,
        "current_translation_revision": current_translation,
        "reviewed_source_revision": link.source_revision,
        "reviewed_translation_revision": link.translation_revision,
        "needs_review": (
            current_source is None or current_translation is None
            or (link.source_revision, link.translation_revision) != (current_source, current_translation)
        ),
    }


@api_view(["GET", "PUT", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_translation(request, editor_id):
    store = _store()
    _, translation, reviewer = _source(request, editor_id, edit=False)
    if request.method == "PUT":
        _administrator(request)
        requested = _values(TranslationSource, request.data)["source_editor_id"]
        _, source, _ = _source(request, requested, edit=False)
        if source.pk == translation.pk or source.problem.language == translation.problem.language:
            raise ValidationError("Choose a different source problem with a different language.")
        with transaction.atomic():
            list(ProblemPublication.objects.select_for_update().filter(
                pk__in=[source.pk, translation.pk],
            ).order_by("pk").values_list("pk", flat=True))
            if StudioTranslationLink.objects.filter(
                Q(translation=source) | Q(source=translation),
            ).exists():
                raise StudioConflict("Studio requires one original for each group of translations.")
            link, _ = StudioTranslationLink.objects.get_or_create(translation=translation, defaults={"source": source})
            if link.source_id != source.pk:
                link.source = source
                link.source_revision = link.translation_revision = link.reviewed_by = None
                link.save()
            return Response(_translation_state(store, link))

    link = StudioTranslationLink.objects.select_related("source__problem", "translation__problem").filter(
        translation=translation,
    ).first()
    if not link:
        if request.method == "GET":
            return Response(None)
        raise NotFound("This problem is not linked to a Studio translation.")
    state = _translation_state(store, link)
    if request.method == "POST":
        if not reviewer:
            raise PermissionDenied("Studio reviewer permission is required.")
        versions = _values(TranslationReviewed, request.data)
        if (versions["source_revision"], versions["translation_revision"]) != (
            state["current_source_revision"], state["current_translation_revision"],
        ):
            raise StudioConflict("The approved source or translation changed. Reload both revisions.")
        updated = StudioTranslationLink.objects.filter(pk=link.pk, source_id=link.source_id).update(
            source_revision=versions["source_revision"], translation_revision=versions["translation_revision"],
            reviewed_by=request.user,
        )
        if not updated:
            raise StudioConflict("The translation source changed. Reload the link.")
        link.refresh_from_db()
        state = _translation_state(store, link)
    return Response({**state, "can_review": reviewer})


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_assignments(request, editor_id):
    _store()
    _administrator(request)
    _, publication, _ = _source(request, editor_id)
    if request.method == "POST":
        values = _values(AssignmentGrant, request.data)
        user = get_user_model().objects.filter(pk=values["user_id"], is_active=True).first()
        if not is_manager(user):
            raise ValidationError({"user_id": "Select an active teacher or administrator."})
        assignment, _ = StudioProblemAssignment.objects.update_or_create(
            publication=publication, user=user, role=values["role"],
            defaults={"active": True, "updated_by": request.user},
        )
        return Response({"id": assignment.pk, "user_id": user.pk, "role": assignment.role})
    return Response({"items": list(publication.studio_assignments.filter(active=True).order_by(
        "role", "user_id",
    ).values("id", "user_id", "user__username", "role"))})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_assignment_users(request):
    _store()
    _administrator(request)
    term = _values(AssignmentSearch, request.query_params)["q"]
    matches = get_user_model().objects.filter(
        is_active=True, username__icontains=term,
    ).filter(
        Q(is_staff=True) | Q(is_superuser=True) | Q(groups__name="modu_teachers"),
    ).order_by("username").distinct().values("id", "username")[:20]
    return Response({"items": list(matches)})


@api_view(["DELETE"])
@permission_classes([IsTeacherOrAdmin])
def studio_revoke_assignment(request, editor_id, assignment_id):
    _store()
    _administrator(request)
    _, publication, _ = _source(request, editor_id)
    assignment = publication.studio_assignments.filter(pk=assignment_id, active=True).first()
    if not assignment:
        raise NotFound("Studio assignment not found.")
    assignment.active = False
    assignment.updated_by = request.user
    assignment.save(update_fields=["active", "updated_by", "updated_at"])
    return Response(status=204)
