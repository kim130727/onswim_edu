from contextlib import contextmanager
from unittest.mock import MagicMock
from urllib.parse import quote
from uuid import uuid4

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.editor import review_views
from modu_math_web.learning.models import Problem, ProblemPublication


@pytest.mark.django_db
def test_review_api_can_open_and_save_a_registered_bank_problem_without_a_local_dsl(tmp_path, monkeypatch, settings):
    settings.DEBUG = False
    settings.ALLOWED_HOSTS = ["testserver"]
    settings.PROBLEMS_ROOT = tmp_path
    monkeypatch.delenv("MODU_PROBLEM_BANK_REVIEW_READ_ONLY", raising=False)
    source = "ko/길이와 시간/S3_초등_3_009171.dsl.py"
    problem = Problem.objects.create(problem_id="S3_초등_3_009171", language="ko")
    ProblemPublication.objects.create(problem=problem, source_path=source)
    admin = get_user_model().objects.create_user("editor-review-admin", email="editor-review-admin@example.test", is_staff=True)
    outsider = get_user_model().objects.create_user("unassigned-editor")
    teachers, _ = Group.objects.get_or_create(name="modu_teachers")
    outsider.groups.add(teachers)

    def authenticated(user):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
        return client

    db = MagicMock()
    db.fetchone.return_value = None
    db.fetchall.return_value = []

    @contextmanager
    def fake_review_store():
        yield db

    monkeypatch.setattr(review_views, "review_store", fake_review_store)
    url = "/api/editor/reviews/problems/" + quote(source) + "/"
    client = authenticated(admin)
    assert client.get(url).data["records"] == []
    assert authenticated(outsider).get(url).status_code == 403
    assert client.get(url.replace("009171", "009999")).status_code == 404

    published = {"build_id": "fixture-build", "version": "a" * 64, "title": "길이와 시간", "static_id": 55}
    verdict = {"action": "verdict", "verdict": "pass"}
    db.fetchone.side_effect = [published, None]
    rejected = client.post(url, verdict, format="json")
    assert rejected.status_code == 409
    assert "연결된 검토자 계정이 없습니다" in rejected.data["detail"]
    assert not any("insert into public.review_assignments" in call.args[0] for call in db.execute.call_args_list)

    reviewer_id = uuid4()
    db.fetchone.side_effect = [published, {"id": reviewer_id}, {"pass": 1}]
    assert client.post(url, verdict, format="json").status_code == 201
    insert = next(call.args for call in db.execute.call_args_list if "insert into public.review_assignments" in call.args[0])
    assert insert[1][0] == reviewer_id
