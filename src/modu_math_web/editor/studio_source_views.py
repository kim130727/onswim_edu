"""Studio source image management API (list, stats, small web import, claim/release, link, immutable blob serving)."""

from __future__ import annotations

from datetime import timedelta
from hashlib import sha256
import os
from pathlib import PurePosixPath
import re

from django.db import transaction
from django.db.models import Count, Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import parsers, status
from rest_framework.decorators import api_view, parser_classes, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response

from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.learning.services.review_store import (
    ReviewStoreUnavailable,
    review_read_mode,
    review_store,
)
from modu_math_web.problem_bank.object_storage import StorageError, StorageQuotaExceededError
from modu_math_web.problem_bank.source_images import (
    convert_source_image,
    put_source_blob,
    read_source_blob,
)

from .services.problems import validate_problem_id

MAX_WEB_IMPORT_FILES = 50
DEFAULT_CLAIM_MINUTES = 30
_HEX64 = re.compile(r"^[0-9a-f]{64}$")


def _blob_url(kind: str, digest_hex: str) -> str:
    if not digest_hex:
        return ""
    return f"/api/editor/studio/sources/blobs/{kind}/{digest_hex}.webp"


def _serialize_source(item: StudioSourceProblem) -> dict:
    now = timezone.now()
    claim_active = bool(
        item.claimed_by_id
        and item.claim_expires_at
        and item.claim_expires_at > now
    )
    return {
        "id": item.pk,
        "editor_id": item.editor_id,
        "title": item.title,
        "subject": item.subject,
        "grade": item.grade,
        "semester": item.semester,
        "unit": item.unit,
        "language": item.language,
        "image_key": item.image_key,
        "thumbnail_key": item.thumbnail_key,
        "image_hash": item.image_hash,
        "thumbnail_hash": item.thumbnail_hash,
        "image_url": _blob_url("source", item.image_hash),
        "thumbnail_url": _blob_url("thumb", item.thumbnail_hash),
        "compression_mode": item.compression_mode,
        "image_width": item.image_width,
        "image_height": item.image_height,
        "image_size": item.image_size,
        "thumbnail_size": item.thumbnail_size,
        "source_reference": item.source_reference,
        "license_status": item.license_status,
        "authoring_status": item.authoring_status,
        "work_state": item.work_state if claim_active or item.work_state != "claimed" else "idle",
        "assigned_to": item.assigned_to.get_username() if item.assigned_to_id else None,
        "claimed_by": item.claimed_by.get_username() if claim_active else None,
        "claim_expires_at": item.claim_expires_at.isoformat() if claim_active and item.claim_expires_at else None,
        "created_at": item.created_at.isoformat(),
        "updated_at": item.updated_at.isoformat(),
    }


