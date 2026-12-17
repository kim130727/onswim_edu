"""Authenticated entry points for the opt-in local Studio workflow."""

from dataclasses import dataclass
from datetime import timedelta
import os
from pathlib import Path, PurePosixPath
import re
from sqlite3 import DatabaseError, OperationalError

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.db.models import CharField, Exists, F, OuterRef, Q
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Coalesce
from django.http import FileResponse
from django.utils import timezone
from rest_framework import parsers, serializers
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import APIException, NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from psycopg import Error as PostgresError

from modu_math_web.learning.models import (
    ProblemPublication, StudioAuditLog, StudioEditLease, StudioProblemAssignment, StudioProblemGroup, StudioReleaseRecord,
    StudioScopeAssignment, StudioSettings, StudioSourceProblem, StudioTranslationLink,
)
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin, is_manager
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.learning.services.review_store import ReviewStoreUnavailable
from modu_math_web.learning.services.review_teacher_auth import reviewable_problem_keys
from modu_math_web.learning.services.studio_taxonomy import with_studio_taxonomy
from modu_math_web.problem_bank.editor_core import (
    compile_answer_review, compile_author_spec, compile_layout_patches, compile_tutor_flow, validate,
)
from modu_math_web.problem_bank.repository import Conflict, encode
from modu_math_web.problem_bank.object_storage import StorageError, StorageQuotaExceededError
from modu_math_web.problem_bank.revision_delta import make_delta
from modu_math_web.problem_bank.studio_merge import StudioMergeConflict, merge_layout_revision
from modu_math_web.problem_bank.studio_assets import StudioAssetStore
from modu_math_web.problem_bank.studio_revisions import RevisionIntegrityError, StudioRevisionStore
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore, is_local_studio_database
from modu_math_web.problem_bank.scoring import (
    VALID_ACTOR_TYPES,
    VALID_ISSUE_TAGS,
    compute_human_score,
    normalize_issue_tags,
    normalize_rubric,
    score_artifacts,
)

from .services.problems import validate_problem_id
from .services.student_preview import preview_from_artifacts


class StudioConflict(APIException):
    status_code = 409


class StudioUnavailable(APIException):
    status_code = 503
    default_detail = "The Studio database is not ready."


@dataclass(frozen=True)
class StudioSource:
    path: str
    problem_id: str
    language: str
    publication: ProblemPublication | None = None


class DraftPatch(serializers.Serializer):
    parent_revision = serializers.IntegerField(min_value=1)
    expected_version = serializers.CharField(max_length=32, allow_null=True)
    patches = serializers.ListField(child=serializers.DictField(), max_length=200, required=False)
    answer_review = serializers.DictField(required=False)
    tutor_flow = serializers.ListField(child=serializers.DictField(), max_length=200, required=False)


class DraftAuthorSpec(serializers.Serializer):
    parent_revision = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    expected_version = serializers.CharField(max_length=32, required=False, allow_null=True)
    spec = serializers.DictField()


class AuthorRevisionInput(serializers.Serializer):
    editor_id = serializers.CharField(max_length=512, required=False, allow_blank=True)
    source_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    problem_id = serializers.CharField(max_length=512, required=False, allow_blank=True)
    title = serializers.CharField(max_length=255, required=False, allow_blank=True)
    reason = serializers.CharField(max_length=1000, required=False, default="MCP auto-author revision")
    expected_revision = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    expected_digest = serializers.CharField(max_length=128, required=False, allow_blank=True, allow_null=True)
    lease_minutes = serializers.IntegerField(min_value=5, max_value=240, required=False, default=30)
    sync_studio_draft = serializers.BooleanField(required=False, default=True)
    spec = serializers.DictField()

    def validate(self, attrs):
        if not attrs.get("editor_id") and not attrs.get("source_id"):
            raise serializers.ValidationError("Provide either 'editor_id' or 'source_id'.")
        return attrs


class DraftCommit(serializers.Serializer):
    expected_version = serializers.CharField(max_length=32)
    reason = serializers.CharField(max_length=1000)
    issue_tags = serializers.ListField(
        child=serializers.ChoiceField(choices=VALID_ISSUE_TAGS),
        max_length=12,
        required=False,
        default=list,
    )
    actor_type = serializers.ChoiceField(choices=VALID_ACTOR_TYPES, required=False, default="human")
    review_ref_id = serializers.IntegerField(min_value=1, required=False, allow_null=True, default=None)


class RevisionScoreInput(serializers.Serializer):
    human_score = serializers.IntegerField(min_value=0, max_value=100, required=False, allow_null=True)
    human_rubric = serializers.DictField(required=False, allow_null=True)
    issue_tags = serializers.ListField(
        child=serializers.ChoiceField(choices=VALID_ISSUE_TAGS),
        max_length=12,
        required=False,
    )
    review_ref_id = serializers.IntegerField(min_value=1, required=False, allow_null=True)


class ImprovementExamplesQuery(serializers.Serializer):
    issue_tag = serializers.ChoiceField(choices=VALID_ISSUE_TAGS, required=False)
    min_delta = serializers.IntegerField(min_value=-100, max_value=100, default=10)
    limit = serializers.IntegerField(min_value=1, max_value=50, default=10)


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
    keep_recent = serializers.IntegerField(min_value=1, max_value=1000, required=False)


class StudioSettingsUpdate(serializers.Serializer):
    max_revisions_per_problem = serializers.IntegerField(min_value=1, max_value=100, required=False)
    snapshot_interval = serializers.IntegerField(min_value=1, max_value=50, required=False)
    rejected_retention_days = serializers.IntegerField(min_value=1, max_value=3650, required=False)
    autosave_interval_seconds = serializers.IntegerField(min_value=10, max_value=600, required=False)
    edit_lease_seconds = serializers.IntegerField(min_value=30, max_value=1800, required=False)
    allow_self_approval = serializers.BooleanField(required=False)
    db_warning_threshold_mb = serializers.IntegerField(min_value=1, max_value=100000, required=False)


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


class ScopeGrant(AssignmentGrant):
    subject = serializers.RegexField(r"^[a-z][a-z0-9_-]{0,31}$", default="", allow_blank=True)
    grade = serializers.IntegerField(min_value=0, max_value=12, default=0)
    language = serializers.RegexField(r"^[a-z][a-z0-9-]{0,15}$", default="", allow_blank=True)
    unit = serializers.CharField(max_length=255, default="", allow_blank=True)
    group_id = serializers.IntegerField(min_value=1, default=None, allow_null=True)

    def validate(self, values):
        if values["unit"] and not (values["subject"] and values["grade"]):
            raise serializers.ValidationError({"unit": "Choose the unit's subject and grade."})
        if not any(values[field] for field in ("subject", "grade", "language", "group_id")):
            raise serializers.ValidationError("Select at least one scope filter.")
        return values


