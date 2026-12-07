"""Review records for editors and reviewer administration for staff."""

import json
import os
from collections.abc import Mapping
from functools import wraps
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from uuid import UUID

from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from modu_math_web.learning.models import ProblemPublication
from modu_math_web.learning.platform_permissions import IsTeacherOrAdmin
from modu_math_web.learning.services.assignment_content import freeze_images
from modu_math_web.learning.services.assignments import student_problem
from modu_math_web.learning.services.authoring_access import source_publication
from modu_math_web.learning.services.problem_access import is_admin
from modu_math_web.learning.services.review_content import review_content_version
from modu_math_web.learning.services.review_store import LATEST_BUILD, ReviewStoreUnavailable, review_store

from .services.problems import resolve_problem_paths


class IsReviewAdmin(BasePermission):
    def has_permission(self, request, view):
        return is_admin(request.user)


def with_review_store(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        request = args[0]
        if request.method == "POST" and not isinstance(request.data, Mapping):
            return Response({"detail": "JSON 객체로 요청해 주세요."}, status=400)
        try:
            with review_store() as db:
                return view(*args, **kwargs, db=db)
        except ReviewStoreUnavailable:
            return Response({"detail": "검토 기록 저장소에 연결하지 못했습니다."}, status=503)
    return wrapped


def note_value(request):
    note = request.data.get("note")
    return note.strip() if isinstance(note, str) and 0 < len(note.strip()) <= 4000 else None


def author_problem(request, problem_id):
    try:
        publication = source_publication(resolve_problem_paths(problem_id))
    except (FileNotFoundError, ValueError) as exc:
        raise NotFound() from exc
    if not publication:
        raise NotFound("검토에 연결된 문항이 없습니다.")
    if not is_admin(request.user) and publication.owner_id != request.user.pk:
        raise PermissionDenied()
    return publication.problem


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def review_summary(request, *, db):
    publications = ProblemPublication.objects.exclude(source_path="").select_related("problem")
    if not is_admin(request.user):
        publications = publications.filter(owner=request.user)
    sources = {(pub.problem.problem_id, pub.problem.language): pub.source_path for pub in publications}
    db.execute(f"""select item.problem_key, item.language,
           count(*) filter (where assignment.verdict = 'fail') as fail,
           count(*) filter (where assignment.verdict = 'improve') as improve,
           count(*) filter (where assignment.verdict = 'pass') as pass,
           count(*) filter (where assignment.original_review_id is not null and assignment.submitted_at is null) as pending
        from public.review_build_items item
        left join public.review_assignments assignment on assignment.problem_key = item.problem_key
            and assignment.language = item.language and assignment.version = item.version
        where item.build_id = ({LATEST_BUILD}) group by item.problem_key, item.language""")
    result = {}
    for row in db.fetchall():
        source = sources.get((row.pop("problem_key"), row.pop("language")))
        if source:
            result[source.removesuffix("/problem.dsl.py")] = row
    return Response({"items": result, "admin": is_admin(request.user)})


@api_view(["GET", "POST"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def problem_reviews(request, problem_id, *, db):
    problem = author_problem(request, problem_id)
    identity = (problem.problem_id, problem.language)
    db.execute(f"""select * from public.review_build_items where problem_key = %s and language = %s
                   and build_id = ({LATEST_BUILD})""", identity)
    published = db.fetchone()
    if request.method == "GET":
        # Leave the DB copy and the deployed copy visible as distinct states to the editor.
        version = review_content_version(freeze_images(student_problem(problem), problem), problem.answer) if published else None
        db.execute("""select a.id, r.display_name, a.version, a.tested_build_id, a.verdict, a.note,
                   a.submitted_at, a.reviewer_id, a.original_review_id,
                   coalesce((select json_agg(n order by n.id) from public.review_editor_notes n
                             where n.review_id = a.id), '[]') as editor_notes
                   from public.review_assignments a join public.review_reviewers r on r.id = a.reviewer_id
                   where a.problem_key = %s and a.language = %s
                       and (a.submitted_at is not null or a.original_review_id is not null)
                   order by a.submitted_at desc nulls first, a.id desc""", identity)
        return Response({"published": published, "ready": bool(published and version == published["version"]),
                         "records": db.fetchall()})

    action = request.data.get("action")
    record_id = request.data.get("review_id")
    if type(record_id) is not int or not 0 < record_id < 2**63 or action not in ("note", "retest"):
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
    return Response({"ok": True}, status=201)


@api_view(["GET", "POST"])
@permission_classes([IsReviewAdmin])
@with_review_store
def review_admin(request, *, db):
    if request.method == "GET":
        db.execute("""select r.id, r.display_name, r.active, count(a.id) as assigned,
                          count(a.submitted_at) as completed,
                          count(*) filter (where a.original_review_id is not null and a.submitted_at is null) as pending
                       from public.review_reviewers r left join public.review_assignments a on a.reviewer_id = r.id
                       group by r.id order by r.display_name, r.id""")
        reviewers = db.fetchall()
        db.execute(f"""select * from public.review_build_items where build_id = ({LATEST_BUILD})
                    order by language, grade, category, problem_key""")
        return Response({"reviewers": reviewers, "items": db.fetchall()})
    if request.data.get("action") == "invite":
        return invite_reviewer(request, db)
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
    db.execute("""insert into public.review_reviewers (id, display_name) values (%s, %s)
                  on conflict (id) do update set display_name = excluded.display_name, active = true""", (user_id, name.strip()))
    return Response({"ok": True, "created": not bool(existing), "invited": not bool(existing)}, status=201)