def _bounded_int(raw: str | None, default: int, minimum: int, maximum: int) -> int:
    try:
        value = int(raw) if raw is not None and raw != "" else default
    except (TypeError, ValueError):
        return default
    return max(minimum, min(maximum, value))


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_sources_list(request):
    qs = StudioSourceProblem.objects.select_related("assigned_to", "claimed_by")

    status_filter = (request.GET.get("status") or "").strip()
    if status_filter and status_filter != "all":
        qs = qs.filter(authoring_status=status_filter)

    for param, field in (
        ("subject", "subject"),
        ("grade", "grade"),
        ("semester", "semester"),
        ("unit", "unit"),
        ("language", "language"),
    ):
        val = (request.GET.get(param) or "").strip()
        if val:
            qs = qs.filter(**{field: val})

    query = (request.GET.get("q") or "").strip()
    if query:
        qs = qs.filter(
            Q(title__icontains=query)
            | Q(source_reference__icontains=query)
            | Q(editor_id__icontains=query)
            | Q(unit__icontains=query)
        )

    page = _bounded_int(request.GET.get("page"), 1, 1, 100_000)
    page_size = _bounded_int(request.GET.get("page_size"), 50, 1, 100)
    offset = (page - 1) * page_size

    total = qs.count()
    rows = list(qs.order_by("-id")[offset : offset + page_size])
    return Response(
        {
            "items": [_serialize_source(item) for item in rows],
            "total": total,
            "page": page,
            "page_size": page_size,
            "has_next": offset + len(rows) < total,
        }
    )


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_sources_stats(request):
    qs = StudioSourceProblem.objects.all()
    language = (request.GET.get("language") or "").strip()
    if language:
        qs = qs.filter(language=language)
    grade = (request.GET.get("grade") or "").strip()
    if grade:
        qs = qs.filter(grade=grade)

    counts = {"unwritten": 0, "unreviewed": 0, "needs_fix": 0, "done": 0}
    for row in qs.values("authoring_status").annotate(cnt=Count("id")):
        key = row["authoring_status"]
        if key in counts:
            counts[key] = int(row["cnt"])
    total = sum(counts.values())
    authored = total - counts["unwritten"]
    return Response(
        {
            "total": total,
            "counts": counts,
            "authored_count": authored,
            "authored_rate": round((authored / total) * 100, 1) if total else 0.0,
            "done_rate": round((counts["done"] / total) * 100, 1) if total else 0.0,
        }
    )


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
@parser_classes([parsers.MultiPartParser, parsers.FormParser])
def studio_sources_import(request):
    if not is_admin(request.user):
        raise PermissionDenied("Studio administrator permission is required to import source images.")

    uploads = request.FILES.getlist("files") or (
        [request.FILES["file"]] if "file" in request.FILES else []
    )
    if not uploads:
        raise ValidationError("Upload at least one image file in 'files'.")
    if len(uploads) > MAX_WEB_IMPORT_FILES:
        raise ValidationError(
            f"Web import supports up to {MAX_WEB_IMPORT_FILES} files per request. "
            "Use 'python manage.py import_source_images' for large batches."
        )

    subject = (request.data.get("subject") or "수학").strip() or "수학"
    grade = (request.data.get("grade") or "").strip()
    semester = (request.data.get("semester") or "").strip()
    unit = (request.data.get("unit") or "").strip()
    language = (request.data.get("language") or "ko").strip() or "ko"
    policy = (request.data.get("policy") or "auto").strip() or "auto"
    license_status = (request.data.get("license_status") or "unverified").strip() or "unverified"
    if license_status not in {"unverified", "internal", "licensed", "public", "restricted"}:
        raise ValidationError("Invalid license_status.")

    created_items: list[dict] = []
    duplicates: list[dict] = []
    failed: list[dict] = []

    for upload in uploads:
        filename = getattr(upload, "name", "") or "image"
        try:
            raw = upload.read()
            orig_hash = sha256(raw).hexdigest()
            existing = StudioSourceProblem.objects.filter(original_hash=orig_hash).first()
            if existing is not None:
                duplicates.append({"filename": filename, "existing_id": existing.pk})
                continue

            converted = convert_source_image(raw, policy=policy)
            existing = StudioSourceProblem.objects.filter(image_hash=converted.image_hash).first()
            if existing is not None:
                duplicates.append({"filename": filename, "existing_id": existing.pk})
                continue

            put_source_blob(converted.image_key, converted.image_bytes, mime="image/webp")
            put_source_blob(converted.thumbnail_key, converted.thumbnail_bytes, mime="image/webp")

            title = PurePosixPath(filename.replace("\\", "/")).stem[:255]
            record = StudioSourceProblem.objects.create(
                title=title,
                subject=subject,
                grade=grade,
                semester=semester,
                unit=unit,
                language=language,
                image_key=converted.image_key,
                thumbnail_key=converted.thumbnail_key,
                image_hash=converted.image_hash,
                thumbnail_hash=converted.thumbnail_hash,
                original_hash=converted.original_hash,
                compression_mode=converted.compression_mode,
                image_width=converted.width,
                image_height=converted.height,
                image_size=converted.image_size,
                thumbnail_size=converted.thumbnail_size,
                source_reference=filename[:512],
                license_status=license_status,
                authoring_status="unwritten",
                work_state="idle",
            )
            created_items.append(_serialize_source(record))
        except StorageQuotaExceededError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except (ValueError, StorageError) as exc:
            failed.append({"filename": filename, "error": str(exc)})

    return Response(
        {
            "created": created_items,
            "duplicates": duplicates,
            "failed": failed,
            "summary": {
                "created": len(created_items),
                "duplicates": len(duplicates),
                "failed": len(failed),
            },
        },
        status=status.HTTP_201_CREATED if created_items else status.HTTP_200_OK,
    )


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_detail(request, source_id: int):
    item = (
        StudioSourceProblem.objects.select_related("assigned_to", "claimed_by")
        .filter(pk=source_id)
        .first()
    )
    if item is None:
        raise NotFound("Source problem not found.")
    return Response(_serialize_source(item))


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_claim(request, source_id: int):
    lease_minutes = _bounded_int(str(request.data.get("lease_minutes", DEFAULT_CLAIM_MINUTES)), DEFAULT_CLAIM_MINUTES, 5, 240)
    work_state = str(request.data.get("work_state") or "claimed").strip()
    if work_state not in {"claimed", "in_progress", "mcp_running"}:
        raise ValidationError("Invalid work_state.")

    now = timezone.now()
    with transaction.atomic():
        item = (
            StudioSourceProblem.objects.select_for_update()
            .select_related("assigned_to", "claimed_by")
            .filter(pk=source_id)
            .first()
        )
        if item is None:
            raise NotFound("Source problem not found.")
        if (
            item.claimed_by_id
            and item.claimed_by_id != request.user.pk
            and item.claim_expires_at
            and item.claim_expires_at > now
        ):
            return Response(
                {
                    "detail": f"Already claimed by {item.claimed_by.get_username()}.",
                    "claimed_by": item.claimed_by.get_username(),
                    "claim_expires_at": item.claim_expires_at.isoformat(),
                },
                status=status.HTTP_409_CONFLICT,
            )
        item.claimed_by = request.user
        item.claimed_at = now
        item.claim_expires_at = now + timedelta(minutes=lease_minutes)
        item.work_state = work_state
        item.save(update_fields=("claimed_by", "claimed_at", "claim_expires_at", "work_state", "updated_at"))
    return Response(_serialize_source(item))


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_release(request, source_id: int):
    with transaction.atomic():
        item = (
            StudioSourceProblem.objects.select_for_update()
            .select_related("assigned_to", "claimed_by")
            .filter(pk=source_id)
            .first()
        )
        if item is None:
            raise NotFound("Source problem not found.")
        if (
            item.claimed_by_id
            and item.claimed_by_id != request.user.pk
            and not is_admin(request.user)
        ):
            raise PermissionDenied("Only the claimant or an administrator can release this task.")
        item.claimed_by = None
        item.claimed_at = None
        item.claim_expires_at = None
        item.work_state = "idle"
        item.save(update_fields=("claimed_by", "claimed_at", "claim_expires_at", "work_state", "updated_at"))
    return Response(_serialize_source(item))


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_link(request, source_id: int):
    raw_editor_id = str(request.data.get("editor_id") or "").strip()
    if not raw_editor_id:
        raise ValidationError("'editor_id' is required.")
    try:
        editor_id = validate_problem_id(raw_editor_id)
    except ValueError as exc:
        raise ValidationError(str(exc)) from exc

    with transaction.atomic():
        item = (
            StudioSourceProblem.objects.select_for_update()
            .select_related("assigned_to", "claimed_by")
            .filter(pk=source_id)
            .first()
        )
        if item is None:
            raise NotFound("Source problem not found.")
        item.editor_id = editor_id
        if item.authoring_status == "unwritten":
            item.authoring_status = "unreviewed"
        item.work_state = "idle"
        item.claimed_by = None
        item.claimed_at = None
        item.claim_expires_at = None
        item.save(
            update_fields=(
                "editor_id",
                "authoring_status",
                "work_state",
                "claimed_by",
                "claimed_at",
                "claim_expires_at",
                "updated_at",
            )
        )
    return Response(_serialize_source(item))


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_blob(request, kind: str, digest: str):
    if kind not in {"source", "thumb"} or not _HEX64.fullmatch(digest):
        raise NotFound("Source image not found.")

    etag = f'"{digest}"'
    if_none_match = request.headers.get("If-None-Match", "")
    if etag in if_none_match or digest in if_none_match:
        not_modified = HttpResponse(status=304)
        not_modified["ETag"] = etag
        not_modified["Cache-Control"] = "private, max-age=31536000, immutable"
        return not_modified

    try:
        data = read_source_blob(kind, digest)
    except FileNotFoundError:
        raise NotFound("Source image not found.") from None
    except StorageQuotaExceededError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
    except (ValueError, StorageError) as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

    response = HttpResponse(data, content_type="image/webp")
    response["ETag"] = etag
    response["Cache-Control"] = "private, max-age=31536000, immutable"
    response["X-Content-Type-Options"] = "nosniff"
    return response


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
def studio_source_create(request, source_id: int):
    """Create a blank authored problem from an unwritten source image and link them atomically."""
    now = timezone.now()
    with transaction.atomic():
        item = (
            StudioSourceProblem.objects.select_for_update()
            .select_related("assigned_to", "claimed_by")
            .filter(pk=source_id)
            .first()
        )
        if item is None:
            raise NotFound("Source problem not found.")
        if item.editor_id:
            return Response(
                {
                    "detail": f"Source problem is already linked to {item.editor_id}.",
                    "editor_id": item.editor_id,
                    "source": _serialize_source(item),
                },
                status=status.HTTP_409_CONFLICT,
            )
        if (
            item.claimed_by_id
            and item.claimed_by_id != request.user.pk
            and item.claim_expires_at
            and item.claim_expires_at > now
        ):
            return Response(
                {
                    "detail": f"Already claimed by {item.claimed_by.get_username()}.",
                    "claimed_by": item.claimed_by.get_username(),
                },
                status=status.HTTP_409_CONFLICT,
            )

        raw_id = str(request.data.get("problem_id") or "").strip().strip("/")
        title = str(request.data.get("title") or item.title or f"source_{item.pk}").strip()[:255]
        lang = item.language if item.language in {"ko", "uk", "en"} else "ko"
        if not raw_id:
            safe_stem = re.sub(r"[^a-zA-Z0-9가-힣_-]+", "_", title).strip("_") or f"source_{item.pk}"
            raw_id = f"{lang}/drafts/{safe_stem}_s{item.pk}.dsl.py"
        if not raw_id.endswith(".dsl.py"):
            raw_id = f"{raw_id}.dsl.py"
        try:
            editor_id = validate_problem_id(raw_id)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

        stem = PurePosixPath(editor_id).name.removesuffix(".dsl.py")
        if os.environ.get("PROBLEM_BANK_DATABASE_URL") or os.environ.get("MODU_PROBLEM_BANK_DB"):
            from modu_math_web.problem_bank.editor_core import build_new_problem_artifacts
            from modu_math_web.problem_bank.views import repository

            artifacts, dsl_source = build_new_problem_artifacts(stem, title)
            created = repository().create_problem(
                editor_id=editor_id,
                problem_id=stem,
                language=lang,
                source_path=f"examples/problems/{editor_id}",
                title=title,
                problem_type="authored",
                artifacts=artifacts,
                dsl_source=dsl_source,
            )
            created_editor_id = created["editor_id"]
        else:
            from .services.problems import create_blank_problem

            created_detail = create_blank_problem(editor_id, title=title)
            created_editor_id = created_detail["problem_id"]

        item.editor_id = created_editor_id
        if item.authoring_status == "unwritten":
            item.authoring_status = "unreviewed"
        item.work_state = "in_progress"
        item.claimed_by = request.user
        item.claimed_at = now
        item.claim_expires_at = now + timedelta(minutes=DEFAULT_CLAIM_MINUTES)
        item.save(
            update_fields=(
                "editor_id",
                "authoring_status",
                "work_state",
                "claimed_by",
                "claimed_at",
                "claim_expires_at",
                "updated_at",
            )
        )

    return Response(
        {
            "editor_id": created_editor_id,
            "source": _serialize_source(item),
        },
        status=status.HTTP_201_CREATED,
    )


