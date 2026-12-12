from contextlib import nullcontext
from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.learning import authentication, review_teacher_views
from modu_math_web.learning.models import ReviewTeacherIdentity
from modu_math_web.learning.services.review_teacher_auth import ReviewLoginRejected

LOGIN = "/api/v1/auth/reviewer-login/"


@pytest.mark.django_db
def test_active_reviewer_can_sign_in_as_separate_teacher_and_loses_access_on_revocation(monkeypatch):
    from modu_math_web.problem_bank import views as bank_views

    django_admin = get_user_model().objects.create_user("test-editor-admin", email="reviewer@example.test", is_staff=True)
    subject = uuid4()
    active = True
    monkeypatch.setattr(review_teacher_views, "verify_review_credentials", lambda **_: (subject, django_admin.email))
    monkeypatch.setattr(review_teacher_views, "active_reviewer", lambda *_args, **_kwargs: {"display_name": "검토 선생님"} if active else False)
    monkeypatch.setattr(authentication, "active_reviewer", lambda _: active)
    data = {"email": django_admin.email, "password": "review-password"}
    api = APIClient()

    first = api.post(LOGIN, data, format="json")
    assert first.status_code == 200
    assert first.data["user"]["role"] == "teacher"
    assert first.headers["Cache-Control"] == "no-store"
    user = ReviewTeacherIdentity.objects.get(pk=subject).user
    assert user.pk != django_admin.pk and not user.has_usable_password() and not user.is_staff
    assert api.post(LOGIN, data, format="json").data["user"]["id"] == user.pk

    api.credentials(HTTP_AUTHORIZATION=f"Token {first.data['token']}")
    assert api.post("/api/v1/auth/editor-session/").status_code == 204
    assert api.get("/api/v1/auth/me/").data["role"] == "teacher"
    assert api.get("/api/v1/admin/users/").status_code == 403
    monkeypatch.setattr(bank_views, "editor_enabled", lambda request, **kwargs: True)
    monkeypatch.setattr(bank_views, "repository", lambda: SimpleNamespace(get=lambda _: {"problem_id": "unassigned", "language": "ko"}))
    monkeypatch.setattr(bank_views, "reviewable_problem_keys", lambda _: set())
    assert api.post("/api/editor/problem-bank/editor/create/", {}, format="json").status_code == 403
    assert api.get("/api/editor/problem-bank/editor/ko/unassigned.dsl.py/").status_code == 404
    Token.objects.filter(user=user).update(created=timezone.now() - timedelta(hours=2))
    assert api.get("/api/v1/auth/me/").status_code == 401
    renewed = api.post(LOGIN, data, format="json")
    assert renewed.status_code == 200 and renewed.data["token"] != first.data["token"]
    api.credentials(HTTP_AUTHORIZATION=f"Token {renewed.data['token']}")
    active = False
    assert api.get("/api/v1/auth/me/").status_code == 401
    assert api.post(LOGIN, data, format="json").status_code == 403


@pytest.mark.django_db
def test_hosted_editor_uses_linked_review_scope_for_catalog_and_detail(settings, monkeypatch):
    from modu_math_web.learning.services.review_teacher_auth import linked_teacher
    from modu_math_web.problem_bank import views as bank_views

    settings.DEBUG = False
    settings.PROBLEM_BANK_WEB_EDITOR = True
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "unused")
    subject = uuid4()
    user = linked_teacher(subject, "reviewer@example.test", "Reviewer")
    token = Token.objects.create(user=user)
    monkeypatch.setattr(authentication, "active_reviewer", lambda reviewer_id: reviewer_id == subject)

    problem_id = "ko/unit/review_item.dsl.py"
    other_id = "uk/unit/review_item.dsl.py"
    rows = {
        editor_id: {
            "editor_id": editor_id, "source_path": f"examples/problems/{editor_id}",
            "problem_id": "review_item", "language": editor_id.split("/")[0],
            "artifacts": {}, "revision": 1, "digest": "digest",
        }
        for editor_id in (problem_id, other_id)
    }
    repo = SimpleNamespace(editor_catalog=lambda: rows.values(), get=rows.__getitem__, sources=lambda _: [], history=lambda _: [])
    monkeypatch.setattr(bank_views, "repository", lambda: repo)
    allowed = {("review_item", "ko")}
    monkeypatch.setattr(bank_views, "reviewable_problem_keys", lambda reviewer_id: allowed if reviewer_id == subject else set())

    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    page = api.get("/editor-konva/")
    assert page.status_code == 200 and b'data-problem-bank="true"' in page.content

    catalog = "/api/editor/problem-bank/editor/"
    assert [item["problem_id"] for item in api.get(catalog).json()["problems"]] == [problem_id]
    assert api.get(f"{catalog}{problem_id}/").status_code == 200
    assert api.get(f"{catalog}{other_id}/").status_code == 404
    assert api.post(f"{catalog}{problem_id}/layout-patch/", {}, format="json").status_code == 403
    assert api.post(f"{catalog}create/", {}, format="json").status_code == 404

    allowed.clear()
    assert api.get(catalog).json()["problems"] == []
    assert api.get(f"{catalog}{problem_id}/").status_code == 404