class CatalogPage(Page):
    q = serializers.CharField(required=False, allow_blank=True, max_length=150)
    subject = serializers.CharField(required=False, max_length=32)
    language = serializers.CharField(required=False, max_length=16)
    grade = serializers.IntegerField(required=False, min_value=1, max_value=12)
    unit = serializers.CharField(required=False, max_length=255)


class UnitScope(serializers.Serializer):
    subject = serializers.CharField(max_length=32)
    grade = serializers.IntegerField(min_value=1, max_value=12)
    language = serializers.CharField(required=False, max_length=16)


class GroupListPage(Page):
    active = serializers.BooleanField(default=True)


class GroupName(serializers.Serializer):
    name = serializers.CharField(max_length=120)


class GroupStatus(serializers.Serializer):
    active = serializers.BooleanField()


class GroupMember(serializers.Serializer):
    editor_id = serializers.CharField(max_length=512)


class TranslationSource(serializers.Serializer):
    source_editor_id = serializers.CharField(max_length=512)


class TranslationReviewed(serializers.Serializer):
    source_revision = serializers.IntegerField(min_value=1)
    translation_revision = serializers.IntegerField(min_value=1)


class LeaseSession(serializers.Serializer):
    session = serializers.UUIDField(required=False)
    force = serializers.BooleanField(default=False)


def _store(*, hosted=False):
    if hosted and settings.STUDIO_HOSTED_WORKFLOW:
        try:
            return PostgresStudioRevisionStore(os.environ.get("PROBLEM_BANK_DATABASE_URL", ""), hosted=True)
        except (ValueError, PostgresError) as exc:
            raise StudioUnavailable() from exc
    path = settings.STUDIO_DB_PATH
    postgres = settings.STUDIO_POSTGRES_URL
    if not settings.DEBUG or not (path or postgres) or not is_local_studio_database(connection):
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


def _audit(user, action, *, editor_id="", revision=None, detail=None):
    StudioAuditLog.objects.create(
        actor=user if getattr(user, "is_authenticated", False) else None,
        action=action,
        editor_id=editor_id or "",
        revision=revision,
        detail=detail or {},
    )


def _scope_grants(user, role=None):
    grants = StudioScopeAssignment.objects.filter(user=user, active=True).filter(
        Q(group__isnull=True) | Q(group__active=True),
    )
    if role is not None:
        grants = grants.filter(role=role)
    return grants


def _scope_matches(user, role=None):
    return Exists(_scope_grants(user, role).filter(
        (Q(subject="") | Q(subject=OuterRef("studio_subject")))
        & (Q(grade=0) | Q(grade=OuterRef("problem__grade")))
        & (Q(language="") | Q(language=OuterRef("problem__language")))
        & (Q(unit="") | Q(unit=OuterRef("studio_unit_key")))
        & (Q(group__isnull=True) | Q(group__publications=OuterRef("pk")))
    ))


def _can_review(user):
    role = StudioProblemAssignment.Role.REVIEWER
    return (
        is_admin(user)
        or StudioProblemAssignment.objects.filter(user=user, role=role, active=True).exists()
        or _scope_grants(user, role).exists()
    )


def _source(request, editor_id, *, edit=True):
    try:
        key = validate_problem_id(editor_id)
    except ValueError as exc:
        raise NotFound("Studio problem not found.") from exc
    paths = [key] if key.endswith(".dsl.py") else [key, f"{key}/problem.dsl.py"]
    admin = is_admin(request.user)
    publications = ProblemPublication.objects.select_related("problem").filter(
        source_path__in=paths,
    ).only("owner_id", "source_path", "problem__problem_id", "problem__language")
    if not admin:
        publications = with_studio_taxonomy(publications).annotate(
            scope_editor=_scope_matches(request.user, StudioProblemAssignment.Role.EDITOR),
            scope_reviewer=_scope_matches(request.user, StudioProblemAssignment.Role.REVIEWER),
        )
    publications = list(publications[:2])
    if len(publications) != 1:
        raise NotFound("Studio problem not found.")
    publication = publications[0]
    if admin:
        return key, publication, True
    roles = set(publication.studio_assignments.filter(user=request.user, active=True).values_list("role", flat=True))
    editor = publication.owner_id == request.user.pk or publication.scope_editor or StudioProblemAssignment.Role.EDITOR in roles
    reviewer = publication.scope_reviewer or StudioProblemAssignment.Role.REVIEWER in roles
    if not editor and (edit or not reviewer):
        raise NotFound("Studio problem not found.")
    return key, publication, reviewer


def _workflow_source(request, editor_id, *, edit=True):
    if not settings.STUDIO_HOSTED_WORKFLOW:
        key, publication, reviewer = _source(request, editor_id, edit=edit)
        return key, StudioSource(
            publication.source_path, publication.problem.problem_id, publication.problem.language, publication,
        ), reviewer

    from modu_math_web.problem_bank.views import repository

    try:
        key = validate_problem_id(editor_id)
    except ValueError as exc:
        raise NotFound() from exc
    user = request.user
    admin = is_admin(user)
    identity = getattr(user, "review_teacher_identity", None)
    if not admin and not identity:
        raise NotFound()
    repo = repository()
    if callable(getattr(repo, "get_metadata", None)):
        bank_row = _run(repo.get_metadata, key)
    else:
        rows = _run(repo.editor_catalog)
        bank_row = next((row for row in rows if row["editor_id"] == key), None)
    if bank_row is None:
        raise NotFound()
    if not admin:
        try:
            allowed = reviewable_problem_keys(identity.reviewer_id)
        except ReviewStoreUnavailable as exc:
            raise StudioUnavailable("The review app's editing permissions could not be confirmed.") from exc
        if (bank_row["problem_id"], bank_row["language"]) not in allowed:
            raise NotFound()
    return key, StudioSource(bank_row["source_path"], bank_row["problem_id"], bank_row["language"]), admin


def _ensure_hosted_baseline(store, editor_id):
    if not settings.STUDIO_HOSTED_WORKFLOW or _run(store.approved_revisions, [editor_id])[editor_id] is not None:
        return
    from modu_math_web.problem_bank.views import repository

    bank_problem = _run(repository().get, editor_id)
    _run(
        store.seed_approved_batch, [(editor_id, bank_problem["artifacts"])],
        actor="problem-bank", reason=f"Baseline imported from problem bank revision {bank_problem['revision']}",
        keep_existing=True,
    )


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
    except StorageQuotaExceededError as exc:
        raise StudioUnavailable(str(exc)) from exc
    except StorageError as exc:
        raise StudioUnavailable("콘텐츠 저장소 오류입니다. 저장 상태를 확인하고 다시 시도하세요.") from exc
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
    if publication is None:
        return
    lease = StudioEditLease.objects.filter(publication=publication, expires_at__gt=timezone.now()).first()
    if lease and (
        lease.user_id != request.user.pk
        or str(lease.session) != request.headers.get("X-Studio-Edit-Session", "")
    ):
        raise StudioConflict("Another editor or tab temporarily holds the Studio edit lock.")


