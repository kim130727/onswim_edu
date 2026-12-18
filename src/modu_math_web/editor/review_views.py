"""Review records for editors and reviewer administration for staff."""

import base64
import binascii
import json
import os
import re
from collections.abc import Mapping
from datetime import date, timedelta
from functools import wraps
from pathlib import Path
from urllib.error import URLError
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.http import HttpResponse
from django.utils import timezone
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import APIException, NotFound, PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from modu_math_web.learning.models import Problem, ProblemPublication
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.learning.services.assignment_content import freeze_images
from modu_math_web.learning.services.assignments import student_problem
from modu_math_web.learning.services.authoring_access import source_publication
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.learning.services.review_content import review_content_version
from modu_math_web.learning.services.review_store import (
    LATEST_BUILD,
    ReviewStoreUnavailable,
    review_read_mode,
    review_store,
)
from modu_math_web.learning.services.review_teacher_auth import reviewable_problem_keys

from .services.problems import resolve_problem_paths, validate_problem_id


class IsReviewAdmin(BasePermission):
    def has_permission(self, request, view):
        return is_admin(request.user)


def review_read_only():
    return os.environ.get("MODU_PROBLEM_BANK_REVIEW_READ_ONLY") == "true"


def with_review_store(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        request = args[0]
        read_only = review_read_only()
        if read_only and request.method not in ("GET", "HEAD", "OPTIONS"):
            return Response({"detail": "시험 에디터에서는 검토 기록을 조회할 수 있습니다."}, status=405)
        if request.method == "POST" and not isinstance(request.data, Mapping):
            return Response({"detail": "JSON 객체로 요청해 주세요."}, status=400)
        try:
            use_autocommit_read = not read_only and request.method in ("GET", "HEAD", "OPTIONS")
            with review_read_mode(use_autocommit_read):
                with review_store() as db:
                    if read_only:
                        db.execute("SET TRANSACTION READ ONLY")
                    return view(*args, **kwargs, db=db)
        except ReviewStoreUnavailable:
            return Response({"detail": "검토 기록 저장소에 연결하지 못했습니다."}, status=503)
    return wrapped


def note_value(request):
    note = request.data.get("note")
    return note.strip() if isinstance(note, str) and 0 < len(note.strip()) <= 4000 else None


def author_problem(request, problem_id):
    try:
        key = validate_problem_id(problem_id)
    except ValueError as exc:
        raise NotFound() from exc
    variants = (key,) if key.endswith(".dsl.py") else (key, f"{key}/problem.dsl.py", f"{key}.dsl.py")
    matches = list(ProblemPublication.objects.filter(source_path__in=variants).select_related("problem")[:2])
    if len(matches) > 1:
        raise NotFound("문항 원본 경로가 중복되어 검토 기록을 확인할 수 없습니다.")
    publication = matches[0] if matches else None
    if publication is None:
        try:
            publication = source_publication(resolve_problem_paths(key))
        except (FileNotFoundError, ValueError) as exc:
            raise NotFound("검토에 연결된 문항이 없습니다.") from exc
    if not publication:
        raise NotFound("검토에 연결된 문항이 없습니다.")
    if not is_admin(request.user) and publication.owner_id != request.user.pk:
        raise PermissionDenied()
    return publication.problem


def linked_review_bank(request):
    from modu_math_web.problem_bank.views import editor_enabled, repository

    if editor_enabled(request, allow_review_teacher=True):
        return repository()
    return None


def _savepoint(db):
    from contextlib import nullcontext

    conn = getattr(db, "connection", None)
    if conn is not None and callable(getattr(conn, "transaction", None)):
        return conn.transaction()
    return nullcontext()


def ensure_workflow_state_table(db):
    try:
        with _savepoint(db):
            db.execute(
                """create table if not exists public.review_problem_states (
                    problem_key text not null,
                    language text not null,
                    status text not null check (status in ('open', 'fixed_pending_deploy', 'approved')),
                    updated_by text not null default '',
                    updated_at timestamptz not null default clock_timestamp(),
                    note text not null default '' check (char_length(note) <= 1000),
                    primary key (problem_key, language)
                )"""
            )
        return True
    except Exception:
        return False


def fetch_workflow_states(db):
    try:
        with _savepoint(db):
            db.execute("select problem_key, language, status, updated_by, updated_at, note from public.review_problem_states")
            return {(row["problem_key"], row["language"]): row for row in db.fetchall()}
    except Exception:
        return {}


REVIEW_SCREENSHOT_BUCKET = "review-screenshots"
MAX_REVIEW_SCREENSHOT_BYTES = 1_572_864
MAX_REVIEW_SCREENSHOTS = 3
LAYOUT_TYPE_LABELS = {
    "desktop": "PC (유형 1, >=960px)",
    "tablet": "태블릿 (유형 2, 640~959px)",
    "mobile": "모바일 (유형 3, <640px)",
}
VERDICT_LABELS = {
    "fail": "불량",
    "improve": "개선 필요",
    "pass": "합격",
}


def fetch_workflow_state(db, problem_key: str, language: str) -> dict | None:
    try:
        with _savepoint(db):
            db.execute(
                """select problem_key, language, status, updated_by, updated_at, note
                   from public.review_problem_states
                   where problem_key = %s and language = %s""",
                (problem_key, language),
            )
            return db.fetchone()
    except Exception:
        return None


_REVIEW_SCREENSHOTS_TABLE_EXISTS = False


def has_review_screenshots_table(db) -> bool:
    global _REVIEW_SCREENSHOTS_TABLE_EXISTS
    if _REVIEW_SCREENSHOTS_TABLE_EXISTS:
        return True
    db.execute(
        """select 1 from information_schema.tables
           where table_schema = 'public' and table_name = 'review_screenshots'"""
    )
    exists = bool(db.fetchone())
    if exists:
        _REVIEW_SCREENSHOTS_TABLE_EXISTS = True
    return exists


def fetch_review_screenshots(db, review_ids: list[int]) -> dict[int, list[dict]]:
    if not review_ids or not has_review_screenshots_table(db):
        return {}
    db.execute(
        """select id, review_id, storage_path, content_type, layout_type,
                  container_width, viewport_width, viewport_height,
                  device_pixel_ratio, caption, created_at
           from public.review_screenshots
           where review_id = any(%s)
           order by id asc""",
        (review_ids,),
    )
    grouped: dict[int, list[dict]] = {}
    for row in db.fetchall():
        item = dict(row)
        item["device_pixel_ratio"] = float(item["device_pixel_ratio"]) if item.get("device_pixel_ratio") is not None else 1.0
        item["image_url"] = f"/api/editor/reviews/screenshots/{item['id']}/"
        grouped.setdefault(item["review_id"], []).append(item)
    return grouped


def download_supabase_screenshot(storage_path: str) -> bytes:
    url = os.environ.get("REVIEW_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("REVIEW_SUPABASE_SECRET_KEY", "")
    if not secret or urlsplit(url).scheme != "https":
        raise RuntimeError("Supabase Storage 환경(REVIEW_SUPABASE_URL, REVIEW_SUPABASE_SECRET_KEY)이 설정되지 않았습니다.")
    encoded_path = quote(storage_path.lstrip("/"), safe="/")
    object_url = f"{url}/storage/v1/object/authenticated/{REVIEW_SCREENSHOT_BUCKET}/{encoded_path}"
    req = Request(
        object_url,
        headers={
            "Authorization": f"Bearer {secret}",
            "apikey": secret,
        },
        method="GET",
    )
    with urlopen(req, timeout=15) as response:
        return response.read()


def delete_supabase_screenshots(storage_paths: list[str]) -> bool:
    cleaned = [p.lstrip("/") for p in storage_paths if isinstance(p, str) and p.strip()]
    if not cleaned:
        return True
    url = os.environ.get("REVIEW_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("REVIEW_SUPABASE_SECRET_KEY", "")
    if not secret or urlsplit(url).scheme != "https":
        return False
    req = Request(
        f"{url}/storage/v1/object/{REVIEW_SCREENSHOT_BUCKET}",
        data=json.dumps({"prefixes": cleaned}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {secret}",
            "apikey": secret,
            "Content-Type": "application/json",
        },
        method="DELETE",
    )
    try:
        with urlopen(req, timeout=15):
            return True
    except (URLError, TimeoutError, OSError):
        return False


def upload_supabase_screenshot(storage_path: str, image: bytes, content_type: str) -> None:
    url = os.environ.get("REVIEW_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("REVIEW_SUPABASE_SECRET_KEY", "")
    if not secret or urlsplit(url).scheme != "https":
        raise RuntimeError("Supabase Storage 설정을 확인해 주세요.")
    encoded_path = quote(storage_path, safe="/")
    request = Request(
        f"{url}/storage/v1/object/{REVIEW_SCREENSHOT_BUCKET}/{encoded_path}",
        data=image,
        headers={
            "Authorization": f"Bearer {secret}",
            "apikey": secret,
            "Content-Type": content_type,
            "x-upsert": "false",
        },
        method="POST",
    )
    with urlopen(request, timeout=15):
        pass


def is_r2_screenshot(storage_path: str) -> bool:
    return storage_path.rsplit("/", 1)[-1].startswith("r2-")


def is_b2_screenshot(storage_path: str) -> bool:
    return storage_path.rsplit("/", 1)[-1].startswith("b2-")


def _b2_screenshot_enabled() -> bool:
    return os.environ.get("STORAGE_BACKEND", "local").strip().lower() in {"b2", "hybrid"}


def _b2_screenshot_key(storage_path: str) -> str:
    return f"review-screenshots/{storage_path.lstrip('/')}"


def _convert_screenshot_to_webp(raw: bytes, extension: str) -> bytes:
    if extension == "webp":
        return raw
    from io import BytesIO
    from PIL import Image, ImageOps

    with Image.open(BytesIO(raw)) as opened:
        opened.load()
        img = ImageOps.exif_transpose(opened)
        if img.mode not in ("RGB", "RGBA"):
            img = img.convert("RGBA" if "A" in img.getbands() else "RGB")
        buf = BytesIO()
        img.save(buf, format="WEBP", quality=88, method=4)
        return buf.getvalue()


def upload_b2_screenshot(storage_path: str, image: bytes, content_type: str = "image/webp") -> None:
    from modu_math_web.problem_bank.source_images import put_source_blob

    put_source_blob(_b2_screenshot_key(storage_path), image, mime=content_type)


def download_b2_screenshot(storage_path: str) -> bytes:
    from modu_math_web.problem_bank import object_storage as storage

    return storage.bucket("CONTENT").get(_b2_screenshot_key(storage_path))


def delete_b2_screenshot(storage_path: str) -> None:
    from modu_math_web.problem_bank import object_storage as storage

    storage.bucket("CONTENT").delete(_b2_screenshot_key(storage_path))


def r2_screenshot_request(storage_path: str, method: str, image=None, content_type=None) -> bytes:
    url = os.environ.get("REVIEW_APP_URL", "").rstrip("/")
    token = os.environ.get("REVIEW_SCREENSHOT_R2_TOKEN", "").strip()
    if not token or urlsplit(url).scheme != "https":
        raise RuntimeError("검토 스크린샷의 R2 연결 설정을 확인해 주세요.")
    encoded = quote(storage_path, safe="/")
    headers = {"Authorization": f"Bearer {token}"}
    if content_type:
        headers["Content-Type"] = content_type
    request = Request(
        f"{url}/api/review-screenshots/storage/{encoded}",
        data=image, headers=headers, method=method,
    )
    with urlopen(request, timeout=15) as response:
        return response.read()


def download_review_screenshot(storage_path: str) -> bytes:
    if is_b2_screenshot(storage_path):
        return download_b2_screenshot(storage_path)
    if is_r2_screenshot(storage_path):
        return r2_screenshot_request(storage_path, "GET")
    return download_supabase_screenshot(storage_path)


def delete_review_screenshots(storage_paths: list[str]) -> bool:
    legacy = []
    for path in storage_paths:
        if is_b2_screenshot(path):
            try:
                delete_b2_screenshot(path)
            except Exception:
                return False
            continue
        if not is_r2_screenshot(path):
            legacy.append(path)
            continue
        try:
            r2_screenshot_request(path, "DELETE")
        except (RuntimeError, URLError, TimeoutError, OSError):
            return False
    return delete_supabase_screenshots(legacy)


def purge_problem_screenshots(db, problem_key: str, language: str) -> int:
    if not has_review_screenshots_table(db):
        return 0
    db.execute(
        """select s.id, s.storage_path
           from public.review_screenshots s
           join public.review_assignments a on a.id = s.review_id
           where a.problem_key = %s and a.language = %s""",
        (problem_key, language),
    )
    rows = db.fetchall()
    if not rows:
        return 0
    paths = [row["storage_path"] for row in rows]
    if not delete_review_screenshots(paths):
        return 0
    ids = [row["id"] for row in rows]
    db.execute("delete from public.review_screenshots where id = any(%s)", (ids,))
    return len(ids)


def purge_approved_screenshots_batch(db, limit: int = 50) -> int:
    if not has_review_screenshots_table(db):
        return 0
    try:
        with _savepoint(db):
            db.execute(
                """select s.id, s.storage_path
                   from public.review_screenshots s
                   join public.review_assignments a on a.id = s.review_id
                   join public.review_problem_states st
                     on st.problem_key = a.problem_key and st.language = a.language
                   where st.status = 'approved'
                   order by s.id asc
                   limit %s""",
                (limit,),
            )
            rows = db.fetchall()
    except Exception:
        return 0
    if not rows:
        return 0
    paths = [row["storage_path"] for row in rows]
    if not delete_review_screenshots(paths):
        return 0
    ids = [row["id"] for row in rows]
    db.execute("delete from public.review_screenshots where id = any(%s)", (ids,))
    return len(ids)


def ensure_can_review_all_column(db, *, create_missing=True):
    db.execute(
        """select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'review_reviewers'
             and column_name = 'can_review_all'"""
    )
    if db.fetchone():
        return True
    if not create_missing:
        return False
    try:
        with _savepoint(db):
            db.execute("alter table public.review_reviewers add column if not exists can_review_all boolean not null default false")
        return True
    except Exception:
        return False


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def review_summary(request, *, db):
    identity = getattr(request.user, "review_teacher_identity", None)
    admin = is_admin(request.user)
    publications = ProblemPublication.objects.exclude(source_path__isnull=True).exclude(source_path="")
    if not admin:
        publications = publications.filter(owner=request.user)
    sources = {
        (problem_id, language): source_path.removesuffix("/problem.dsl.py")
        for problem_id, language, source_path in publications.values_list(
            "problem__problem_id", "problem__language", "source_path"
        )
        if source_path
    }
    if identity or (admin and request.query_params.get("catalog") == "problem-bank"):
        bank = linked_review_bank(request)
        if bank is not None:
            allowed = reviewable_problem_keys(identity.reviewer_id, db=db) if identity else None
            for row in bank.editor_catalog():
                key = (row["problem_id"], row["language"])
                if allowed is None or key in allowed:
                    sources[key] = row["editor_id"]
    states = fetch_workflow_states(db)
    db.execute(f"""select item.problem_key, item.language,
           count(*) filter (where assignment.submitted_at is not null and assignment.verdict = 'fail') as fail,
           count(*) filter (where assignment.submitted_at is not null and assignment.verdict = 'improve') as improve,
           count(*) filter (where assignment.submitted_at is not null and assignment.verdict = 'pass') as pass,
           count(*) filter (where assignment.original_review_id is not null and assignment.submitted_at is null) as pending
        from public.review_build_items item
        left join public.review_assignments assignment on assignment.problem_key = item.problem_key
            and assignment.language = item.language and assignment.version = item.version
        where item.build_id = ({LATEST_BUILD}) group by item.problem_key, item.language""")
    result = {}
    for row in db.fetchall():
        key_pair = (row.pop("problem_key"), row.pop("language"))
        source = sources.get(key_pair)
        if source:
            state = states.get(key_pair)
            row["workflow_status"] = state["status"] if state else "open"
            result[source] = row
    return Response({"items": result, "admin": admin})


_REVIEWER_ID_CACHE: dict[str, str] = {}


def _problem_review_summary(db, identity, published):
    if not published:
        state = fetch_workflow_state(db, *identity)
        workflow_status = state["status"] if state else "open"
        return {"fail": 0, "improve": 0, "pass": 0, "pending": 0, "workflow_status": workflow_status}
    db.execute(
        """select
               count(*) filter (where submitted_at is not null and verdict = 'fail') as fail,
               count(*) filter (where submitted_at is not null and verdict = 'improve') as improve,
               count(*) filter (where submitted_at is not null and verdict = 'pass') as pass,
               count(*) filter (where original_review_id is not null and submitted_at is null) as pending,
               coalesce(
                   (select status from public.review_problem_states
                    where problem_key = %s and language = %s limit 1),
                   'open'
               ) as workflow_status
           from public.review_assignments
           where problem_key = %s and language = %s and version = %s""",
        (*identity, *identity, published["version"]),
    )
    return db.fetchone() or {"fail": 0, "improve": 0, "pass": 0, "pending": 0, "workflow_status": "open"}


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def problem_reviews(request, problem_id, *, db):
    linked = getattr(request.user, "review_teacher_identity", None)
    if linked and request.method != "GET":
        raise PermissionDenied()
    bank = linked_review_bank(request) if linked else None
    if bank is not None:
        from modu_math_web.problem_bank.views import _safe_resolve_paths

        editor_id, _ = _safe_resolve_paths(problem_id)
        try:
            bank_problem = bank.get(editor_id)
        except FileNotFoundError as exc:
            raise NotFound() from exc
        identity = (bank_problem["problem_id"], bank_problem["language"])
        if identity not in reviewable_problem_keys(linked.reviewer_id, db=db):
            raise NotFound()
    else:
        problem = author_problem(request, problem_id)
        identity = (problem.problem_id, problem.language)
    if request.method == "GET":
        # Fast path for real psycopg cursors: fetch published item, review records,
        # screenshots, and workflow state in a single database round trip.
        fast_payload = None
        if hasattr(db, "connection") and type(db).__module__.startswith("psycopg"):
            try:
                db.execute(
                    f"""
                    with latest_build as ({LATEST_BUILD}),
                    pub as (
                        select to_jsonb(b) as row
                        from public.review_build_items b
                        where b.problem_key = %s and b.language = %s
                          and b.build_id = (select id from latest_build)
                        limit 1
                    ),
                    wf as (
                        select to_jsonb(s) as row
                        from (
                            select problem_key, language, status, updated_by, updated_at, note
                            from public.review_problem_states
                            where problem_key = %s and language = %s
                        ) s
                    ),
                    recs as (
                        select coalesce(jsonb_agg(item order by sort_ts desc nulls first, sort_id desc), '[]'::jsonb) as rows
                        from (
                            select
                                a.submitted_at as sort_ts,
                                a.id as sort_id,
                                jsonb_build_object(
                                    'id', a.id,
                                    'display_name', r.display_name,
                                    'version', a.version,
                                    'tested_build_id', a.tested_build_id,
                                    'verdict', a.verdict,
                                    'note', a.note,
                                    'submitted_at', a.submitted_at,
                                    'reviewer_id', a.reviewer_id,
                                    'original_review_id', a.original_review_id,
                                    'human_score', (to_jsonb(a)->>'human_score')::integer,
                                    'issue_tags', coalesce(to_jsonb(a)->'issue_tags', '[]'::jsonb),
                                    'rubric_scores', to_jsonb(a)->'rubric_scores',
                                    'viewport_width', (to_jsonb(a)->>'viewport_width')::integer,
                                    'editor_notes', case when %s then '[]'::jsonb else
                                        coalesce((
                                            select jsonb_agg(to_jsonb(n) order by n.id)
                                            from public.review_editor_notes n
                                            where n.review_id = a.id
                                        ), '[]'::jsonb) end,
                                    'screenshots', coalesce((
                                        select jsonb_agg(
                                            jsonb_build_object(
                                                'id', sc.id,
                                                'review_id', sc.review_id,
                                                'storage_path', sc.storage_path,
                                                'content_type', sc.content_type,
                                                'layout_type', sc.layout_type,
                                                'container_width', sc.container_width,
                                                'viewport_width', sc.viewport_width,
                                                'viewport_height', sc.viewport_height,
                                                'device_pixel_ratio', coalesce(sc.device_pixel_ratio::double precision, 1.0),
                                                'caption', sc.caption,
                                                'created_at', sc.created_at,
                                                'image_url', '/api/editor/reviews/screenshots/' || sc.id || '/'
                                            ) order by sc.id asc
                                        )
                                        from public.review_screenshots sc
                                        where sc.review_id = a.id
                                    ), '[]'::jsonb)
                                ) as item
                            from public.review_assignments a
                            join public.review_reviewers r on r.id = a.reviewer_id
                            where a.problem_key = %s and a.language = %s
                              and a.reviewer_id = coalesce(%s::uuid, a.reviewer_id)
                              and (a.submitted_at is not null or a.original_review_id is not null)
                        ) sub
                    )
                    select
                        (select row from pub) as published,
                        (select row from wf) as workflow_state,
                        (select rows from recs) as records
                    """,
                    (*identity, *identity, bool(linked), *identity, linked.reviewer_id if linked else None),
                )
                fast_payload = db.fetchone()
            except Exception:
                fast_payload = None

        if fast_payload is not None:
            published = fast_payload["published"]
            state = fast_payload["workflow_state"]
            records = list(fast_payload["records"] or [])
            version = (
                review_content_version(freeze_images(student_problem(problem), problem), problem.answer)
                if published and not linked else None
            )
            if not linked and state and state.get("status") == "approved" and not review_read_only():
                if any(row.get("screenshots") for row in records):
                    purge_problem_screenshots(db, *identity)
                    for row in records:
                        row["screenshots"] = []
            return Response({
                "published": published,
                "ready": bool(published and version == published["version"]),
                "read_only": bool(linked),
                "records": records,
                "workflow_status": state["status"] if state else "open",
                "workflow_updated_by": state["updated_by"] if state else "",
                "workflow_updated_at": state["updated_at"] if state else None,
                "workflow_note": state["note"] if state else "",
            })

    db.execute(f"""select * from public.review_build_items where problem_key = %s and language = %s
                   and build_id = ({LATEST_BUILD})""", identity)
    published = db.fetchone()
    if request.method == "GET":
        # Leave the DB copy and the deployed copy visible as distinct states to the editor.
        version = (
            review_content_version(freeze_images(student_problem(problem), problem), problem.answer)
            if published and not linked else None
        )
        db.execute("""select a.id, r.display_name, a.version, a.tested_build_id, a.verdict, a.note,
                   a.submitted_at, a.reviewer_id, a.original_review_id,
                   (to_jsonb(a)->>'human_score')::integer as human_score,
                   coalesce(to_jsonb(a)->'issue_tags', '[]'::jsonb) as issue_tags,
                   to_jsonb(a)->'rubric_scores' as rubric_scores,
                   (to_jsonb(a)->>'viewport_width')::integer as viewport_width,
                   case when %s then '[]'::json else
                       coalesce((select json_agg(n order by n.id) from public.review_editor_notes n
                                 where n.review_id = a.id), '[]') end as editor_notes
                   from public.review_assignments a join public.review_reviewers r on r.id = a.reviewer_id
                   where a.problem_key = %s and a.language = %s
                       and a.reviewer_id = coalesce(%s::uuid, a.reviewer_id)
                       and (a.submitted_at is not null or a.original_review_id is not null)
                   order by a.submitted_at desc nulls first, a.id desc""",
                   (bool(linked), *identity, linked.reviewer_id if linked else None))
        records = db.fetchall()
        state = fetch_workflow_state(db, *identity)
        if not linked and state and state.get("status") == "approved" and not review_read_only():
            purge_problem_screenshots(db, *identity)
        screenshot_map = fetch_review_screenshots(db, [row["id"] for row in records])
        for row in records:
            row["screenshots"] = screenshot_map.get(row["id"], [])
        return Response({
            "published": published,
            "ready": bool(published and version == published["version"]),
            "read_only": bool(linked) or review_read_only(),
            "records": records,
            "workflow_status": state["status"] if state else "open",
            "workflow_updated_by": state["updated_by"] if state else "",
            "workflow_updated_at": state["updated_at"] if state else None,
            "workflow_note": state["note"] if state else "",
        })

    action = request.data.get("action")
    if action in ("mark_fixed", "approve", "reopen", "reopen_unreviewed", "reopen_improve"):
        if not ensure_workflow_state_table(db):
            return Response({"detail": "review_problem_states 테이블 생성 권한이 없습니다. 마이그레이션 SQL을 적용해 주세요."}, status=503)
        current_state = fetch_workflow_state(db, *identity)
        current_status = current_state["status"] if current_state else "open"
        if (
            action in ("approve", "reopen_unreviewed", "reopen_improve")
            or current_status == "approved"
        ) and not is_admin(request.user):
            return Response({"detail": "최종 확정 및 확정 해제 작업은 관리자만 실행할 수 있습니다."}, status=403)
        if action == "approve":
            db.execute(
                """select id from public.review_assignments
                   where problem_key = %s and language = %s
                   order by id for update""",
                identity,
            )
        next_status = (
            "fixed_pending_deploy"
            if action == "mark_fixed"
            else "approved"
            if action == "approve"
            else "open"
        )
        raw_note = request.data.get("note")
        cleaned_note = raw_note.strip()[:1000] if isinstance(raw_note, str) else ""
        if action == "reopen_unreviewed" and not cleaned_note:
            cleaned_note = "관리자 미진행 전환"
        elif action == "reopen_improve" and not cleaned_note:
            cleaned_note = "관리자 재검토(개선 필요) 전환"
        db.execute(
            """insert into public.review_problem_states (problem_key, language, status, updated_by, updated_at, note)
               values (%s, %s, %s, %s, clock_timestamp(), %s)
               on conflict (problem_key, language) do update set
                 status = excluded.status,
                 updated_by = excluded.updated_by,
                 updated_at = clock_timestamp(),
                 note = excluded.note""",
            (*identity, next_status, request.user.get_username(), cleaned_note),
        )
        if action == "reopen_unreviewed":
            if published:
                db.execute(
                    """update public.review_assignments
                       set verdict = null,
                           submitted_at = null,
                           tested_build_id = null,
                           draft_verdict = null,
                           draft_version = draft_version + 1
                       where problem_key = %s and language = %s and version = %s""",
                    (*identity, published["version"]),
                )
            else:
                db.execute(
                    """update public.review_assignments
                       set verdict = null,
                           submitted_at = null,
                           tested_build_id = null,
                           draft_verdict = null,
                           draft_version = draft_version + 1
                       where problem_key = %s and language = %s and submitted_at is not null""",
                    identity,
                )
        elif action == "reopen_improve" and published:
            db.execute(
                """update public.review_assignments
                   set verdict = null,
                       submitted_at = null,
                       tested_build_id = null,
                       draft_verdict = null,
                       draft_version = draft_version + 1
                   where problem_key = %s and language = %s and version = %s and verdict = 'pass'""",
                (*identity, published["version"]),
            )
            reviewer_id = None
            user_email = getattr(request.user, "email", "") or ""
            if user_email:
                db.execute("select id from auth.users where lower(email) = lower(%s)", (user_email,))
                matched_auth = db.fetchone()
                if matched_auth:
                    reviewer_id = matched_auth["id"]
                    display_name = (request.user.get_full_name() or request.user.get_username() or user_email).strip()[:120]
                    db.execute(
                        "insert into public.review_reviewers (id, display_name) values (%s, %s) on conflict (id) do nothing",
                        (reviewer_id, display_name),
                    )
            if reviewer_id is not None:
                db.execute(
                    """insert into public.review_assignments
                        (reviewer_id, batch, build_id, problem_key, language, version, static_id, title,
                         draft_verdict, draft_note, verdict, note, tested_build_id, submitted_at)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, 'improve', %s, 'improve', %s, %s, clock_timestamp())
                       on conflict (reviewer_id, problem_key, language, version, original_review_id)
                       do update set
                         draft_verdict = 'improve',
                         draft_note = excluded.draft_note,
                         draft_version = public.review_assignments.draft_version + 1,
                         verdict = 'improve',
                         note = excluded.note,
                         tested_build_id = excluded.tested_build_id,
                         submitted_at = clock_timestamp()""",
                    (
                        reviewer_id,
                        "관리자 재검토",
                        published["build_id"],
                        *identity,
                        published["version"],
                        published["static_id"],
                        published["title"],
                        cleaned_note,
                        cleaned_note,
                        published["build_id"],
                    ),
                )
        deleted_screenshots = 0
        if next_status == "approved":
            deleted_screenshots = purge_problem_screenshots(db, *identity)
        return Response(
            {
                "ok": True,
                "workflow_status": next_status,
                "deleted_screenshots": deleted_screenshots,
                "summary": _problem_review_summary(db, identity, published),
            },
            status=200,
        )
    if action == "verdict":
        verdict = request.data.get("verdict")
        raw_note = request.data.get("note")
        cleaned_note = raw_note.strip() if isinstance(raw_note, str) else ""
        if verdict not in ("fail", "improve", "pass"):
            return Response({"detail": "문항 판정(불량·개선 필요·합격)을 선택해 주세요."}, status=400)
        if verdict != "pass" and not cleaned_note:
            return Response({"detail": "불량 또는 개선 필요 판정에는 검토 메모를 입력해 주세요."}, status=400)
        if len(cleaned_note) > 4000:
            return Response({"detail": "검토 메모는 4,000자 이하로 입력해 주세요."}, status=400)
        if not published:
            return Response({"detail": "최신 테스트 배포에 등록된 문항만 검토를 저장할 수 있습니다."}, status=409)
        current_state = fetch_workflow_state(db, *identity)
        current_status = current_state["status"] if current_state else "open"
        if current_status == "approved":
            return Response({"detail": "최종 확정된 문항은 판정을 변경할 수 없습니다. 관리자가 확정을 해제한 뒤 진행해 주세요."}, status=409)

        reviewer_id = None
        user_email = (getattr(request.user, "email", "") or "").strip().lower()
        if user_email:
            reviewer_id = _REVIEWER_ID_CACHE.get(user_email)
            if not reviewer_id:
                db.execute("select id from auth.users where lower(email) = %s", (user_email,))
                matched_auth = db.fetchone()
                if matched_auth:
                    reviewer_id = matched_auth["id"]
                    display_name = (request.user.get_full_name() or request.user.get_username() or user_email).strip()[:120]
                    db.execute(
                        "insert into public.review_reviewers (id, display_name) values (%s, %s) on conflict (id) do nothing",
                        (reviewer_id, display_name),
                    )
                    _REVIEWER_ID_CACHE[user_email] = reviewer_id
        if reviewer_id is None:
            return Response({
                "detail": "현재 에디터 계정과 연결된 검토자 계정이 없습니다. [검토 관리]에서 같은 이메일의 검토자 계정을 연결해 주세요.",
            }, status=409)
        db.execute("select active from public.review_reviewers where id = %s", (reviewer_id,))
        reviewer_row = db.fetchone()
        if not reviewer_row or not reviewer_row["active"]:
            return Response({"detail": "비활성화된 검토자 계정입니다. 관리자에게 문의해 주세요."}, status=403)

        db.execute(
            """insert into public.review_assignments
                (reviewer_id, batch, build_id, problem_key, language, version, static_id, title,
                 draft_verdict, draft_note, verdict, note, tested_build_id, submitted_at)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, clock_timestamp())
               on conflict (reviewer_id, problem_key, language, version, original_review_id)
               do update set
                 draft_verdict = excluded.draft_verdict,
                 draft_note = excluded.draft_note,
                 draft_version = public.review_assignments.draft_version + 1,
                 verdict = excluded.verdict,
                 note = excluded.note,
                 tested_build_id = excluded.tested_build_id,
                 submitted_at = clock_timestamp()""",
            (
                reviewer_id,
                "에디터 검토",
                published["build_id"],
                *identity,
                published["version"],
                published["static_id"],
                published["title"],
                verdict,
                cleaned_note,
                verdict,
                cleaned_note or None,
                published["build_id"],
            ),
        )
        if current_status == "fixed_pending_deploy" and ensure_workflow_state_table(db):
            transitioned = "approved" if verdict == "pass" else "open"
            db.execute(
                """insert into public.review_problem_states (problem_key, language, status, updated_by, updated_at, note)
                   values (%s, %s, %s, %s, clock_timestamp(), %s)
                   on conflict (problem_key, language) do update set
                     status = excluded.status,
                     updated_by = excluded.updated_by,
                     updated_at = clock_timestamp(),
                     note = excluded.note""",
                (*identity, transitioned, request.user.get_username(), cleaned_note[:1000]),
            )
            if transitioned == "approved":
                purge_problem_screenshots(db, *identity)
        return Response(
            {"ok": True, "summary": _problem_review_summary(db, identity, published)},
            status=201,
        )

    record_id = request.data.get("review_id")
    if type(record_id) is not int or not 0 < record_id < 2**63 or action not in ("note", "edit_note", "retest"):
        return Response({"detail": "검토 기록과 작업을 선택해 주세요."}, status=400)
    db.execute("""select * from public.review_assignments where id = %s and problem_key = %s
                   and language = %s and submitted_at is not null""", (record_id, *identity))
    original = db.fetchone()
    if not original:
        raise NotFound()
    if action == "note":
        note = note_value(request)
        if not note:
            return Response({"detail": "수정 메모를 1~4,000자로 입력해 주세요."}, status=400)
        db.execute("insert into public.review_editor_notes (review_id, editor_name, note) values (%s, %s, %s)",
                   (record_id, request.user.get_username(), note))
        return Response({"ok": True}, status=201)
    if action == "edit_note":
        if original["verdict"] not in ("improve", "fail"):
            return Response({"detail": "개선 필요 또는 불량 검토의견만 보강 수정할 수 있습니다."}, status=400)
        note = note_value(request)
        if not note:
            return Response({"detail": "보강할 검토의견을 1~4,000자로 입력해 주세요."}, status=400)
        db.execute(
            """update public.review_assignments
               set note = %s,
                   draft_note = %s,
                   draft_version = draft_version + 1
               where id = %s""",
            (note, note, record_id),
        )
        return Response({"ok": True, "note": note}, status=200)

    version = review_content_version(freeze_images(student_problem(problem), problem), problem.answer)
    if (not published or published["version"] != version or request.data.get("version") != version
            or version == original["version"]):
        return Response({"detail": "수정한 문항의 Cloudflare 배포를 확인한 뒤 재검토를 요청해 주세요."}, status=409)
    if original["verdict"] == "pass":
        return Response({"detail": "불량 또는 개선 필요 기록에서 재검토를 요청해 주세요."}, status=400)
    db.execute("select active from public.review_reviewers where id = %s", (original["reviewer_id"],))
    if not db.fetchone()["active"]:
        return Response({"detail": "기존 검토자의 계정이 비활성화되어 있습니다."}, status=409)
    db.execute("""insert into public.review_assignments
        (reviewer_id, batch, build_id, problem_key, language, version, static_id, title, original_review_id)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s) on conflict do nothing""",
        (original["reviewer_id"], original["batch"], published["build_id"], *identity, version,
         published["static_id"], published["title"], record_id))
    if ensure_workflow_state_table(db):
        db.execute(
            """insert into public.review_problem_states (problem_key, language, status, updated_by, updated_at)
               values (%s, %s, 'open', %s, clock_timestamp())
               on conflict (problem_key, language) do update set status = 'open', updated_by = excluded.updated_by, updated_at = clock_timestamp()""",
            (*identity, request.user.get_username()),
        )
    return Response({"ok": True}, status=201)


@api_view(["GET", "POST"])
@permission_classes([IsReviewAdmin])
@with_review_store
def review_admin(request, *, db):
    if request.method == "GET":
        has_all_access_col = ensure_can_review_all_column(db, create_missing=not review_read_only())
        all_access_expr = "r.can_review_all" if has_all_access_col else "false as can_review_all"
        db.execute(f"""select r.id, r.display_name, r.active, {all_access_expr},
                          to_jsonb(r)->>'avatar_data' as avatar_data,
                          count(a.id) as assigned,
                          count(a.submitted_at) as completed,
                          count(*) filter (where a.original_review_id is not null and a.submitted_at is null) as pending,
                          count(*) filter (where a.verdict = 'fail') as fail_count,
                          count(*) filter (where a.verdict = 'improve') as improve_count,
                          count(*) filter (where a.verdict = 'pass') as pass_count,
                          count(*) filter (where a.submitted_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul') as today_completed,
                          round(avg(extract(epoch from (a.submitted_at - a.opened_at))) filter (
                              where a.submitted_at is not null and a.opened_at is not null
                                and a.submitted_at >= a.opened_at
                                and extract(epoch from (a.submitted_at - a.opened_at)) <= 3600
                          ))::int as avg_seconds
                       from public.review_reviewers r left join public.review_assignments a on a.reviewer_id = r.id
                       group by r.id order by r.display_name, r.id""")
        reviewers = db.fetchall()
        db.execute(f"""select * from public.review_build_items where build_id = ({LATEST_BUILD})
                    order by language, grade, category, problem_key""")
        build_items = db.fetchall()
        fixed_pending_count = 0
        approved_count = 0
        try:
            with _savepoint(db):
                db.execute(
                    """select
                         count(*) filter (where status = 'fixed_pending_deploy') as fixed_pending_count,
                         count(*) filter (where status = 'approved') as approved_count
                       from public.review_problem_states"""
                )
                counts_row = db.fetchone()
                if counts_row:
                    fixed_pending_count = int(counts_row["fixed_pending_count"] or 0)
                    approved_count = int(counts_row["approved_count"] or 0)
        except Exception:
            fixed_pending_count = 0
            approved_count = 0
        db.execute("""select a.id, r.display_name as reviewer_name, a.batch, a.problem_key, a.language,
                          a.title, a.verdict, a.note, a.tested_build_id, a.opened_at, a.submitted_at,
                          a.original_review_id
                       from public.review_assignments a
                       join public.review_reviewers r on r.id = a.reviewer_id
                       where a.submitted_at is not null
                       order by a.submitted_at desc limit 1000""")
        activity = db.fetchall()
        return Response({
            "reviewers": reviewers,
            "items": build_items,
            "fixed_pending_count": fixed_pending_count,
            "approved_count": approved_count,
            "activity": activity,
        })
    if request.data.get("action") == "invite":
        return invite_reviewer(request, db)
    if request.data.get("action") == "set_all_access":
        try:
            reviewer = UUID(str(request.data.get("reviewer_id")))
        except ValueError:
            return Response({"detail": "검토자를 선택해 주세요."}, status=400)
        can_review_all = request.data.get("can_review_all")
        if type(can_review_all) is not bool:
            return Response({"detail": "전체 문항 권한 값을 확인해 주세요."}, status=400)
        if not ensure_can_review_all_column(db):
            return Response({"detail": "can_review_all 컬럼 생성 권한이 없습니다. 협업 검토 마이그레이션 SQL을 적용해 주세요."}, status=503)
        db.execute(
            "update public.review_reviewers set can_review_all = %s where id = %s returning id",
            (can_review_all, reviewer),
        )
        if not db.fetchone():
            return Response({"detail": "검토자를 찾지 못했습니다."}, status=404)
        return Response({"ok": True, "can_review_all": can_review_all}, status=200)
    if request.data.get("action") == "bulk_retest":
        states = fetch_workflow_states(db)
        fixed_pairs = [k for k, v in states.items() if v["status"] == "fixed_pending_deploy"]
        if not fixed_pairs:
            return Response({"created": 0, "skipped": 0, "detail": "수정 완료(재배포 대기) 상태인 문항이 없습니다."}, status=200)
        db.execute(f"select * from public.review_build_items where build_id = ({LATEST_BUILD})")
        latest_by_key = {(row["problem_key"], row["language"]): row for row in db.fetchall()}
        created_total = 0
        skipped_total = 0
        reset_pairs = []
        for pair in fixed_pairs:
            published_item = latest_by_key.get(pair)
            if not published_item:
                skipped_total += 1
                continue
            db.execute(
                """select a.id, a.reviewer_id, a.batch, a.version
                   from public.review_assignments a
                   join public.review_reviewers r on r.id = a.reviewer_id and r.active = true
                   where a.problem_key = %s and a.language = %s
                     and a.submitted_at is not null
                     and a.verdict in ('fail', 'improve')
                     and a.version <> %s
                   order by a.submitted_at desc""",
                (*pair, published_item["version"]),
            )
            originals = db.fetchall()
            if not originals:
                skipped_total += 1
                continue
            seen_reviewers = set()
            inserted_for_problem = 0
            for orig in originals:
                if orig["reviewer_id"] in seen_reviewers:
                    continue
                seen_reviewers.add(orig["reviewer_id"])
                db.execute(
                    """insert into public.review_assignments
                        (reviewer_id, batch, build_id, problem_key, language, version, static_id, title, original_review_id)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s) on conflict do nothing""",
                    (
                        orig["reviewer_id"],
                        orig["batch"],
                        published_item["build_id"],
                        *pair,
                        published_item["version"],
                        published_item["static_id"],
                        published_item["title"],
                        orig["id"],
                    ),
                )
                inserted_for_problem += db.rowcount
            created_total += inserted_for_problem
            if inserted_for_problem > 0:
                reset_pairs.append(pair)
        if reset_pairs and ensure_workflow_state_table(db):
            for pair in reset_pairs:
                db.execute(
                    "update public.review_problem_states set status = 'open', updated_by = %s, updated_at = clock_timestamp() where problem_key = %s and language = %s",
                    (request.user.get_username(), *pair),
                )
        return Response({"created": created_total, "skipped": skipped_total}, status=201)
    if request.data.get("action") != "assign":
        return Response({"detail": "관리 작업을 선택해 주세요."}, status=400)
    try:
        reviewer = UUID(str(request.data.get("reviewer_id")))
    except ValueError:
        return Response({"detail": "검토자를 선택해 주세요."}, status=400)
    batch = request.data.get("batch")
    items = request.data.get("items")
    build = request.data.get("build_id")
    if (not isinstance(batch, str) or not 0 < len(batch.strip()) <= 120
            or not isinstance(build, str) or not isinstance(items, list) or not 0 < len(items) <= 500
            or any(type(item) is not int or not 0 < item < 2**63 for item in items)):
        return Response({"detail": "배정 이름과 문항을 확인해 주세요."}, status=400)
    db.execute("select active from public.review_reviewers where id = %s", (reviewer,))
    record = db.fetchone()
    if not record or not record["active"]:
        return Response({"detail": "활성 검토자를 선택해 주세요."}, status=400)
    db.execute(f"""select static_id from public.review_build_items
                   where build_id = %s and build_id = ({LATEST_BUILD}) and static_id = any(%s)""", (build, items))
    if {row["static_id"] for row in db.fetchall()} != set(items):
        return Response({"detail": "테스트 배포가 바뀌었습니다. 목록을 새로 불러와 주세요."}, status=409)
    db.execute("""insert into public.review_assignments
        (reviewer_id, batch, build_id, problem_key, language, version, static_id, title)
        select %s, %s, build_id, problem_key, language, version, static_id, title
        from public.review_build_items where build_id = %s and static_id = any(%s)
        order by array_position(%s::bigint[], static_id) on conflict do nothing""", (reviewer, batch.strip(), build, items, items))
    return Response({"created": db.rowcount}, status=201)


@api_view(["GET", "POST"])
@permission_classes([IsReviewAdmin])
@with_review_store
def reviewer_report(request, reviewer_id, *, db):
    db.execute("select 1 from public.review_reviewers where id = %s", (reviewer_id,))
    if not db.fetchone():
        raise NotFound()
    if request.method == "POST":
        return save_reviewer_avatar(request, reviewer_id, db)

    current_year = timezone.localdate(timezone=ZoneInfo("Asia/Seoul")).year
    try:
        year = int(request.query_params.get("year", current_year))
        if not 2000 <= year <= current_year:
            raise ValueError
    except ValueError:
        return Response({"detail": "조회 연도를 확인해 주세요."}, status=400)

    if request.query_params.get("view") == "entries":
        return reviewer_report_entries(request, reviewer_id, year, db)

    db.execute("""
        select distinct extract(year from submitted_at at time zone 'Asia/Seoul')::int as year
        from public.review_assignments where reviewer_id = %s and submitted_at is not null
        order by year desc
    """, (reviewer_id,))
    years = [row["year"] for row in db.fetchall()]
    bounds = (reviewer_id, date(year, 1, 1), date(year + 1, 1, 1))
    db.execute(f"""
        select (a.submitted_at at time zone 'Asia/Seoul')::date as day, a.verdict,
               count(*) as count, count(*) filter (where a.original_review_id is not null) as retests
        from public.review_assignments a where {REVIEWER_PERIOD}
        group by day, a.verdict order by day
    """, bounds)
    days = db.fetchall()
    db.execute(f"""
        select a.problem_key, a.language, {REVIEW_CATEGORY} as category, a.verdict, count(*) as count
        from public.review_assignments a {REVIEW_BUILD_METADATA} where {REVIEWER_PERIOD}
        group by a.problem_key, a.language, {REVIEW_CATEGORY}, a.verdict
    """, bounds)
    rows = db.fetchall()
    types = reviewer_problem_types(rows)
    categories, problem_types = {}, {}
    for row in rows:
        verdict = row["verdict"]
        for totals, label in [(categories, row["category"]), (problem_types, types.get((row["problem_key"], row["language"])))]:
            counts = totals.setdefault(label or "", {"pass": 0, "improve": 0, "fail": 0})
            if verdict in counts:
                counts[verdict] += row["count"]
    return Response({"current_year": current_year, "years": years, "days": days,
                     "categories": categories, "problem_types": problem_types})


REVIEWER_PERIOD = """a.reviewer_id = %s and a.submitted_at is not null
    and a.submitted_at >= (%s::timestamp at time zone 'Asia/Seoul')
    and a.submitted_at < (%s::timestamp at time zone 'Asia/Seoul')"""
REVIEW_BUILD_METADATA = """
    join public.review_build_items assigned
      on (assigned.build_id, assigned.problem_key, assigned.language) = (a.build_id, a.problem_key, a.language)
    left join public.review_build_items tested
      on (tested.build_id, tested.problem_key, tested.language) = (a.tested_build_id, a.problem_key, a.language)
"""
REVIEW_CATEGORY = "coalesce(nullif(tested.category, ''), nullif(assigned.category, ''))"
REVIEW_AVATAR_PREFIX = "data:image/jpeg;base64,"


def reviewer_problem_types(rows):
    keys = {row["problem_key"] for row in rows}
    return {(key, language): problem_type for key, language, problem_type in
            Problem.objects.filter(problem_id__in=keys).order_by().values_list("problem_id", "language", "problem_type")}


def reviewer_report_entries(request, reviewer_id, year, db):
    query = request.query_params
    verdict = query.get("verdict", "")
    try:
        offset = int(query.get("offset", 0))
        if offset < 0 or offset >= 2**63 or verdict not in ("", "pass", "improve", "fail"):
            raise ValueError
        if query.get("day"):
            start = date.fromisoformat(query["day"])
            if start.year != year:
                raise ValueError
            end = start + timedelta(days=1)
        elif query.get("month"):
            month = int(query["month"])
            start = date(year, month, 1)
            end = date(year + (month == 12), 1 if month == 12 else month + 1, 1)
        else:
            start, end = date(year, 1, 1), date(year + 1, 1, 1)
    except (ValueError, OverflowError):
        return Response({"detail": "조회 기간이나 판정을 확인해 주세요."}, status=400)

    db.execute(f"""
        with page as (
            select a.id, a.problem_key, a.language, a.title, a.verdict, a.note, a.batch,
                   a.submitted_at, a.tested_build_id, a.original_review_id,
                   coalesce(tested.grade, assigned.grade) as grade, {REVIEW_CATEGORY} as category
            from public.review_assignments a {REVIEW_BUILD_METADATA}
            where {REVIEWER_PERIOD} and (%s = '' or a.verdict = %s)
            order by a.submitted_at desc, a.id desc limit 21 offset %s
        )
        select page.*, original.verdict as original_verdict,
               coalesce((select json_agg(json_build_object('id', n.id, 'editor_name', n.editor_name,
                        'note', n.note, 'created_at', n.created_at, 'previous', n.review_id <> page.id)
                        order by n.created_at, n.id)
                        from public.review_editor_notes n
                        where n.review_id in (page.id, page.original_review_id)), '[]') as editor_notes
        from page left join public.review_assignments original on original.id = page.original_review_id
        order by page.submitted_at desc, page.id desc
    """, (reviewer_id, start, end, verdict, verdict, offset))
    rows = db.fetchall()
    types = reviewer_problem_types(rows)
    for row in rows:
        row["problem_type"] = types.get((row["problem_key"], row["language"]))
    return Response({"entries": rows[:20], "has_more": len(rows) > 20})


def save_reviewer_avatar(request, reviewer_id, db):
    avatar = request.data.get("avatar_data")
    if "avatar_data" not in request.data:
        return Response({"detail": "저장할 프로필 사진을 선택해 주세요."}, status=400)
    if avatar is not None:
        try:
            if not isinstance(avatar, str) or len(avatar) > 40000 or not avatar.startswith(REVIEW_AVATAR_PREFIX):
                raise ValueError
            image = base64.b64decode(avatar.removeprefix(REVIEW_AVATAR_PREFIX), validate=True)
            if not image.startswith(b"\xff\xd8\xff") or not image.endswith(b"\xff\xd9"):
                raise ValueError
        except (ValueError, binascii.Error):
            return Response({"detail": "프로필 사진 형식이나 크기를 확인해 주세요."}, status=400)
    db.execute("update public.review_reviewers set avatar_data = %s where id = %s", (avatar, reviewer_id))
    return Response({"avatar_data": avatar})


def invite_reviewer(request, db):
    email = request.data.get("email", "")
    name = request.data.get("name", "")
    raw_password = request.data.get("password", "")
    password = raw_password if isinstance(raw_password, str) else ""
    try:
        validate_email(email)
    except (TypeError, ValidationError):
        return Response({"detail": "검토자 이메일을 확인해 주세요."}, status=400)
    if not isinstance(name, str) or not 0 < len(name.strip()) <= 120:
        return Response({"detail": "검토자 이름을 확인해 주세요."}, status=400)
    url = os.environ.get("REVIEW_SUPABASE_URL", "").rstrip("/")
    secret = os.environ.get("REVIEW_SUPABASE_SECRET_KEY", "")
    if not secret or urlsplit(url).scheme != "https":
        return Response({"detail": "검토자 계정 생성 환경(REVIEW_SUPABASE_URL, REVIEW_SUPABASE_SECRET_KEY)이 설정되지 않았습니다."}, status=503)

    db.execute("select id from auth.users where lower(email) = lower(%s)", (email,))
    existing = db.fetchone()
    if existing:
        user_id = existing["id"]
    else:
        if not 8 <= len(password) <= 128:
            return Response({"detail": "Supabase Users에 등록되지 않은 이메일입니다. 먼저 Supabase에서 계정을 생성해 주세요."}, status=400)
        create_req = Request(
            f"{url}/auth/v1/admin/users",
            data=json.dumps({
                "email": email,
                "password": password,
                "email_confirm": True,
                "user_metadata": {"display_name": name.strip()},
            }).encode(),
            headers={"apikey": secret, "Content-Type": "application/json"},
            method="POST",
        )
        if not secret.startswith("sb_secret_"):
            create_req.add_header("Authorization", f"Bearer {secret}")
        try:
            with urlopen(create_req, timeout=10) as response:
                user_id = UUID(json.load(response)["id"])
        except (URLError, TimeoutError, KeyError, ValueError):
            return Response({"detail": "Supabase 검토자 계정 생성에 실패했습니다. 키 권한과 이메일 형식을 확인해 주세요."}, status=502)
    can_review_all = bool(request.data.get("can_review_all", True))
    if ensure_can_review_all_column(db):
        db.execute(
            """insert into public.review_reviewers (id, display_name, can_review_all) values (%s, %s, %s)
               on conflict (id) do update set
                 display_name = excluded.display_name,
                 active = true,
                 can_review_all = excluded.can_review_all""",
            (user_id, name.strip(), can_review_all),
        )
    else:
        db.execute("""insert into public.review_reviewers (id, display_name) values (%s, %s)
                      on conflict (id) do update set display_name = excluded.display_name, active = true""", (user_id, name.strip()))
    return Response({"ok": True, "created": not bool(existing), "invited": not bool(existing)}, status=201)


class ReviewScreenshotUploadError(APIException):
    status_code = 502
    default_detail = "스크린샷을 저장하지 못했습니다. 다시 시도해 주세요."


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def attach_review_screenshot(request, problem_id: str, *, db):
    if getattr(request.user, "review_teacher_identity", None):
        raise PermissionDenied()
    problem = author_problem(request, problem_id)
    identity = (problem.problem_id, problem.language)

    image = request.FILES.get("image")
    if not image or not 0 < image.size <= MAX_REVIEW_SCREENSHOT_BYTES:
        return Response({"detail": "1.5MiB 이하의 스크린샷을 첨부해 주세요."}, status=400)
    raw = image.read()
    if (image.content_type == "image/webp" and raw[:4] == b"RIFF"
            and raw[8:12] == b"WEBP" and int.from_bytes(raw[4:8], "little") == len(raw) - 8):
        extension = "webp"
    elif image.content_type == "image/png" and raw.startswith(b"\x89PNG\r\n\x1a\n"):
        extension = "png"
    else:
        return Response({"detail": "WebP 또는 PNG 스크린샷을 첨부해 주세요."}, status=400)

    try:
        record_id = int(request.data.get("review_id", ""))
        container_width, viewport_width, viewport_height = (
            int(request.data.get(key, "")) for key in ("container_width", "viewport_width", "viewport_height")
        )
        dpr = float(request.data.get("device_pixel_ratio", ""))
        if (not 0 < record_id < 2**63 or not 0.5 <= dpr <= 6
                or not all(0 < value <= 10000 for value in (container_width, viewport_width, viewport_height))):
            raise ValueError
    except (TypeError, ValueError):
        return Response({"detail": "검토 기록과 화면 크기를 확인해 주세요."}, status=400)

    if not has_review_screenshots_table(db):
        return Response({"detail": "검토 스크린샷 저장소를 사용할 수 없습니다."}, status=503)
    db.execute(
        f"""select a.reviewer_id from public.review_assignments a
            where a.id = %s and a.problem_key = %s and a.language = %s and a.submitted_at is not null
              and exists (
                select 1 from public.review_build_items i
                where i.problem_key = a.problem_key and i.language = a.language
                  and i.version = a.version and i.build_id = ({LATEST_BUILD})
              )
            for update""",
        (record_id, *identity),
    )
    record = db.fetchone()
    if not record:
        raise NotFound("최신 배포 버전의 검토 기록을 찾을 수 없습니다.")
    state = fetch_workflow_state(db, *identity)
    if state and state["status"] == "approved":
        return Response({"detail": "최종 확정된 문항에는 스크린샷을 추가할 수 없습니다."}, status=409)
    db.execute("select count(*) as total from public.review_screenshots where review_id = %s", (record_id,))
    if db.fetchone()["total"] >= MAX_REVIEW_SCREENSHOTS:
        return Response({"detail": "검토 기록당 스크린샷을 최대 3장까지 첨부할 수 있습니다."}, status=409)

    reviewer_id = record["reviewer_id"]
    layout = "desktop" if container_width >= 960 else "tablet" if container_width >= 640 else "mobile"
    use_b2 = _b2_screenshot_enabled()
    content_type = image.content_type
    if use_b2:
        try:
            raw = _convert_screenshot_to_webp(raw, extension)
        except Exception:
            return Response({"detail": "스크린샷 WebP 변환에 실패했습니다."}, status=400)
        extension = "webp"
        content_type = "image/webp"
        prefix = "b2-"
    else:
        prefix = "r2-" if os.environ.get("REVIEW_SCREENSHOT_R2_TOKEN", "").strip() else ""
    storage_path = f"{reviewer_id}/{record_id}/{prefix}{uuid4()}.{extension}"
    db.execute(
        """insert into public.review_screenshots (
               review_id, reviewer_id, storage_path, content_type, layout_type, container_width,
               viewport_width, viewport_height, device_pixel_ratio, caption
           ) values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
           returning id""",
        (record_id, reviewer_id, storage_path, content_type, layout, container_width,
         viewport_width, viewport_height, dpr, "웹 에디터 검토"),
    )
    screenshot_id = db.fetchone()["id"]
    try:
        if use_b2:
            upload_b2_screenshot(storage_path, raw, content_type)
        elif prefix == "r2-":
            r2_screenshot_request(storage_path, "PUT", raw, content_type)
        else:
            upload_supabase_screenshot(storage_path, raw, content_type)
    except RuntimeError as exc:
        raise ReviewScreenshotUploadError(str(exc)) from exc
    except (URLError, TimeoutError, OSError) as exc:
        delete_review_screenshots([storage_path])
        raise ReviewScreenshotUploadError() from exc
    return Response({"id": screenshot_id}, status=201)


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def review_screenshot_image(request, screenshot_id: int, *, db):
    if not has_review_screenshots_table(db):
        raise NotFound("스크린샷을 찾을 수 없습니다.")
    db.execute(
        """select s.id, s.storage_path, s.content_type, a.problem_key, a.language, a.reviewer_id
           from public.review_screenshots s
           join public.review_assignments a on a.id = s.review_id
           where s.id = %s""",
        (screenshot_id,),
    )
    row = db.fetchone()
    if not row:
        raise NotFound("스크린샷을 찾을 수 없습니다.")
    linked = getattr(request.user, "review_teacher_identity", None)
    if linked:
        key = (row["problem_key"], row["language"])
        if row["reviewer_id"] != linked.reviewer_id or key not in reviewable_problem_keys(linked.reviewer_id, db=db):
            raise NotFound("스크린샷을 찾을 수 없습니다.")
    elif not is_admin(request.user):
        has_access = ProblemPublication.objects.filter(
            owner=request.user,
            problem__problem_id=row["problem_key"],
            problem__language=row["language"],
        ).exists()
        if not has_access:
            raise PermissionDenied()
    try:
        raw_bytes = download_review_screenshot(row["storage_path"])
    except RuntimeError as exc:
        return Response({"detail": str(exc)}, status=503)
    except (URLError, TimeoutError, OSError):
        return Response({"detail": "스크린샷 이미지를 불러오지 못했습니다."}, status=502)

    response = HttpResponse(raw_bytes, content_type=row.get("content_type") or "image/webp")
    response["Cache-Control"] = "private, max-age=3600"
    response["X-Content-Type-Options"] = "nosniff"
    return response


def _safe_export_slug(value: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]+", "_", value.strip("/"))
    return cleaned[:100] or "problem"


def _screenshot_extension(content_type: str, storage_path: str) -> str:
    lower = (content_type or "").lower()
    if lower == "image/png" or storage_path.lower().endswith(".png"):
        return "png"
    if lower == "image/jpeg" or storage_path.lower().endswith((".jpg", ".jpeg")):
        return "jpg"
    return "webp"


@api_view(["POST"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def export_review_for_ai(request, problem_id: str, *, db):
    if not settings.DEBUG:
        return Response(
            {"detail": "AI 수정용 로컬 내보내기는 로컬 개발 환경에서만 사용할 수 있습니다."},
            status=403,
        )
    problem = author_problem(request, problem_id)
    paths = resolve_problem_paths(problem_id)
    identity = (problem.problem_id, problem.language)

    raw_review_id = request.data.get("review_id")
    target_review_id = None
    if raw_review_id is not None:
        try:
            target_review_id = int(raw_review_id)
        except (TypeError, ValueError):
            return Response({"detail": "올바른 검토 ID가 아닙니다."}, status=400)

    if target_review_id is not None:
        db.execute(
            """select a.id, r.display_name, a.version, a.tested_build_id, a.verdict, a.note, a.submitted_at
               from public.review_assignments a
               join public.review_reviewers r on r.id = a.reviewer_id
               where a.id = %s and a.problem_key = %s and a.language = %s""",
            (target_review_id, *identity),
        )
    else:
        db.execute(
            """select a.id, r.display_name, a.version, a.tested_build_id, a.verdict, a.note, a.submitted_at
               from public.review_assignments a
               join public.review_reviewers r on r.id = a.reviewer_id
               where a.problem_key = %s and a.language = %s and a.submitted_at is not null
               order by a.submitted_at desc, a.id desc
               limit 5""",
            identity,
        )
    records = db.fetchall()
    if not records:
        return Response({"detail": "내보낼 검토 기록이 없습니다."}, status=404)

    screenshot_map = fetch_review_screenshots(db, [row["id"] for row in records])

    repo_root = Path(getattr(settings, "BASE_DIR", Path.cwd())).resolve()
    export_dir = repo_root / ".tmp" / "review_context" / _safe_export_slug(problem_id)
    export_dir.mkdir(parents=True, exist_ok=True)

    exported_files: list[str] = []
    warnings: list[str] = []
    prompt_lines: list[str] = [
        "# 온쉼에듀 문항 검토 수정 요청",
        "",
        f"- 문항 ID: `{problem_id}` (`{problem.problem_id}` / `{problem.language}`)",
        f"- 문항 DSL 파일: `{paths.dsl_path.as_posix()}`",
        "- UI/반응형 기준: `DESIGN.md` (유형 1: >=960px, 유형 2: 640~959px, 유형 3: <640px)",
        "",
        "## 검토 의견 및 첨부 스크린샷",
    ]

    for row in records:
        verdict_label = VERDICT_LABELS.get(row.get("verdict") or "", row.get("verdict") or "미판정")
        prompt_lines.append("")
        prompt_lines.append(f"### 검토 #{row['id']} · {verdict_label} ({row['display_name']})")
        if row.get("tested_build_id"):
            prompt_lines.append(f"- 테스트 빌드: `{row['tested_build_id']}` / 버전 `{str(row.get('version') or '')[:12]}`")
        note_text = (row.get("note") or "").strip()
        prompt_lines.append(f"- 검토 의견:\n  > {note_text.replace(chr(10), chr(10) + '  > ') if note_text else '(메모 없음)'}")

        shots = screenshot_map.get(row["id"], [])
        if shots:
            prompt_lines.append("- 첨부 스크린샷 (문제지문·캔버스·답안 영역):")
            for idx, shot in enumerate(shots, start=1):
                ext = _screenshot_extension(shot.get("content_type", ""), shot.get("storage_path", ""))
                filename = f"review_{row['id']}_shot_{idx}_{shot['layout_type']}_{shot['container_width']}px.{ext}"
                file_path = export_dir / filename
                layout_desc = LAYOUT_TYPE_LABELS.get(shot["layout_type"], shot["layout_type"])
                try:
                    raw_bytes = download_review_screenshot(shot["storage_path"])
                    file_path.write_bytes(raw_bytes)
                    exported_files.append(file_path.as_posix())
                    prompt_lines.append(
                        f"  {idx}. `{file_path.as_posix()}` — {layout_desc}, 문제영역 {shot['container_width']}px, "
                        f"화면 {shot['viewport_width']}×{shot['viewport_height']} (DPR {shot['device_pixel_ratio']})"
                    )
                except Exception:
                    warnings.append(f"스크린샷 #{shot['id']} 다운로드 실패")
                    prompt_lines.append(
                        f"  {idx}. (다운로드 실패 · screenshot #{shot['id']}) — {layout_desc}, 문제영역 {shot['container_width']}px"
                    )

    prompt_lines.extend([
        "",
        "## 요청 사항",
        "위 첨부 스크린샷과 검토 의견, 기기별 화면 크기(모바일/태블릿/PC)를 함께 확인하고",
        f"`{paths.dsl_path.as_posix()}`(필요 시 공통 렌더러 `packages/student-renderer`)를 수정해 주세요.",
    ])

    prompt_text = "\n".join(prompt_lines) + "\n"
    brief_path = export_dir / "review_brief.md"
    brief_path.write_text(prompt_text, encoding="utf-8")

    return Response({
        "export_dir": export_dir.as_posix(),
        "brief_path": brief_path.as_posix(),
        "files": exported_files,
        "warnings": warnings,
        "prompt": prompt_text,
    })