@pytest.mark.django_db
def test_linked_reviewer_sees_collaborative_summary_and_only_own_history(settings, monkeypatch):
    from modu_math_web.editor import review_views
    from modu_math_web.learning.services.review_teacher_auth import linked_teacher

    settings.DEBUG = False
    subject = uuid4()
    user = linked_teacher(subject, "reviewer@example.test", "Reviewer")
    token = Token.objects.create(user=user)
    monkeypatch.setattr(authentication, "active_reviewer", lambda reviewer_id: reviewer_id == subject)
    granted, other = "ko/unit/granted.dsl.py", "ko/unit/other.dsl.py"
    rows = {
        editor_id: {"editor_id": editor_id, "problem_id": key, "language": "ko"}
        for editor_id, key in ((granted, "granted"), (other, "other"))
    }
    bank = SimpleNamespace(editor_catalog=lambda: rows.values(), get=rows.__getitem__)
    monkeypatch.setattr(review_views, "linked_review_bank", lambda request: bank)

    class ReviewCursor:
        def execute(self, sql, params=()):
            if "join public.review_reviewers reviewer" in sql:
                assert params == (subject,)
                self.rows = [{"problem_key": "granted", "language": "ko"}]
            elif "group by item.problem_key" in sql:
                self.rows = [{"problem_key": key, "language": "ko", "pass": 2} for key in ("granted", "other")]
            elif "select * from public.review_build_items" in sql:
                self.rows = [{"version": "current"}]
            elif "join public.review_reviewers r" in sql:
                assert "a.reviewer_id = coalesce" in sql
                assert params == (True, "granted", "ko", subject)
                self.rows = [{"id": 1, "reviewer_id": subject, "editor_notes": []}]
            else:
                pytest.fail(f"Unexpected review query: {sql}")

        def fetchall(self):
            return self.rows

        def fetchone(self):
            return next(iter(self.rows), None)

    monkeypatch.setattr(review_views, "review_store", lambda: nullcontext(ReviewCursor()))
    monkeypatch.setattr(review_views, "fetch_workflow_states", lambda db: {})
    monkeypatch.setattr(review_views, "fetch_workflow_state", lambda db, *identity: None)
    monkeypatch.setattr(review_views, "fetch_review_screenshots", lambda db, ids: {})

    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
    from django.db import connection
    from django.test.utils import CaptureQueriesContext

    with CaptureQueriesContext(connection) as queries:
        summary = api.get("/api/editor/reviews/summary/")
    publication_queries = [q["sql"] for q in queries if "learning_problempublication" in q["sql"]]
    assert len(publication_queries) == 1
    assert "renderer_data" not in publication_queries[0]
    assert summary.status_code == 200 and not summary.data["admin"]
    assert summary.data["items"] == {granted: {"pass": 2, "workflow_status": "open"}}
    problem_url = f"/api/editor/reviews/problems/{granted}/"
    detail = api.get(problem_url)
    assert detail.status_code == 200 and detail.data["read_only"]
    assert [row["reviewer_id"] for row in detail.data["records"]] == [subject]
    assert api.get(f"/api/editor/reviews/problems/{other}/").status_code == 404
    assert api.post(problem_url, {"action": "approve"}, format="json").status_code == 403


@pytest.mark.django_db
def test_invalid_review_password_never_provisions_a_teacher(monkeypatch):
    def rejected(**_):
        raise ReviewLoginRejected

    monkeypatch.setattr(review_teacher_views, "verify_review_credentials", rejected)
    result = APIClient().post(LOGIN, {"email": "wrong@example.test", "password": "incorrect"}, format="json")
    assert result.status_code == 400
    assert not ReviewTeacherIdentity.objects.exists()