def _draft_response(store, editor_id, author, *, summary=False):
    revision, approved = _run(store.get_approved, editor_id)
    draft = _run(store.get_draft, editor_id, author)
    approved_computed = score_artifacts(approved)
    draft_computed = score_artifacts(draft["artifacts"]) if draft else None
    if draft:
        draft["artifacts"] = _bundle(draft["artifacts"])
    return {
        "approved_revision": revision,
        "approved": None if summary else _bundle(approved),
        "draft": draft,
        "score": {
            "editor_id": editor_id,
            "approved_revision": revision,
            "approved_score": approved_computed,
            "draft_version": draft["version"] if draft else None,
            "draft_score": draft_computed,
            "score_delta": (draft_computed["auto_score"] - approved_computed["auto_score"]) if draft_computed else 0,
        },
    }


@api_view(["GET", "PATCH"])
@permission_classes([IsTeacherOrAdmin])
def studio_draft(request, editor_id):
    store = _store(hosted=True)
    editor_id, source, _ = _workflow_source(request, editor_id)
    author = _author(request)
    if request.method == "PATCH":
        _can_write_draft(request, source.publication)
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
    _ensure_hosted_baseline(store, editor_id)
    summary = request.query_params.get("summary") in {"1", "true"}
    return Response(_draft_response(store, editor_id, author, summary=summary))


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_author_draft(request, editor_id):
    """Compile a declarative JSON ProblemAuthorSpec into a validated Studio draft and return auto-score."""
    store = _store(hosted=True)
    editor_id, source, _ = _workflow_source(request, editor_id)
    _can_write_draft(request, source.publication)
    author = _author(request)
    values = _values(DraftAuthorSpec, request.data)

    _ensure_hosted_baseline(store, editor_id)
    draft = _run(store.get_draft, editor_id, author)
    approved_revision, _ = _run(store.get_approved, editor_id)

    parent = values.get("parent_revision") or (draft["parent_revision"] if draft else approved_revision)
    if parent is None:
        raise NotFound("Approved baseline revision is missing for this Studio problem.")

    if "expected_version" in values:
        expected = values["expected_version"]
        if (draft["version"] if draft else None) != expected:
            raise StudioConflict("The draft changed in another session.")
    else:
        expected = draft["version"] if draft else None

    if draft and draft["parent_revision"] != parent:
        raise StudioConflict("The draft is based on a different revision.")

    artifacts = _run(compile_author_spec, source.problem_id, values["spec"])
    version = _run(
        store.save_draft,
        editor_id,
        author,
        parent_revision=parent,
        expected_version=expected,
        artifacts=artifacts,
    )
    draft_score = score_artifacts(artifacts)
    _audit(request.user, "draft.author", editor_id=editor_id)
    return Response({
        "editor_id": editor_id,
        "version": version,
        "parent_revision": parent,
        "slot_count": len(artifacts["layout"].get("slots", [])),
        "draft_score": draft_score,
        "artifacts": _bundle(artifacts),
    })


def _problem_bank_repository():
    from modu_math_web.problem_bank.views import repository

    return repository()


def _find_publication_for_editor_id(editor_id: str) -> ProblemPublication | None:
    paths = [editor_id] if editor_id.endswith(".dsl.py") else [editor_id, f"{editor_id}/problem.dsl.py"]
    return ProblemPublication.objects.filter(source_path__in=paths).first()


def _needs_visual_check(artifacts: dict, draft_score: dict) -> bool:
    auto_score = int(draft_score.get("auto_score", 0))
    metrics = draft_score.get("metrics") or {}
    overlap_count = int(metrics.get("overlap_count", 0))
    slots = (artifacts.get("layout") or {}).get("slots") or []
    has_complex_geometry = any(
        isinstance(slot, dict) and slot.get("kind") in {"polygon", "path"}
        for slot in slots
    )
    return auto_score < 100 or overlap_count > 0 or has_complex_geometry


def _assert_not_approved_for_auto_update(
    editor_id: str,
    *,
    source: StudioSourceProblem | None,
    publication: ProblemPublication | None,
    author: str,
    store=None,
) -> None:
    """Guard 1: Block auto-update on already approved/done/published problems."""
    if source is not None and source.authoring_status == "done":
        raise StudioConflict(
            "이미 최종 승인(done)된 문항은 자동 업데이트할 수 없습니다. "
            "수정이 필요하면 상태를 needs_fix로 변경하세요."
        )
    explicit_needs_fix = source is not None and source.authoring_status == "needs_fix"
    if publication is not None and publication.status in {"published", "archived"} and not explicit_needs_fix:
        raise StudioConflict(
            f"이미 최종 승인/배포({publication.status})된 문항은 자동 업데이트할 수 없습니다."
        )
    if store is not None and not explicit_needs_fix:
        try:
            history = store.revision_history(editor_id, author=author, reviewer=True, limit=25)
        except Exception:
            history = []
        has_human_approval = any(
            row.get("status") == "approved"
            and (row.get("author") not in {"problem-bank", "seed"} or row.get("approved_base") is not None)
            for row in history
        )
        if has_human_approval:
            raise StudioConflict(
                "이미 Studio에서 최종 승인(approved)된 문항은 자동 업데이트할 수 없습니다."
            )


