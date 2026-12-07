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


def ensure_workflow_state_table(db):
    try:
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
        db.execute("select problem_key, language, status, updated_by, updated_at, note from public.review_problem_states")
        return {(row["problem_key"], row["language"]): row for row in db.fetchall()}
    except Exception:
        return {}


def ensure_can_review_all_column(db):
    db.execute(
        """select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'review_reviewers'
             and column_name = 'can_review_all'"""
    )
    if db.fetchone():
        return True
    try:
        db.execute("alter table public.review_reviewers add column if not exists can_review_all boolean not null default false")
        return True
    except Exception:
        return False


@api_view(["GET"])
@permission_classes([IsTeacherOrAdmin])
@with_review_store
def review_summary(request, *, db):
    publications = ProblemPublication.objects.exclude(source_path="").select_related("problem")
    if not is_admin(request.user):
        publications = publications.filter(owner=request.user)
    sources = {(pub.problem.problem_id, pub.problem.language): pub.source_path for pub in publications}
    states = fetch_workflow_states(db)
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
        key_pair = (row.pop("problem_key"), row.pop("language"))
        source = sources.get(key_pair)
        if source:
            state = states.get(key_pair)
            row["workflow_status"] = state["status"] if state else "open"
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
        records = db.fetchall()
        states = fetch_workflow_states(db)
        state = states.get(identity)
        return Response({
            "published": published,
            "ready": bool(published and version == published["version"]),
            "records": records,
            "workflow_status": state["status"] if state else "open",
            "workflow_updated_by": state["updated_by"] if state else "",
            "workflow_updated_at": state["updated_at"] if state else None,
            "workflow_note": state["note"] if state else "",
        })

    action = request.data.get("action")
    if action in ("mark_fixed", "approve", "reopen"):
        if action == "approve" and not is_admin(request.user):
            return Response({"detail": "최종 확정은 관리자만 실행할 수 있습니다."}, status=403)
        if not ensure_workflow_state_table(db):
            return Response({"detail": "review_problem_states 테이블 생성 권한이 없습니다. 마이그레이션 SQL을 적용해 주세요."}, status=503)
        next_status = (
            "fixed_pending_deploy"
            if action == "mark_fixed"
            else "approved"
            if action == "approve"
            else "open"
        )
        raw_note = request.data.get("note")
        cleaned_note = raw_note.strip()[:1000] if isinstance(raw_note, str) else ""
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
        return Response({"ok": True, "workflow_status": next_status}, status=200)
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
        if reviewer_id is None:
            db.execute("select id from public.review_reviewers where active = true order by display_name, id limit 1")
            fallback_reviewer = db.fetchone()
            if not fallback_reviewer:
                return Response({"detail": "먼저 [검토 관리]에서 검토자를 1명 이상 등록해 주세요."}, status=409)
            reviewer_id = fallback_reviewer["id"]

        db.execute(
            """insert into public.review_assignments
                (reviewer_id, batch, build_id, problem_key, language, version, static_id, title,
                 draft_verdict, draft_note, verdict, note, tested_build_id, submitted_at)
               values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, clock_timestamp())
               on conflict (reviewer_id, problem_key, language, version, original_review_id)
               do update set
                 draft_verdict = excluded.draft_verdict,
                 draft_note = excluded.draft_note,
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
        return Response({"ok": True}, status=201)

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
        has_all_access_col = ensure_can_review_all_column(db)
        all_access_expr = "r.can_review_all" if has_all_access_col else "false as can_review_all"
        db.execute(f"""select r.id, r.display_name, r.active, {all_access_expr},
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
        states = fetch_workflow_states(db)
        fixed_keys = [k for k, v in states.items() if v["status"] == "fixed_pending_deploy"]
        approved_count = sum(1 for v in states.values() if v["status"] == "approved")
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
            "fixed_pending_count": len(fixed_keys),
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
