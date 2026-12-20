from contextlib import contextmanager, nullcontext
from unittest.mock import MagicMock
from urllib.parse import quote
from uuid import uuid4

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.editor import review_views
from modu_math_web.learning.models import Problem, ProblemPublication


@pytest.mark.django_db
def test_review_summary_matches_latest_build_to_the_problem_bank_catalog(monkeypatch, settings):
    settings.ALLOWED_HOSTS = ["testserver"]
    admin = get_user_model().objects.create_user("summary-admin", is_staff=True)
    # Regression guard: a publication with source_path=None must not cause a 500 error.
    null_prob = Problem.objects.create(problem_id="null-source-prob", language="ko")
    ProblemPublication.objects.create(problem=null_prob, owner=admin, source_path=None)
    api = APIClient()
    api.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=admin).key}")
    db = MagicMock()
    monkeypatch.setattr(review_views, "review_store", lambda: nullcontext(db))
    monkeypatch.setattr(review_views, "fetch_workflow_states", lambda db: {})
    monkeypatch.setattr(review_views, "purge_approved_screenshots_batch", lambda db, limit: 0)
    bank = MagicMock()
    monkeypatch.setattr(review_views, "linked_review_bank", lambda request: bank)
    bank.editor_catalog.return_value = [
        {"problem_id": key, "language": "ko", "editor_id": f"ko/{key}.dsl.py"}
        for key in ("deployed", "draft")
    ]
    db.fetchall.return_value = [
        {"problem_key": "deployed", "language": "ko", "fail": 0, "improve": 0, "pass": 0, "pending": 0},
    ]

    response = api.get("/api/editor/reviews/summary/?catalog=problem-bank")
    assert response.status_code == 200
    assert response.data["items"] == {
        "ko/deployed.dsl.py": {"fail": 0, "improve": 0, "pass": 0, "pending": 0, "workflow_status": "open"},
    }
    query = db.execute.call_args.args[0]
    assert "assignment.version = item.version" in query
    assert query.count("assignment.submitted_at is not null") == 3