def _try_optional_studio_store():
    try:
        return _store(hosted=True)
    except (NotFound, StudioUnavailable):
        return None


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_author_revision(request):
    """One-click guarded authoring pipeline: compile ProblemAuthorSpec -> B2/DB new web-editor revision.

    Enforces two safety guards:
      1. Blocks auto-overwrite of approved/done/published problems (only unwritten/draft/unreviewed/needs_fix allowed).
      2. Enforces source claim + StudioEditLease + expected_revision/expected_digest optimistic locking.
    Never publishes to B2_PUBLISHED_BUCKET (student app remains untouched until human approval).
    """
    from modu_math_web.problem_bank import object_storage as bank_storage

    values = _values(AuthorRevisionInput, request.data)
    author = _author(request)
    now = timezone.now()
    lease_minutes = values["lease_minutes"]
    reason = (values.get("reason") or "MCP auto-author revision").strip() or "MCP auto-author revision"

    source_id = values.get("source_id")
    raw_editor_id = (values.get("editor_id") or "").strip()
    source_obj: StudioSourceProblem | None = None
    editor_id = ""

    # Step 1: Resolve source & enforce claim lock (Guard 2a)
    with transaction.atomic():
        if source_id is not None:
            source_obj = (
                StudioSourceProblem.objects.select_for_update()
                .select_related("claimed_by")
                .filter(pk=source_id)
                .first()
            )
            if source_obj is None:
                raise NotFound("Source problem not found.")
        elif raw_editor_id:
            try:
                normalized_eid = validate_problem_id(raw_editor_id)
            except ValueError as exc:
                raise ValidationError(str(exc)) from exc
            source_obj = (
                StudioSourceProblem.objects.select_for_update()
                .select_related("claimed_by")
                .filter(editor_id=normalized_eid)
                .first()
            )
            editor_id = normalized_eid

        if source_obj is not None:
            if (
                source_obj.claimed_by_id
                and source_obj.claimed_by_id != request.user.pk
                and source_obj.claim_expires_at
                and source_obj.claim_expires_at > now
            ):
                raise StudioConflict(
                    f"다른 작업자({source_obj.claimed_by.get_username()})가 편집 선점 중입니다."
                )
            if source_obj.authoring_status == "done":
                raise StudioConflict(
                    "이미 최종 승인(done)된 문항은 자동 업데이트할 수 없습니다. "
                    "수정이 필요하면 상태를 needs_fix로 변경하세요."
                )
            if not editor_id and source_obj.editor_id:
                editor_id = source_obj.editor_id
            source_obj.claimed_by = request.user
            source_obj.claimed_at = now
            source_obj.claim_expires_at = now + timedelta(minutes=lease_minutes)
            source_obj.work_state = "mcp_running"
            source_obj.save(
                update_fields=("claimed_by", "claimed_at", "claim_expires_at", "work_state", "updated_at")
            )

    if not editor_id and raw_editor_id:
        try:
            editor_id = validate_problem_id(raw_editor_id)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

    lang = source_obj.language if (source_obj and source_obj.language in {"ko", "uk", "en"}) else "ko"
    if not editor_id and source_obj is not None:
        raw_id = (values.get("problem_id") or "").strip().strip("/")
        title_hint = (values.get("title") or values["spec"].get("title") or source_obj.title or f"source_{source_obj.pk}").strip()[:255]
        if not raw_id:
            safe_stem = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "_", title_hint).strip("_") or f"source_{source_obj.pk}"
            raw_id = f"{lang}/drafts/{safe_stem}_s{source_obj.pk}.dsl.py"
        if not raw_id.endswith(".dsl.py"):
            raw_id = f"{raw_id}.dsl.py"
        try:
            editor_id = validate_problem_id(raw_id)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

    # Step 2: Check publication lease & approved guard (Guard 1 & Guard 2b)
    publication = _find_publication_for_editor_id(editor_id)
    _can_write_draft(request, publication)
    studio_store = _try_optional_studio_store()
    _assert_not_approved_for_auto_update(
        editor_id,
        source=source_obj,
        publication=publication,
        author=author,
        store=studio_store,
    )

    # Step 3: Compile declarative ProblemAuthorSpec (with math presets) & score
    stem = PurePosixPath(editor_id).name.removesuffix(".dsl.py")
    spec = values["spec"]
    title = str(values.get("title") or spec.get("title") or (source_obj.title if source_obj else "") or stem).strip()[:255] or stem
    problem_type = str(spec.get("problem_type") or "authored").strip()[:100] or "authored"
    artifacts = _run(compile_author_spec, stem, spec)
    draft_score = score_artifacts(artifacts)
    needs_visual_check = _needs_visual_check(artifacts, draft_score)

    # Step 4: Save as new revision in Problem Bank (B2 + PostgreSQL/SQLite) with optimistic lock (Guard 2c)
    repo = _run(_problem_bank_repository)
    existing = None
    try:
        existing = repo.get(editor_id)
    except FileNotFoundError:
        existing = None

    expected_rev = values.get("expected_revision")
    expected_dig = (values.get("expected_digest") or "").strip() or None
    created = False
    previous_revision = None

    if existing is None:
        if expected_rev is not None or expected_dig is not None:
            raise StudioConflict("Target problem does not exist for the supplied expected_revision/expected_digest.")
        dsl_source = (
            f"# Authored via studio_author_revision\n"
            f"PROBLEM_ID = {stem!r}\n"
            f"TITLE = {title!r}\n"
        )
        saved = _run(
            repo.create_problem,
            editor_id=editor_id,
            problem_id=stem,
            language=lang,
            source_path=f"examples/problems/{editor_id}",
            title=title,
            problem_type=problem_type,
            artifacts=artifacts,
            dsl_source=dsl_source,
            actor="mcp",
            reason=reason,
        )
        created = True
    else:
        previous_revision = int(existing["revision"])
        if expected_rev is not None and previous_revision != expected_rev:
            raise StudioConflict(
                f"Revision has changed (expected {expected_rev}, current {previous_revision}). Reopen and retry."
            )
        if expected_dig is not None and existing["digest"] != expected_dig:
            raise StudioConflict(
                "Revision digest has changed in another session. Reopen and retry."
            )
        saved = _run(
            repo.save,
            editor_id,
            expected_rev if expected_rev is not None else previous_revision,
            expected_dig if expected_dig is not None else existing["digest"],
            artifacts,
            [{"op": "author_spec", "slot_count": len(artifacts["layout"].get("slots", []))}],
            "mcp",
            reason,
        )

    # Step 5: Optionally sync Studio private draft (best-effort when Studio store is active)
    studio_draft_version = None
    if values.get("sync_studio_draft", True) and studio_store is not None:
        try:
            approved_map = studio_store.approved_revisions([editor_id])
            if approved_map.get(editor_id) is None:
                studio_store.seed_approved_batch(
                    [(editor_id, saved["artifacts"])],
                    actor="problem-bank",
                    reason=f"Baseline imported from problem bank revision {saved['revision']}",
                    keep_existing=True,
                )
            approved_rev, _ = studio_store.get_approved(editor_id)
            existing_draft = studio_store.get_draft(editor_id, author)
            studio_draft_version = studio_store.save_draft(
                editor_id,
                author,
                parent_revision=existing_draft["parent_revision"] if existing_draft else approved_rev,
                expected_version=existing_draft["version"] if existing_draft else None,
                artifacts=artifacts,
            )
        except Exception:
            studio_draft_version = None

    # Step 6: Update StudioSourceProblem link & status
    if source_obj is not None:
        with transaction.atomic():
            locked = StudioSourceProblem.objects.select_for_update().get(pk=source_obj.pk)
            locked.editor_id = editor_id
            if locked.authoring_status in {"unwritten", "needs_fix"}:
                locked.authoring_status = "unreviewed"
            locked.work_state = "in_progress"
            locked.claim_expires_at = timezone.now() + timedelta(minutes=lease_minutes)
            locked.save(
                update_fields=("editor_id", "authoring_status", "work_state", "claim_expires_at", "updated_at")
            )

    _audit(
        request.user,
        "bank.author_revision",
        editor_id=editor_id,
        revision=int(saved["revision"]),
        detail={
            "created": created,
            "previous_revision": previous_revision,
            "source_id": source_obj.pk if source_obj else None,
            "auto_score": draft_score["auto_score"],
            "needs_visual_check": needs_visual_check,
            "reason": reason,
        },
    )

    return Response(
        {
            "editor_id": editor_id,
            "source_id": source_obj.pk if source_obj else None,
            "created": created,
            "revision": int(saved["revision"]),
            "previous_revision": previous_revision,
            "digest": saved["digest"],
            "storage_mode": bank_storage.mode(),
            "content_source": getattr(repo, "last_content_source", None),
            "slot_count": len(artifacts["layout"].get("slots", [])),
            "draft_score": draft_score,
            "needs_visual_check": needs_visual_check,
            "studio_draft_version": studio_draft_version,
            "published_to_students": False,
        },
        status=201 if created else 200,
    )


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_draft_preview(request, editor_id):
    store = _store(hosted=True)
    editor_id, source, _ = _workflow_source(request, editor_id)
    draft = _run(store.get_draft, editor_id, _author(request))
    if draft is None:
        raise NotFound("Save a Studio draft before previewing it.")
    attempt = _values(PreviewGrade, request.data) if request.method == "POST" else None
    if attempt and attempt["revision"] != draft["version"]:
        raise StudioConflict("The saved draft has changed. Reload the preview.")
    problem, content = _run(
        preview_from_artifacts, source.path, source.language,
        draft["artifacts"], draft["version"], source.problem_id,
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


def _ensure_revision_score(store, editor_id, revision_id, artifacts, *, actor_type="human", issue_tags=None, review_ref_id=None):
    existing = _run(store.get_revision_score, revision_id)
    if existing is not None:
        return existing
    computed = score_artifacts(artifacts)
    return _run(
        store.record_revision_score,
        revision_id,
        auto_score=computed["auto_score"],
        auto_breakdown=computed,
        issue_tags=issue_tags,
        actor_type=actor_type,
        review_ref_id=review_ref_id,
    )


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_revisions(request, editor_id):
    store = _store(hosted=True)
    editor_id, source, reviewer = _workflow_source(request, editor_id, edit=request.method == "POST")
    author = _author(request)
    if request.method == "POST":
        _can_write_draft(request, source.publication)
        values = _values(DraftCommit, request.data)
        cfg = StudioSettings.current()
        draft = _run(store.get_draft, editor_id, author)
        parent_id = draft["parent_revision"] if draft else None
        revision = _run(
            store.commit,
            editor_id,
            author,
            expected_version=values["expected_version"],
            reason=values["reason"],
            checkpoint_interval=cfg.snapshot_interval,
        )
        if parent_id is not None:
            parent_art = _run(store.get_revision, editor_id, parent_id)
            _ensure_revision_score(store, editor_id, parent_id, parent_art)
        committed_art = _run(store.get_revision, editor_id, revision)
        computed = score_artifacts(committed_art)
        recorded = _run(
            store.record_revision_score,
            revision,
            auto_score=computed["auto_score"],
            auto_breakdown=computed,
            issue_tags=values.get("issue_tags") or [],
            actor_type=values.get("actor_type") or "human",
            review_ref_id=values.get("review_ref_id"),
        )
        _audit(
            request.user,
            "revision.commit",
            editor_id=editor_id,
            revision=revision,
            detail={
                "reason": values["reason"],
                "auto_score": computed["auto_score"],
                "actor_type": values.get("actor_type") or "human",
                "issue_tags": values.get("issue_tags") or [],
            },
        )
        return Response({"revision": revision, "auto_score": computed["auto_score"], "score": recorded}, status=201)
    page = _values(Page, request.query_params)
    items = _run(store.revision_history, editor_id, author=author, reviewer=reviewer, **page)
    return Response({"items": [{**item, "can_rebase": item["author"] == author} for item in items]})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_comparison(request, editor_id, revision):
    store = _store(hosted=True)
    editor_id, _, reviewer = _workflow_source(request, editor_id, edit=False)
    item, candidate = _run(
        store.revision_for_user, editor_id, revision, author=_author(request), reviewer=reviewer,
    )
    approved_revision, approved = _run(store.get_approved, editor_id)
    approved_score = _run(store.get_revision_score, approved_revision) or {
        "revision_id": approved_revision,
        **score_artifacts(approved),
        "human_score": None,
        "human_rubric": None,
        "issue_tags": [],
        "actor_type": "human",
    }
    candidate_score = _run(store.get_revision_score, revision) or {
        "revision_id": revision,
        **score_artifacts(candidate),
        "human_score": None,
        "human_rubric": None,
        "issue_tags": [],
        "actor_type": "human",
    }
    before_auto = int(approved_score["auto_score"])
    after_auto = int(candidate_score["auto_score"])
    before_human = approved_score.get("human_score")
    after_human = candidate_score.get("human_score")
    return Response({
        "revision": revision,
        "status": item["status"],
        "approved_base": item["approved_base_id"],
        "current_approved": approved_revision,
        "can_decide": is_admin(request.user),
        "approved": _bundle(approved),
        "candidate": _bundle(candidate),
        "changes": make_delta(_bundle(approved), _bundle(candidate)),
        "approved_score": approved_score,
        "candidate_score": candidate_score,
        "score_delta": {
            "auto": after_auto - before_auto,
            "human": (after_human - before_human) if (before_human is not None and after_human is not None) else None,
        },
    })


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_draft_score(request, editor_id):
    store = _store(hosted=True)
    editor_id, _, _ = _workflow_source(request, editor_id, edit=False)
    author = _author(request)
    approved_revision, approved = _run(store.get_approved, editor_id)
    approved_computed = score_artifacts(approved)
    draft = _run(store.get_draft, editor_id, author)
    if draft is None:
        return Response({
            "editor_id": editor_id,
            "approved_revision": approved_revision,
            "approved_score": approved_computed,
            "draft_version": None,
            "draft_score": None,
            "score_delta": 0,
        })
    draft_computed = score_artifacts(draft["artifacts"])
    return Response({
        "editor_id": editor_id,
        "approved_revision": approved_revision,
        "approved_score": approved_computed,
        "draft_version": draft["version"],
        "draft_score": draft_computed,
        "score_delta": draft_computed["auto_score"] - approved_computed["auto_score"],
    })


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_record_revision_score(request, editor_id, revision):
    store = _store(hosted=True)
    editor_id, _, reviewer = _workflow_source(request, editor_id, edit=False)
    _, artifacts = _run(
        store.revision_for_user, editor_id, revision, author=_author(request), reviewer=reviewer,
    )
    values = _values(RevisionScoreInput, request.data)
    rubric = normalize_rubric(values.get("human_rubric")) if "human_rubric" in values else None
    human_score = values.get("human_score")
    if human_score is None and rubric is not None:
        human_score = compute_human_score(rubric)
    tags = normalize_issue_tags(values.get("issue_tags")) if "issue_tags" in values else None
    existing = _run(store.get_revision_score, revision)
    computed = score_artifacts(artifacts) if existing is None else None
    recorded = _run(
        store.record_revision_score,
        revision,
        auto_score=computed["auto_score"] if computed else None,
        auto_breakdown=computed if computed else None,
        human_score=human_score,
        human_rubric=rubric,
        issue_tags=tags,
        review_ref_id=values.get("review_ref_id"),
    )
    return Response(recorded)


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_improvement_examples(request):
    store = _store(hosted=True)
    query = _values(ImprovementExamplesQuery, request.query_params)
    items = _run(
        store.find_improvement_examples,
        issue_tag=query.get("issue_tag"),
        min_delta=query["min_delta"],
        limit=query["limit"],
    )
    return Response({"items": items})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_comparison_preview(request, editor_id, revision):
    store = _store(hosted=True)
    editor_id, source, reviewer = _workflow_source(request, editor_id, edit=False)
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
            source.path, source.language, artifacts,
            str(source_revision), source.problem_id,
        )
        return content

    return Response({"approved": render(approved, approved_revision), "candidate": render(candidate, revision)})


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_submit(request, editor_id, revision):
    store = _store(hosted=True)
    editor_id, _, _ = _workflow_source(request, editor_id)
    author = _author(request)
    item, artifacts = _run(store.revision_for_user, editor_id, revision, author=author)
    if item["author"] != author:
        raise PermissionDenied("You can only submit your own Studio revision.")
    _run(validate, artifacts)
    _run(store.submit_for_review, editor_id, revision, author=author)
    _audit(request.user, "revision.submit", editor_id=editor_id, revision=revision)
    return Response({"revision": revision, "status": "submitted"})


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_rebase(request, editor_id, revision):
    store = _store(hosted=True)
    editor_id, source, _ = _workflow_source(request, editor_id)
    _can_write_draft(request, source.publication)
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
    _administrator(request)
    store = _store(hosted=True)
    editor_id, _, _ = _workflow_source(request, editor_id)
    values = _values(ReviewDecision, request.data)
    reviewer = _author(request)
    if values["decision"] == "approve":
        if "expected_approved" not in values:
            raise ValidationError({"expected_approved": "Confirm the revision shown in the review comparison."})
        item, artifacts = _run(store.revision_for_user, editor_id, revision, author=reviewer, reviewer=True)
        if not StudioSettings.current().allow_self_approval and item["author"] == reviewer:
            raise PermissionDenied("Direct approval of your own revision is disabled by Studio policy.")
        _run(validate, artifacts)
        _run(
            store.approve, editor_id, revision, reviewer=reviewer,
            expected_approved=values["expected_approved"], reason=values["reason"],
        )
        status = "approved"
    else:
        _run(store.reject, editor_id, revision, reviewer=reviewer, reason=values["reason"])
        status = "rejected"
    _audit(request.user, f"revision.{status}", editor_id=editor_id, revision=revision, detail={"reason": values["reason"]})
    return Response({"revision": revision, "status": status})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_review_queue(request):
    store = _store(hosted=True)
    page = _values(Page, request.query_params)
    editor_ids = None
    if not is_admin(request.user):
        if settings.STUDIO_HOSTED_WORKFLOW or not _can_review(request.user):
            raise PermissionDenied("Studio reviewer permission is required.")
        role = StudioProblemAssignment.Role.REVIEWER
        paths = with_studio_taxonomy(
            ProblemPublication.objects.exclude(source_path__isnull=True).exclude(source_path=""),
        ).filter(
            Q(studio_assignments__user=request.user, studio_assignments__role=role, studio_assignments__active=True)
            | Q(_scope_matches(request.user, role)),
        ).values_list("source_path", flat=True).distinct()
        paths = set(paths)
        exact = {path for path in paths if path.endswith(".dsl.py")}
        aliases = (paths - exact) | {path.removesuffix("/problem.dsl.py") for path in exact if path.endswith("/problem.dsl.py")}
        if aliases:
            alternatives = {alias + "/problem.dsl.py" for alias in aliases}
            registered = ProblemPublication.objects.only("source_path").in_bulk(aliases | alternatives, field_name="source_path")
            aliases = {alias for alias in aliases if alias not in registered or alias + "/problem.dsl.py" not in registered}
        editor_ids = sorted(exact | aliases)
        if not editor_ids:
            return Response({"items": []})
    return Response({"items": _run(store.review_queue, editor_ids=editor_ids, **page)})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_capabilities(request):
    _store(hosted=True)
    admin = is_admin(request.user)
    if settings.STUDIO_HOSTED_WORKFLOW and not (admin or getattr(request.user, "review_teacher_identity", None)):
        raise NotFound()
    reviewer = admin if settings.STUDIO_HOSTED_WORKFLOW else _can_review(request.user)
    cfg = StudioSettings.current()
    return Response({
        "can_review": reviewer,
        "can_decide": admin,
        "assets_enabled": not settings.STUDIO_HOSTED_WORKFLOW and bool(settings.STUDIO_ASSET_ROOT),
        "autosave_interval_seconds": cfg.autosave_interval_seconds,
        "edit_lease_seconds": cfg.edit_lease_seconds,
        "allow_self_approval": cfg.allow_self_approval,
    })