def _serialize_render_diff_pair(row: dict) -> dict:
    resolved_at = row.get("resolved_at")
    return {
        "after_review_id": row.get("after_review_id"),
        "before_review_id": row.get("before_review_id"),
        "problem_key": row.get("problem_key"),
        "language": row.get("language"),
        "before_version": row.get("before_version"),
        "after_version": row.get("after_version"),
        "before_studio_revision_id": row.get("before_studio_revision_id"),
        "after_studio_revision_id": row.get("after_studio_revision_id"),
        "before_verdict": row.get("before_verdict"),
        "after_verdict": row.get("after_verdict"),
        "before_human_score": row.get("before_human_score"),
        "after_human_score": row.get("after_human_score"),
        "before_issue_tags": list(row.get("before_issue_tags") or []),
        "after_issue_tags": list(row.get("after_issue_tags") or []),
        "before_note": row.get("before_note") or "",
        "after_note": row.get("after_note") or "",
        "before_layout_type": row.get("before_layout_type"),
        "after_layout_type": row.get("after_layout_type"),
        "before_container_width": row.get("before_container_width"),
        "after_container_width": row.get("after_container_width"),
        "before_render_snapshot": row.get("before_render_snapshot"),
        "after_render_snapshot": row.get("after_render_snapshot"),
        "before_render_metrics": row.get("before_render_metrics") or {},
        "after_render_metrics": row.get("after_render_metrics") or {},
        "resolved_at": resolved_at.isoformat() if hasattr(resolved_at, "isoformat") else resolved_at,
    }


