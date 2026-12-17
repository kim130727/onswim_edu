"""Tests for Studio source image WebP conversion, CLI batch import, and cached API serving."""

from __future__ import annotations

from io import BytesIO, StringIO
import random

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from PIL import Image, ImageDraw
import pytest
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.learning.models import StudioSourceProblem
from modu_math_web.problem_bank import object_storage as st
from modu_math_web.problem_bank.source_images import (
    convert_source_image,
    put_source_blob,
    read_source_blob,
)


def _make_clean_math_png(width=800, height=600, label="1") -> bytes:
    img = Image.new("RGB", (width, height), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 40, width - 40, height - 40], outline=(20, 20, 20), width=3)
    draw.line([80, 120, width - 80, 120], fill=(30, 30, 30), width=2)
    draw.text((100, 70), f"Problem {label}: 24 + 38 = ?", fill=(0, 0, 0))
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_noisy_scan_jpg(width=2400, height=1800) -> bytes:
    rng = random.Random(42)
    pixels = bytes(rng.randrange(0, 256) for _ in range(width * height * 3))
    img = Image.frombytes("RGB", (width, height), pixels)
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def test_convert_source_image_auto_policy_clean_vs_noisy():
    clean = convert_source_image(_make_clean_math_png(), policy="auto")
    assert clean.compression_mode == "lossless"
    assert clean.width == 800
    assert clean.height == 600
    assert clean.image_key.startswith(f"source-images/{clean.image_hash[:2]}/")
    assert clean.thumbnail_key.startswith(f"thumbnails/{clean.thumbnail_hash[:2]}/")
    assert clean.thumbnail_size < clean.image_size or clean.thumbnail_size < 15_000

    noisy = convert_source_image(_make_noisy_scan_jpg(), policy="auto", max_dimension=1600)
    assert max(noisy.width, noisy.height) == 1600
    assert noisy.compression_mode == "lossy"


def test_put_and_read_source_blob_local_and_b2_no_redownload(tmp_path, monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "objects"))
    converted = convert_source_image(_make_clean_math_png(label="local"))
    calls = put_source_blob(converted.image_key, converted.image_bytes)
    assert calls == 0
    assert read_source_blob("source", converted.image_hash) == converted.image_bytes

    # Verify B2 adapter uses a single put_object call with zero get_object re-downloads
    st._B2_OBJECT_CACHE.clear()
    monkeypatch.setenv("STORAGE_BACKEND", "b2")
    monkeypatch.setenv("B2_CONTENT_BUCKET", "test-content-bucket")
    put_calls = []
    get_calls = []

    class FakeS3Client:
        def put_object(self, **kwargs):
            put_calls.append(kwargs)

        def get_object(self, **kwargs):
            get_calls.append(kwargs)
            return {"Body": BytesIO(converted.image_bytes)}

    fake_adapter = object.__new__(st.BackblazeB2StorageAdapter)
    fake_adapter.role = "CONTENT"
    fake_adapter.bucket = "test-content-bucket"
    fake_adapter.client = FakeS3Client()
    monkeypatch.setattr(st, "bucket", lambda role: fake_adapter)

    b2_calls = put_source_blob(converted.image_key, converted.image_bytes)
    assert b2_calls == 1
    assert len(put_calls) == 1
    assert len(get_calls) == 0  # Zero Class B downloads during bulk upload

    # Subsequent read hits in-memory cache with zero B2 calls
    assert read_source_blob("source", converted.image_hash) == converted.image_bytes
    assert len(get_calls) == 0


@pytest.mark.django_db
def test_cli_import_source_images_dry_run_and_idempotent_import(tmp_path, monkeypatch):
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "objects"))

    src_dir = tmp_path / "source_import" / "수학" / "초등3학년" / "1학기" / "01_덧셈과뺄셈"
    src_dir.mkdir(parents=True)
    (src_dir / "G3-0001.png").write_bytes(_make_clean_math_png(label="1"))
    (src_dir / "G3-0002.png").write_bytes(_make_clean_math_png(label="2"))

    dry_out = StringIO()
    call_command("import_source_images", str(tmp_path / "source_import"), dry_run=True, stdout=dry_out)
    assert "[DRY-RUN]" in dry_out.getvalue()
    assert StudioSourceProblem.objects.count() == 0

    real_out = StringIO()
    call_command("import_source_images", str(tmp_path / "source_import"), workers=2, stdout=real_out)
    assert "ok=2" in real_out.getvalue()
    assert StudioSourceProblem.objects.count() == 2

    first = StudioSourceProblem.objects.get(title="G3-0001")
    assert first.subject == "수학"
    assert first.grade == "초등3학년"
    assert first.semester == "1학기"
    assert first.unit == "01_덧셈과뺄셈"
    assert first.authoring_status == "unwritten"

    # Second run skips both duplicates
    rerun_out = StringIO()
    call_command("import_source_images", str(tmp_path / "source_import"), stdout=rerun_out)
    assert "ok=0 dup=2" in rerun_out.getvalue()
    assert StudioSourceProblem.objects.count() == 2