@pytest.mark.django_db
def test_review_api_can_open_and_save_a_registered_bank_problem_without_a_local_dsl(tmp_path, monkeypatch, settings):
    settings.DEBUG = False
    settings.ALLOWED_HOSTS = ["testserver"]
    settings.PROBLEMS_ROOT = tmp_path
    monkeypatch.delenv("MODU_PROBLEM_BANK_REVIEW_READ_ONLY", raising=False)
    monkeypatch.delenv("REVIEW_SCREENSHOT_R2_TOKEN", raising=False)
    monkeypatch.setenv("STORAGE_BACKEND", "local")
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
    monkeypatch.setattr(review_views, "_REVIEWER_ID_CACHE", {})
    url = "/api/editor/reviews/problems/" + quote(source) + "/"
    client = authenticated(admin)
    outsider_client = authenticated(outsider)
    assert client.get(url).data["records"] == []
    assert outsider_client.get(url).status_code == 403
    assert client.get(url.replace("009171", "009999")).status_code == 404

    published = {"build_id": "fixture-build", "version": "a" * 64, "title": "길이와 시간", "static_id": 55}
    verdict = {"action": "verdict", "verdict": "pass"}
    db.fetchone.side_effect = [published, None, None]
    rejected = client.post(url, verdict, format="json")
    assert rejected.status_code == 409
    assert "연결된 검토자 계정이 없습니다" in rejected.data["detail"]
    assert not any("insert into public.review_assignments" in call.args[0] for call in db.execute.call_args_list)

    reviewer_id = uuid4()
    db.fetchone.side_effect = [published, None, {"id": reviewer_id}, {"active": True}, {"pass": 1}]
    assert client.post(url, verdict, format="json").status_code == 201
    insert = next(call.args for call in db.execute.call_args_list if "insert into public.review_assignments" in call.args[0])
    assert insert[1][0] == reviewer_id

    upload = MagicMock()
    monkeypatch.setattr(review_views, "upload_supabase_screenshot", upload)
    monkeypatch.setattr(review_views, "has_review_screenshots_table", lambda db: True)
    png = bytes.fromhex(
        "89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c02"
        "0000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082"
    )

    def attachment():
        return {
            "image": SimpleUploadedFile("preview.png", png, content_type="image/png"),
            "review_id": "42",
            "container_width": "680",
            "viewport_width": "720",
            "viewport_height": "1024",
            "device_pixel_ratio": "2",
        }

    screenshot_url = url + "screenshots/"
    assert outsider_client.post(screenshot_url, attachment(), format="multipart").status_code == 403
    db.fetchone.side_effect = [None]
    assert client.post(screenshot_url, attachment(), format="multipart").status_code == 404
    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, {"status": "approved"}]
    assert client.post(screenshot_url, attachment(), format="multipart").status_code == 409
    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, None, {"total": 3}]
    assert client.post(screenshot_url, attachment(), format="multipart").status_code == 409
    upload.assert_not_called()

    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, None, {"total": 2}, {"id": 99}]
    response = client.post(screenshot_url, attachment(), format="multipart")
    assert response.status_code == 201
    assert response.data == {"id": 99}
    insert = next(call.args[1] for call in db.execute.call_args_list if "insert into public.review_screenshots" in call.args[0])
    assert insert[:2] == (42, reviewer_id)
    assert insert[2].startswith(f"{reviewer_id}/42/")
    assert insert[3:9] == ("image/png", "tablet", 680, 720, 1024, 2.0)
    upload.assert_called_once_with(insert[2], png, "image/png")

    delete = MagicMock(return_value=True)
    monkeypatch.setattr(review_views, "delete_supabase_screenshots", delete)
    upload.side_effect = TimeoutError
    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, None, {"total": 2}, {"id": 100}]
    assert client.post(screenshot_url, attachment(), format="multipart").status_code == 502
    delete.assert_called_once_with([upload.call_args.args[0]])

    r2 = MagicMock(return_value=png)
    monkeypatch.setenv("REVIEW_SCREENSHOT_R2_TOKEN", "fixture-secret")
    monkeypatch.setattr(review_views, "r2_screenshot_request", r2)
    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, None, {"total": 1}, {"id": 101}]
    assert client.post(screenshot_url, attachment(), format="multipart").data == {"id": 101}
    key = r2.call_args.args[0]
    assert key.startswith(f"{reviewer_id}/42/r2-")
    r2.assert_called_once_with(key, "PUT", png, "image/png")
    r2.reset_mock()
    monkeypatch.setattr(review_views, "download_supabase_screenshot", lambda path: b"legacy")
    assert review_views.download_review_screenshot(key) == png
    r2.assert_called_once_with(key, "GET")
    legacy = f"{reviewer_id}/42/legacy.png"
    assert review_views.download_review_screenshot(legacy) == b"legacy"
    delete.reset_mock()
    assert review_views.delete_review_screenshots([key, legacy])
    assert r2.call_args.args == (key, "DELETE")
    delete.assert_called_once_with([legacy])

    # B2 backend converts PNG screenshots to WebP and stores/reads/deletes via B2
    b2_put = MagicMock()
    b2_get = MagicMock(return_value=b"RIFF\x04\x00\x00\x00WEBP")
    b2_del = MagicMock()
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    monkeypatch.setattr(review_views, "upload_b2_screenshot", b2_put)
    monkeypatch.setattr(review_views, "download_b2_screenshot", b2_get)
    monkeypatch.setattr(review_views, "delete_b2_screenshot", b2_del)
    db.fetchone.side_effect = [{"reviewer_id": reviewer_id}, None, {"total": 1}, {"id": 102}]
    assert client.post(screenshot_url, attachment(), format="multipart").data == {"id": 102}
    b2_key, b2_bytes, b2_mime = b2_put.call_args.args
    assert b2_key.startswith(f"{reviewer_id}/42/b2-") and b2_key.endswith(".webp")
    assert b2_mime == "image/webp"
    assert b2_bytes[:4] == b"RIFF" and b2_bytes[8:12] == b"WEBP"
    assert review_views.download_review_screenshot(b2_key) == b"RIFF\x04\x00\x00\x00WEBP"
    assert review_views.delete_review_screenshots([b2_key])
    b2_del.assert_called_once_with(b2_key)