def _fetch_render_diff_pairs(
    *,
    problem_key: str = "",
    problem_keys: list[str] | None = None,
    language: str = "",
    layout_type: str = "",
    issue_tag: str = "",
    same_layout_only: bool = False,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[dict], bool]:
    try:
        with review_read_mode(True):
            with review_store() as db:
                db.execute(
                    """select 1 from information_schema.views
                       where table_schema = 'public' and table_name = 'review_render_diff_pairs'"""
                )
                if not db.fetchone():
                    return [], False

                clauses = [
                    "(before_render_snapshot is not null or after_render_snapshot is not null)"
                ]
                params: list[object] = []

                if problem_key:
                    clauses.append("problem_key = %s")
                    params.append(problem_key)
                if problem_keys:
                    clauses.append("problem_key = any(%s)")
                    params.append(problem_keys)
                if language:
                    clauses.append("language = %s")
                    params.append(language)
                if layout_type in {"desktop", "tablet", "mobile"}:
                    clauses.append("(before_layout_type = %s or after_layout_type = %s)")
                    params.extend([layout_type, layout_type])
                if issue_tag:
                    clauses.append("(%s = any(before_issue_tags) or %s = any(after_issue_tags))")
                    params.extend([issue_tag, issue_tag])
                if same_layout_only:
                    clauses.append(
                        "before_layout_type is not null and before_layout_type = after_layout_type"
                    )

                where_sql = " and ".join(clauses)
                params.extend([limit, offset])
                db.execute(
                    f"""select after_review_id, before_review_id, problem_key, language,
                               before_version, after_version,
                               before_studio_revision_id, after_studio_revision_id,
                               before_verdict, after_verdict,
                               before_human_score, after_human_score,
                               before_issue_tags, after_issue_tags,
                               before_note, after_note,
                               before_layout_type, after_layout_type,
                               before_container_width, after_container_width,
                               before_render_snapshot, after_render_snapshot,
                               before_render_metrics, after_render_metrics,
                               resolved_at
                        from public.review_render_diff_pairs
                        where {where_sql}
                        order by resolved_at desc, after_review_id desc
                        limit %s offset %s""",
                    params,
                )
                rows = [_serialize_render_diff_pair(dict(row)) for row in db.fetchall()]
                return rows, True
    except ReviewStoreUnavailable:
        return [], False


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_render_diff_pairs(request):
    """Query Before/After measured render snapshot pairs enriched with linked source problem metadata."""
    problem_key = (request.GET.get("problem_key") or "").strip()
    language = (request.GET.get("language") or "").strip()
    layout_type = (request.GET.get("layout_type") or "").strip()
    issue_tag = (request.GET.get("issue_tag") or "").strip()
    same_layout_only = (request.GET.get("same_layout_only") or "").strip().lower() in {"1", "true", "yes"}
    limit = _bounded_int(request.GET.get("limit"), 20, 1, 200)
    offset = _bounded_int(request.GET.get("offset"), 0, 0, 100_000)

    pairs, available = _fetch_render_diff_pairs(
        problem_key=problem_key,
        language=language,
        layout_type=layout_type,
        issue_tag=issue_tag,
        same_layout_only=same_layout_only,
        limit=limit,
        offset=offset,
    )

    keys = sorted({str(item["problem_key"]) for item in pairs if item.get("problem_key")})
    source_by_key: dict[tuple[str, str], StudioSourceProblem] = {}
    if keys:
        for src in StudioSourceProblem.objects.filter(editor_id__in=keys):
            if src.editor_id:
                source_by_key[(src.editor_id, src.language)] = src

    enriched = []
    for item in pairs:
        src = source_by_key.get((str(item.get("problem_key") or ""), str(item.get("language") or "")))
        enriched.append(
            {
                **item,
                "source_id": src.pk if src else None,
                "editor_id": src.editor_id if src else item.get("problem_key"),
                "image_hash": src.image_hash if src else "",
                "image_url": _blob_url("source", src.image_hash) if src else "",
            }
        )

    return Response(
        {
            "available": available,
            "limit": limit,
            "offset": offset,
            "items": enriched,
        }
    )


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
def studio_sources_ai_dataset(request):
    """Export structured source-image + authoring-status records for AI evaluation & improvement."""
    qs = StudioSourceProblem.objects.select_related("assigned_to", "claimed_by")
    status_filter = (request.GET.get("status") or "").strip()
    if status_filter and status_filter != "all":
        qs = qs.filter(authoring_status=status_filter)
    only_linked = (request.GET.get("only_linked") or "").strip().lower() in {"1", "true", "yes"}
    if only_linked:
        qs = qs.exclude(editor_id__isnull=True).exclude(editor_id="")
    grade = (request.GET.get("grade") or "").strip()
    if grade:
        qs = qs.filter(grade=grade)
    include_render_pairs = (request.GET.get("include_render_pairs") or "").strip().lower() in {"1", "true", "yes"}

    limit = _bounded_int(request.GET.get("limit"), 50, 1, 500)
    offset = _bounded_int(request.GET.get("offset"), 0, 0, 100_000)
    total = qs.count()
    rows = list(qs.order_by("-updated_at", "-id")[offset : offset + limit])

    render_pairs_by_key: dict[tuple[str, str], list[dict]] = {}
    if include_render_pairs:
        editor_ids = sorted({item.editor_id for item in rows if item.editor_id})
        if editor_ids:
            pairs, _ = _fetch_render_diff_pairs(problem_keys=editor_ids, limit=min(500, len(editor_ids) * 5))
            for pair in pairs:
                key = (str(pair.get("problem_key") or ""), str(pair.get("language") or ""))
                render_pairs_by_key.setdefault(key, []).append(pair)

    return Response(
        {
            "total": total,
            "limit": limit,
            "offset": offset,
            "items": [
                {
                    "source_id": item.pk,
                    "editor_id": item.editor_id,
                    "title": item.title,
                    "subject": item.subject,
                    "grade": item.grade,
                    "semester": item.semester,
                    "unit": item.unit,
                    "language": item.language,
                    "authoring_status": item.authoring_status,
                    "image_hash": item.image_hash,
                    "image_url": _blob_url("source", item.image_hash),
                    "thumbnail_url": _blob_url("thumb", item.thumbnail_hash),
                    "image_width": item.image_width,
                    "image_height": item.image_height,
                    "compression_mode": item.compression_mode,
                    "license_status": item.license_status,
                    "source_reference": item.source_reference,
                    "updated_at": item.updated_at.isoformat(),
                    **(
                        {
                            "render_diff_pairs": render_pairs_by_key.get(
                                (item.editor_id or "", item.language), []
                            )
                        }
                        if include_render_pairs
                        else {}
                    ),
                }
                for item in rows
            ],
        }
    )