@pytest.mark.django_db
def test_studio_source_api_import_cache_claim_and_link(tmp_path, monkeypatch, settings):
    settings.ALLOWED_HOSTS = ["testserver"]
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "objects"))

    User = get_user_model()
    admin = User.objects.create_user("src-admin", is_staff=True)
    teacher_a = User.objects.create_user("src-teacher-a")
    teacher_b = User.objects.create_user("src-teacher-b")
    teachers_group, _ = Group.objects.get_or_create(name="modu_teachers")
    teacher_a.groups.add(teachers_group)
    teacher_b.groups.add(teachers_group)

    def client_for(user):
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
        return c

    admin_api = client_for(admin)
    a_api = client_for(teacher_a)
    b_api = client_for(teacher_b)

    png1 = _make_clean_math_png(label="API-1")
    upload = SimpleUploadedFile("G3-1001.png", png1, content_type="image/png")

    # Non-admin cannot import
    denied = a_api.post("/api/editor/studio/sources/import/", {"files": [upload]}, format="multipart")
    assert denied.status_code == 403

    # Admin imports successfully; duplicate is skipped on retry
    upload.seek(0)
    resp = admin_api.post(
        "/api/editor/studio/sources/import/",
        {"files": [upload], "grade": "초등 3학년", "unit": "덧셈과 뺄셈"},
        format="multipart",
    )
    assert resp.status_code == 201
    assert resp.data["summary"] == {"created": 1, "duplicates": 0, "failed": 0}
    created = resp.data["created"][0]
    source_id = created["id"]

    dup_upload = SimpleUploadedFile("G3-1001-copy.png", png1, content_type="image/png")
    dup_resp = admin_api.post("/api/editor/studio/sources/import/", {"files": [dup_upload]}, format="multipart")
    assert dup_resp.status_code == 200
    assert dup_resp.data["summary"] == {"created": 0, "duplicates": 1, "failed": 0}

    # List & stats
    listed = a_api.get("/api/editor/studio/sources/?status=unwritten&grade=초등 3학년")
    assert listed.status_code == 200
    assert listed.data["total"] == 1
    assert listed.data["items"][0]["thumbnail_url"].endswith(".webp")

    stats = a_api.get("/api/editor/studio/sources/stats/")
    assert stats.status_code == 200
    assert stats.data["total"] == 1
    assert stats.data["counts"]["unwritten"] == 1

    # Immutable blob serving + ETag 304
    thumb_url = created["thumbnail_url"]
    blob_resp = a_api.get(thumb_url)
    assert blob_resp.status_code == 200
    assert blob_resp["Content-Type"] == "image/webp"
    assert "immutable" in blob_resp["Cache-Control"]
    etag = blob_resp["ETag"]

    cached_resp = a_api.get(thumb_url, HTTP_IF_NONE_MATCH=etag)
    assert cached_resp.status_code == 304

    # Claim conflict + release + link
    assert a_api.post(f"/api/editor/studio/sources/{source_id}/claim/").status_code == 200
    assert b_api.post(f"/api/editor/studio/sources/{source_id}/claim/").status_code == 409
    assert b_api.post(f"/api/editor/studio/sources/{source_id}/release/").status_code == 403
    assert a_api.post(f"/api/editor/studio/sources/{source_id}/release/").status_code == 200

    linked = a_api.post(
        f"/api/editor/studio/sources/{source_id}/link/",
        {"editor_id": "ko/drafts/G3-1001.dsl.py"},
        format="json",
    )
    assert linked.status_code == 200
    assert linked.data["editor_id"] == "ko/drafts/G3-1001.dsl.py"
    assert linked.data["authoring_status"] == "unreviewed"

    # Atomic create-from-source for MCP / manual authoring
    png2 = _make_clean_math_png(label="API-2")
    upload2 = SimpleUploadedFile("G3-1002.png", png2, content_type="image/png")
    resp2 = admin_api.post(
        "/api/editor/studio/sources/import/",
        {"files": [upload2], "grade": "초등 3학년", "unit": "덧셈과 뺄셈"},
        format="multipart",
    )
    assert resp2.status_code == 201
    source2_id = resp2.data["created"][0]["id"]

    settings.PROBLEMS_ROOT = tmp_path / "problems"
    (tmp_path / "problems").mkdir(parents=True, exist_ok=True)
    created_problem = a_api.post(f"/api/editor/studio/sources/{source2_id}/create/", {}, format="json")
    assert created_problem.status_code == 201
    assert created_problem.data["editor_id"].endswith(".dsl.py")
    assert created_problem.data["source"]["authoring_status"] == "unreviewed"

    # Re-creating on an already-linked source returns 409
    duplicate_create = a_api.post(f"/api/editor/studio/sources/{source2_id}/create/", {}, format="json")
    assert duplicate_create.status_code == 409

    # AI dataset export returns linked items
    dataset = a_api.get("/api/editor/studio/sources/ai-dataset/?only_linked=true")
    assert dataset.status_code == 200
    assert dataset.data["total"] == 2
    assert all(item["editor_id"] for item in dataset.data["items"])

    # Render diff pairs endpoint gracefully falls back when review store is unavailable
    empty_pairs = a_api.get("/api/editor/studio/render-diff-pairs/")
    assert empty_pairs.status_code == 200
    assert empty_pairs.data["available"] is False
    assert empty_pairs.data["items"] == []

    # When render diff pairs exist, endpoint enriches them with linked source problem metadata
    linked_editor_id = dataset.data["items"][0]["editor_id"]
    linked_language = dataset.data["items"][0]["language"]
    sample_pair = {
        "after_review_id": 22,
        "before_review_id": 11,
        "problem_key": linked_editor_id,
        "language": linked_language,
        "before_version": "v1",
        "after_version": "v2",
        "before_studio_revision_id": 101,
        "after_studio_revision_id": 102,
        "before_verdict": "improve",
        "after_verdict": "pass",
        "before_human_score": 65,
        "after_human_score": 98,
        "before_issue_tags": ["layout_overlap"],
        "after_issue_tags": [],
        "before_note": "라벨 겹침",
        "after_note": "해결됨",
        "before_layout_type": "mobile",
        "after_layout_type": "mobile",
        "before_container_width": 390,
        "after_container_width": 390,
        "before_render_snapshot": {"schema_version": "render_snapshot.v1", "nodes": []},
        "after_render_snapshot": {"schema_version": "render_snapshot.v1", "nodes": []},
        "before_render_metrics": {"overlap_count": 2},
        "after_render_metrics": {"overlap_count": 0},
        "resolved_at": "2026-12-17T12:00:00+00:00",
    }
    monkeypatch.setattr(
        "modu_math_web.editor.studio_source_views._fetch_render_diff_pairs",
        lambda **kwargs: ([sample_pair], True),
    )

    pairs_res = a_api.get("/api/editor/studio/render-diff-pairs/?layout_type=mobile&same_layout_only=true")
    assert pairs_res.status_code == 200
    assert pairs_res.data["available"] is True
    assert len(pairs_res.data["items"]) == 1
    assert pairs_res.data["items"][0]["source_id"] == dataset.data["items"][0]["source_id"]
    assert pairs_res.data["items"][0]["image_url"].endswith(".webp")
    assert pairs_res.data["items"][0]["before_render_metrics"]["overlap_count"] == 2
    assert pairs_res.data["items"][0]["after_render_metrics"]["overlap_count"] == 0

    dataset_with_pairs = a_api.get(
        "/api/editor/studio/sources/ai-dataset/?only_linked=true&include_render_pairs=true"
    )
    assert dataset_with_pairs.status_code == 200
    matched = [i for i in dataset_with_pairs.data["items"] if i["editor_id"] == linked_editor_id][0]
    assert len(matched["render_diff_pairs"]) == 1
    assert matched["render_diff_pairs"][0]["after_review_id"] == 22