def _catalog_rows(user, filters):
    rows = with_studio_taxonomy(ProblemPublication.objects.exclude(
        source_path__isnull=True,
    ).exclude(source_path="").exclude(bank_source_present=False))
    if not is_admin(user):
        rows = rows.filter(
            Q(owner=user) | Q(studio_assignments__user=user, studio_assignments__active=True)
            | Q(_scope_matches(user)),
        )
    if filters.get("subject"):
        rows = rows.filter(studio_subject=filters["subject"])
    if filters.get("language"):
        rows = rows.filter(problem__language=filters["language"])
    if filters.get("grade"):
        rows = rows.filter(problem__grade=filters["grade"])
    if filters.get("unit"):
        rows = rows.filter(studio_unit_key=filters["unit"])
    if filters.get("group_id"):
        rows = rows.filter(studio_groups__pk=filters["group_id"])
    return rows


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_unit_options(request):
    _store()
    filters = _values(UnitScope, request.query_params)
    rows = _catalog_rows(request.user, filters).exclude(studio_unit_key="").annotate(
        unit=F("studio_unit_key"), label=F("studio_unit_title"),
    )
    return Response({"items": list(rows.values("unit", "label").order_by("unit").distinct())})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_catalog(request):
    _store()
    filters = _values(CatalogPage, request.query_params)
    rows = _catalog_rows(request.user, filters).annotate(
        subject=F("studio_subject"), unit_label=F("studio_unit_title"),
        title=Coalesce(KeyTextTransform("title", "problem__catalog_data"), "problem__problem_id", output_field=CharField()),
    )
    if filters.get("q"):
        term = filters["q"]
        rows = rows.filter(Q(title__icontains=term) | Q(source_path__icontains=term))
    offset, limit = filters["offset"], filters["limit"]
    page = list(rows.order_by("source_path").values(
        "source_path", "problem__language", "problem__grade", "subject", "unit_label", "title", "status",
    ).distinct()[offset:offset + limit + 1])
    return Response({"items": [
        {
            "editor_id": row["source_path"].removesuffix("/problem.dsl.py"),
            "language": row["problem__language"],
            "grade": row["problem__grade"],
            "subject": row["subject"],
            "unit_label": row["unit_label"],
            "title": row["title"],
            "status": row["status"],
        }
        for row in page[:limit]
    ], "next_offset": offset + limit if len(page) > limit else None})


def _serialize_studio_settings(cfg):
    return {
        "max_revisions_per_problem": cfg.max_revisions_per_problem,
        "snapshot_interval": cfg.snapshot_interval,
        "rejected_retention_days": cfg.rejected_retention_days,
        "autosave_interval_seconds": cfg.autosave_interval_seconds,
        "edit_lease_seconds": cfg.edit_lease_seconds,
        "allow_self_approval": cfg.allow_self_approval,
        "db_warning_threshold_mb": cfg.db_warning_threshold_mb,
        "updated_by": cfg.updated_by.get_username() if cfg.updated_by_id else None,
        "updated_at": cfg.updated_at,
    }


@api_view(["GET", "PATCH"])
@permission_classes([IsTeacherOrAdmin])
def studio_admin_settings(request):
    _store()
    _administrator(request)
    if request.method == "PATCH":
        values = _values(StudioSettingsUpdate, request.data)
        with transaction.atomic():
            cfg, _ = StudioSettings.objects.select_for_update().get_or_create(pk=1)
            for field, value in values.items():
                setattr(cfg, field, value)
            if values:
                cfg.updated_by = request.user
                cfg.save()
                _audit(request.user, "settings.update", detail={"fields": sorted(values.keys())})
        cfg = StudioSettings.current()
        return Response(_serialize_studio_settings(cfg))
    return Response(_serialize_studio_settings(StudioSettings.current()))


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_admin_editors(request):
    store = _store()
    _administrator(request)
    activity = _run(store.editor_activity)
    user_ids = set()
    for row in activity:
        author = row["author"]
        if author.startswith("user:") and author[5:].isdigit():
            user_ids.add(int(author[5:]))

    direct_counts = {}
    for uid in StudioProblemAssignment.objects.filter(active=True).values_list("user_id", flat=True):
        direct_counts[uid] = direct_counts.get(uid, 0) + 1
        user_ids.add(uid)

    scope_counts = {}
    for uid in StudioScopeAssignment.objects.filter(active=True).values_list("user_id", flat=True):
        scope_counts[uid] = scope_counts.get(uid, 0) + 1
        user_ids.add(uid)

    users = get_user_model().objects.filter(pk__in=user_ids).only("id", "username", "is_staff", "is_superuser")
    usernames = {u.pk: u.get_username() for u in users}
    activity_by_author = {row["author"]: row for row in activity}
    items = []
    seen = set()
    for uid in sorted(user_ids):
        key = f"user:{uid}"
        seen.add(key)
        row = activity_by_author.get(key, {})
        items.append({
            "author": key,
            "username": usernames.get(uid, key),
            "assigned_problems": direct_counts.get(uid, 0),
            "assigned_scopes": scope_counts.get(uid, 0),
            "drafts": row.get("drafts", 0),
            "commits": row.get("commits", 0),
            "submitted": row.get("submitted", 0),
            "approved": row.get("approved", 0),
            "rejected": row.get("rejected", 0),
        })
    for row in activity:
        if row["author"] not in seen:
            items.append({
                "author": row["author"],
                "username": row["author"],
                "assigned_problems": 0,
                "assigned_scopes": 0,
                **{k: row[k] for k in ("drafts", "commits", "submitted", "approved", "rejected")},
            })
    items.sort(key=lambda item: (-item["commits"], -item["drafts"], -item["assigned_problems"], item["username"]))
    return Response({"total_editors": len(items), "items": items})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_admin_audit_logs(request):
    _store()
    _administrator(request)
    page = _values(Page, request.query_params)
    offset, limit = page["offset"], page["limit"]
    qs = StudioAuditLog.objects.select_related("actor")
    action = (request.query_params.get("action") or "").strip()
    if action:
        qs = qs.filter(action=action)
    rows = list(qs[offset:offset + limit + 1])
    return Response({
        "items": [
            {
                "id": row.pk,
                "actor": row.actor.get_username() if row.actor_id else None,
                "action": row.action,
                "editor_id": row.editor_id,
                "revision": row.revision,
                "detail": row.detail,
                "created_at": row.created_at,
            }
            for row in rows[:limit]
        ],
        "next_offset": offset + limit if len(rows) > limit else None,
    })


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_admin_stats(request):
    store = _store()
    _administrator(request)
    summary = _run(store.storage_summary)
    from modu_math_web.problem_bank.object_storage import mode, ledger, usage
    if mode() != "local":
        from contextlib import closing
        from django.db.models import Sum
        from modu_math_web.learning.services.content_gateway import projections, eligible
        try:
            with closing(ledger()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                stats = usage(db)
            current = projections()
            summary["objects"] = {
                **stats,
                "published": current.count(),
                "pending": eligible().exclude(pk__in=current.values("problem_id")).count(),
                "download": current.aggregate(n=Sum("size"))["n"] or 0,
            }
        except Exception:
            summary["storage_unavailable"] = True
    cfg = StudioSettings.current()
    total_bytes = int(summary.get("revision_bytes", 0)) + int(summary.get("approved_bytes", 0))
    threshold_bytes = cfg.db_warning_threshold_mb * 1024 * 1024
    return Response({
        **summary,
        "total_bytes": total_bytes,
        "db_warning_threshold_mb": cfg.db_warning_threshold_mb,
        "storage_warning": total_bytes >= threshold_bytes,
    })


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_release_history(request):
    _store()
    _administrator(request)
    page = _values(Page, request.query_params)
    offset, limit = page["offset"], page["limit"]
    items = list(StudioReleaseRecord.objects.values(
        "build_id", "manifest_version", "restores_build_id", "problem_count", "review_problem_count",
        "prepared_at", "web_prepared_at", "student_applied_at", "student_web_verified_at", "student_web_url",
        "review_registered_at",
    )[offset:offset + limit + 1])
    return Response({"items": items[:limit], "next_offset": offset + limit if len(items) > limit else None})


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_retention_preview(request, editor_id):
    store = _store()
    _administrator(request)
    editor_id, _, _ = _source(request, editor_id)
    values = _values(RetentionQuery, request.query_params)
    keep_recent = values.get("keep_recent") or StudioSettings.current().max_revisions_per_problem
    return Response({
        "editor_id": editor_id,
        "keep_recent": keep_recent,
        "candidates": _run(store.preview_prune, editor_id, keep_recent=keep_recent),
    })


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
                    held_by = lease.user.get_username() if values["force"] else None
                    lease.delete()
                    if values["force"]:
                        _audit(request.user, "lease.force_release", editor_id=editor_id, detail={"held_by": held_by})
                return Response(status=204)
            if active and not owned:
                raise StudioConflict("The Studio edit lock is held by another session.")
            lease_seconds = StudioSettings.current().edit_lease_seconds
            StudioEditLease.objects.update_or_create(publication=publication, defaults={
                "user": request.user, "session": session, "expires_at": now + timedelta(seconds=lease_seconds),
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


@api_view(["GET", "PATCH"])
@permission_classes([IsTeacherOrAdmin])
def studio_locale(request, editor_id):
    from modu_math_web.problem_bank.pg_repository import PostgresRepository
    from modu_math_web.problem_bank.studio_locales import catalog

    _administrator(request)
    if not settings.STUDIO_HOSTED_WORKFLOW or not editor_id.startswith("uk/"):
        raise NotFound()
    repo = _run(PostgresRepository, os.environ.get("PROBLEM_BANK_DATABASE_URL", ""))
    update = request.data if request.method == "PATCH" else None
    return Response(_run(catalog, repo, editor_id, _author(request), update))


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
        _audit(
            request.user, "assignment.grant", editor_id=editor_id,
            detail={"user": user.get_username(), "role": assignment.role},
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


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_scope_assignments(request):
    _store()
    _administrator(request)
    fields = (
        "id", "user_id", "user__username", "role", "subject", "grade", "language", "unit",
        "group_id", "group__name", "group__active",
    )
    if request.method == "POST":
        values = _values(ScopeGrant, request.data)
        user = get_user_model().objects.filter(pk=values["user_id"], is_active=True).first()
        if not is_manager(user):
            raise ValidationError({"user_id": "Select an active teacher or administrator."})
        if values["group_id"] and not StudioProblemGroup.objects.filter(pk=values["group_id"], active=True).exists():
            raise ValidationError({"group_id": "Select an active Studio problem group."})
        if values["unit"] and not _catalog_rows(request.user, values).exists():
            raise ValidationError({"unit": "Select a unit from the matching Studio catalog."})
        assignment, _ = StudioScopeAssignment.objects.update_or_create(
            **values, defaults={"active": True, "updated_by": request.user},
        )
        return Response(StudioScopeAssignment.objects.values(*fields).get(pk=assignment.pk))
    page = _values(Page, request.query_params)
    offset, limit = page["offset"], page["limit"]
    rows = list(StudioScopeAssignment.objects.filter(active=True).order_by("id").values(*fields)[offset:offset + limit + 1])
    return Response({"items": rows[:limit], "next_offset": offset + limit if len(rows) > limit else None})


@api_view(["DELETE"])
@permission_classes([IsTeacherOrAdmin])
def studio_revoke_scope_assignment(request, assignment_id):
    _store()
    _administrator(request)
    updated = StudioScopeAssignment.objects.filter(pk=assignment_id, active=True).update(
        active=False, updated_by=request.user, updated_at=timezone.now(),
    )
    if not updated:
        raise NotFound("Studio assignment not found.")
    return Response(status=204)


def _problem_group(group_id):
    group = StudioProblemGroup.objects.filter(pk=group_id).first()
    if not group:
        raise NotFound("Studio problem group not found.")
    return group


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_problem_groups(request):
    _store()
    _administrator(request)
    if request.method == "POST":
        name = _values(GroupName, request.data)["name"]
        group, created = StudioProblemGroup.objects.get_or_create(name=name, defaults={"updated_by": request.user})
        return Response({"id": group.pk, "name": group.name, "active": group.active}, status=201 if created else 200)
    page = _values(GroupListPage, request.query_params)
    rows = StudioProblemGroup.objects.filter(active=page["active"])
    offset, limit = page["offset"], page["limit"]
    items = list(rows.order_by("name", "pk").values("id", "name", "active")[offset:offset + limit + 1])
    return Response({"items": items[:limit], "next_offset": offset + limit if len(items) > limit else None})


@api_view(["PATCH"])
@permission_classes([IsTeacherOrAdmin])
def studio_problem_group_status(request, group_id):
    _store()
    _administrator(request)
    group = _problem_group(group_id)
    group.active = _values(GroupStatus, request.data)["active"]
    group.updated_by = request.user
    group.save(update_fields=["active", "updated_by", "updated_at"])
    return Response({"id": group.pk, "name": group.name, "active": group.active})


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_problem_group_members(request, group_id):
    _store()
    _administrator(request)
    group = _problem_group(group_id)
    if request.method == "POST":
        editor_id = _values(GroupMember, request.data)["editor_id"]
        _, publication, _ = _source(request, editor_id)
        group.publications.add(publication)
        return Response(status=204)
    page = _values(Page, request.query_params)
    offset, limit = page["offset"], page["limit"]
    items = list(group.publications.annotate(
        title=Coalesce(
            KeyTextTransform("title", "problem__catalog_data"), "problem__problem_id", output_field=CharField(),
        ),
    ).order_by("source_path", "pk").values("id", "source_path", "title")[offset:offset + limit + 1])
    return Response({"items": items[:limit], "next_offset": offset + limit if len(items) > limit else None})


@api_view(["DELETE"])
@permission_classes([IsTeacherOrAdmin])
def studio_remove_problem_group_member(request, group_id, publication_id):
    _store()
    _administrator(request)
    group = _problem_group(group_id)
    group.publications.remove(publication_id)
    return Response(status=204)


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
