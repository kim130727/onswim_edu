import json
from base64 import b64decode
from datetime import timedelta
from pathlib import Path
from sqlite3 import connect
from uuid import uuid4

import pytest
from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.learning.models import Problem, ProblemPublication, StudioEditLease
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore

PREFIX = Path(__file__).resolve().parents[1] / "fixtures/problems/ko/P3_1_01_00040_15621"
EDITOR_ID = f"ko/{PREFIX.name}.dsl.py"
BASE_URL = f"/api/editor/studio/problems/{EDITOR_ID}/"


@pytest.fixture
def studio(settings, tmp_path):
    settings.DEBUG = True
    settings.STUDIO_DB_PATH = str(tmp_path / "studio.sqlite")
    store = StudioRevisionStore(Path(settings.STUDIO_DB_PATH), initialize=True)
    artifacts = {
        key: json.loads(PREFIX.with_name(f"{PREFIX.name}.{suffix}.json").read_bytes())
        for key, suffix in {
            "semantic": "semantic", "solvable": "solvable.v1.2", "layout": "layout", "renderer": "renderer",
        }.items()
    }
    approved = store.seed_approved(EDITOR_ID, artifacts, actor="import", reason="Existing approved fixture")
    owner = User.objects.create_user("studio-owner")
    peer = User.objects.create_user("studio-peer")
    admin = User.objects.create_user("studio-admin", is_staff=True)
    teacher_group, _ = Group.objects.get_or_create(name="modu_teachers")
    teacher_group.user_set.add(owner, peer)
    live = Problem.objects.create(problem_id="public-studio-id", language="ko", answer={"value": "published"})
    ProblemPublication.objects.create(
        problem=live, owner=owner, source_path=EDITOR_ID, status="published", visibility="public",
    )

    def as_user(user):
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")
        return client

    return store, artifacts, approved, live, as_user(owner), as_user(peer), as_user(admin)


def _save(client, approved, artifacts, field="x", amount=1):
    slot = artifacts["layout"]["slots"][0]
    saved = client.patch(
        BASE_URL + "draft/",
        {
            "parent_revision": approved,
            "expected_version": None,
            "patches": [{"op": "update", "target": slot["id"], "value": {field: slot["content"][field] + amount}}],
        },
        format="json",
    )
    assert saved.status_code == 200, saved.data
    return saved.data["version"]


def _commit(client, version):
    response = client.post(
        BASE_URL + "revisions/", {"expected_version": version, "reason": "Adjust layout"}, format="json",
    )
    assert response.status_code == 201, response.data
    return BASE_URL + f"revisions/{response.data['revision']}/", response.data["revision"]


@pytest.mark.django_db
def test_studio_api_isolates_authored_changes_and_approves_only_after_submission(studio):
    store, artifacts, approved, live, owner, peer, admin = studio
    assert APIClient().get(BASE_URL + "draft/").status_code == 401
    assert peer.get(BASE_URL + "draft/").status_code == 404
    assert owner.get("/api/editor/studio/review-queue/").status_code == 403
    version = _save(owner, approved, artifacts)
    assert owner.get(BASE_URL + "draft/").data["draft"]["version"] == version
    assert owner.get(BASE_URL + "draft-preview/").data["revision"] == version
    assert owner.post(
        BASE_URL + "draft-preview/", {"revision": "stale", "answer": "697"}, format="json",
    ).status_code == 409
    assert admin.get(BASE_URL + "draft-preview/").status_code == 404
    assert admin.get(BASE_URL + "draft/").data["draft"] is None
    assert owner.patch(
        BASE_URL + "draft/", {"parent_revision": approved, "expected_version": None}, format="json",
    ).status_code == 409
    url, revision = _commit(owner, version)
    assert admin.get(url + "comparison/").status_code == 404
    response = owner.post(url + "submit/", format="json")
    assert response.status_code == 200, response.data
    assert admin.get("/api/editor/studio/review-queue/?limit=1").data["items"][0]["revision"] == revision
    compared = admin.get(url + "comparison/").data
    assert compared["changes"]
    assert compared["approved"] == artifacts
    preview = admin.get(url + f"preview/?approved={approved}")
    assert preview.status_code == 200, preview.data
    assert preview.data["approved"]["revision"] == str(approved)
    assert preview.data["candidate"]["revision"] == str(revision)
    assert "_answer" not in preview.data["candidate"]
    assert owner.post(url + "decision/", {"decision": "approve", "reason": "Check"}, format="json").status_code == 403
    response = admin.post(
        url + "decision/",
        {"decision": "approve", "expected_approved": compared["current_approved"], "reason": "Verified"},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert store.get_approved(EDITOR_ID)[0] == revision
    assert admin.get(url + f"preview/?approved={approved}").status_code == 409
    assert not admin.get("/api/editor/studio/review-queue/").data["items"]
    live.refresh_from_db()
    assert live.answer == {"value": "published"}


@pytest.mark.django_db
def test_rejection_is_retained_and_cannot_be_approved_or_resubmitted(studio):
    store, artifacts, approved, _, owner, _, admin = studio
    url, _ = _commit(owner, _save(owner, approved, artifacts))
    response = owner.post(url + "submit/", format="json")
    assert response.status_code == 200, response.data
    decision = admin.post(url + "decision/", {"decision": "reject", "reason": "Review again"}, format="json")
    assert decision.status_code == 200
    assert owner.get(BASE_URL + "revisions/").data["items"][0]["rejection_reason"] == "Review again"
    assert owner.post(url + "submit/", format="json").status_code == 409
    assert admin.post(
        url + "decision/", {"decision": "approve", "expected_approved": approved, "reason": "Check"}, format="json",
    ).status_code == 409
    assert store.get_approved(EDITOR_ID)[0] == approved


@pytest.mark.django_db
def test_studio_store_is_opt_in_and_legacy_schema_upgrade_retains_backup(studio, settings):
    store, _, _, _, owner, _, _ = studio
    with connect(store.path) as db:
        db.execute("DROP TABLE studio_rejections")
        db.execute("PRAGMA user_version=1")
    assert owner.get(BASE_URL + "draft/").status_code == 503
    StudioRevisionStore(store.path, initialize=True)
    assert store.path.with_name(store.path.name + ".v1.bak").is_file()
    assert owner.get(BASE_URL + "draft/").status_code == 200
    settings.STUDIO_DB_PATH = ""
    assert owner.get(BASE_URL + "draft/").status_code == 404


@pytest.mark.django_db
def test_admin_can_assign_one_problem_to_multiple_editors_and_a_scoped_reviewer(studio):
    store, artifacts, approved, _, owner, peer, admin = studio
    peer_id = User.objects.get(username="studio-peer").pk
    assignments = BASE_URL + "assignments/"
    assert owner.post(assignments, {"user_id": peer_id, "role": "editor"}, format="json").status_code == 403
    assert owner.get("/api/editor/studio/assignment-users/?q=peer").status_code == 403
    assert admin.get("/api/editor/studio/assignment-users/?q=peer").data["items"] == [
        {"id": peer_id, "username": "studio-peer"},
    ]
    editor_grant = admin.post(assignments, {"user_id": peer_id, "role": "editor"}, format="json")
    assert editor_grant.status_code == 200
    peer_version = _save(peer, approved, artifacts)
    owner_version = _save(owner, approved, artifacts)
    assert peer_version != owner_version
    assert peer.get(BASE_URL + "draft/").data["draft"]["version"] == peer_version
    assert owner.get(BASE_URL + "draft/").data["draft"]["version"] == owner_version
    url, revision = _commit(owner, owner_version)
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert peer.get(url + "comparison/").status_code == 404

    reviewer_grant = admin.post(assignments, {"user_id": peer_id, "role": "reviewer"}, format="json")
    assert reviewer_grant.status_code == 200
    assert peer.get("/api/editor/studio/capabilities/").data == {
        "can_review": True, "can_decide": False, "assets_enabled": False,
    }
    assert admin.delete(assignments + f"{editor_grant.data['id']}/").status_code == 204
    assert peer.get(BASE_URL + "draft/").status_code == 404
    assert peer.get(url + "comparison/").data["can_decide"] is False
    assert peer.get("/api/editor/studio/review-queue/").data["items"][0]["revision"] == revision
    assert peer.post(url + "decision/", {"decision": "reject", "reason": "Review"}, format="json").status_code == 403

    assert admin.delete(assignments + f"{reviewer_grant.data['id']}/").status_code == 204
    assert peer.get(url + "comparison/").status_code == 404
    assert peer.get("/api/editor/studio/review-queue/").status_code == 403
    assert store.get_approved(EDITOR_ID)[0] == approved


@pytest.mark.django_db
def test_studio_catalog_filters_subject_independently_of_language_and_respects_assignment(studio):
    _, _, _, _, owner, peer, admin = studio
    korean_english = Problem.objects.create(
        problem_id="english-in-ko", language="ko", grade=3, catalog_data={"subject": "english", "title": "English worksheet"},
    )
    ProblemPublication.objects.create(problem=korean_english, source_path="ko/english-worksheet.dsl.py")
    ukrainian_math = Problem.objects.create(
        problem_id="math-in-uk", language="uk", grade=3, catalog_data={"subject": "math", "title": "Перелік задач"},
    )
    ProblemPublication.objects.create(problem=ukrainian_math, source_path="uk/math-worksheet.dsl.py")
    path = "/api/editor/studio/catalog/"
    assert admin.get(path, {"subject": "english", "language": "uk"}).data["items"] == []
    assert [row["editor_id"] for row in admin.get(path, {"subject": "english", "language": "ko"}).data["items"]] == [
        "ko/english-worksheet.dsl.py",
    ]
    assert owner.get(path, {"subject": "english"}).data["items"] == []
    page = admin.get(path, {"grade": 3, "limit": 1}).data
    assert len(page["items"]) == 1 and page["next_offset"] == 1
    assert peer.get(path).data["items"] == []
    peer_id = User.objects.get(username="studio-peer").pk
    assert admin.post(
        "/api/editor/studio/problems/uk/math-worksheet.dsl.py/assignments/",
        {"user_id": peer_id, "role": "reviewer"}, format="json",
    ).status_code == 200
    assert [row["language"] for row in peer.get(path, {"q": "Перелік"}).data["items"]] == ["uk"]


@pytest.mark.django_db
@pytest.mark.parametrize("peer_field, status", [("y", 201), ("x", 409)])
def test_rebase_only_combines_independent_fields_and_creates_an_unapproved_draft(studio, peer_field, status):
    store, artifacts, approved, _, owner, peer, admin = studio
    peer_id = User.objects.get(username="studio-peer").pk
    assert admin.post(
        BASE_URL + "assignments/", {"user_id": peer_id, "role": "editor"}, format="json",
    ).status_code == 200
    our_url, ours = _commit(owner, _save(owner, approved, artifacts, "x", 2))
    their_url, theirs = _commit(peer, _save(peer, approved, artifacts, peer_field, 3))
    assert owner.post(our_url + "submit/", format="json").status_code == 200
    assert peer.post(their_url + "submit/", format="json").status_code == 200
    accepted = admin.post(their_url + "decision/", {
        "decision": "approve", "expected_approved": approved, "reason": "Verified",
    }, format="json")
    assert accepted.status_code == 200, accepted.data

    response = owner.post(our_url + "rebase/", {"expected_approved": theirs}, format="json")
    assert response.status_code == status, response.data
    if status == 201:
        content = response.data["artifacts"]["layout"]["slots"][0]["content"]
        assert content["x"] == artifacts["layout"]["slots"][0]["content"]["x"] + 2
        assert content["y"] == artifacts["layout"]["slots"][0]["content"]["y"] + 3
        assert response.data["parent_revision"] == theirs
    else:
        assert response.data["conflicts"][0]["reason"] == "both_edited"
        assert owner.get(BASE_URL + "draft/").data["draft"] is None
    assert store.get_approved(EDITOR_ID)[0] == theirs
    assert owner.get(our_url + "comparison/").data["revision"] == ours


@pytest.mark.django_db
def test_translation_stays_independent_and_needs_review_after_source_approval(studio):
    store, artifacts, approved, _, owner, _, admin = studio
    translated_id = "uk/translated.dsl.py"
    translated_revision = store.seed_approved(translated_id, artifacts, actor="import", reason="Translation")
    translation = Problem.objects.create(problem_id="translated", language="uk")
    ProblemPublication.objects.create(
        problem=translation, source_path=translated_id, owner=User.objects.get(username="studio-owner"),
    )
    path = f"/api/editor/studio/problems/{translated_id}/translation/"
    assert owner.put(path, {"source_editor_id": EDITOR_ID}, format="json").status_code == 403
    linked = admin.put(path, {"source_editor_id": EDITOR_ID}, format="json")
    assert linked.status_code == 200 and linked.data["needs_review"] is True
    assert linked.data["source_language"] == "ko" and linked.data["translation_language"] == "uk"
    reviews = {"source_revision": approved, "translation_revision": translated_revision}
    assert owner.post(path, reviews, format="json").status_code == 403
    assert admin.post(path, reviews, format="json").data["needs_review"] is False

    url, revision = _commit(owner, _save(owner, approved, artifacts))
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert admin.post(url + "decision/", {
        "decision": "approve", "expected_approved": approved, "reason": "Verify",
    }, format="json").status_code == 200
    state = owner.get(path).data
    assert state["needs_review"] is True
    assert state["current_source_revision"] == revision
    assert state["current_translation_revision"] == translated_revision
    assert admin.post(path, reviews, format="json").status_code == 409
    assert store.get_approved(translated_id)[0] == translated_revision


@pytest.mark.django_db
def test_studio_deduplicates_assets_and_exports_only_explicit_student_attachments(studio, settings, tmp_path):
    store, artifacts, approved, _, owner, peer, admin = studio
    root = tmp_path / "uploads"
    settings.STUDIO_ASSET_ROOT = str(root)
    png = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB9sAAAAASUVORK5CYII=")
    jpeg = b"\xff\xd8\xff\xd9"
    version = _save(owner, approved, artifacts)

    def upload(current, name, data, visibility=None):
        fields = {"expected_version": current, "name": name, "file": SimpleUploadedFile(name, data)}
        if visibility:
            fields["visibility"] = visibility
        response = owner.post(BASE_URL + "draft-assets/", fields)
        assert response.status_code == 201, response.data
        return response.data

    unchanged = upload(version, "private.png", png)
    published = upload(unchanged["version"], "student.png", png, "student")
    private = upload(published["version"], "internal.jpg", jpeg)
    assets = private["artifacts"]["assets"]
    assert assets["private.png"]["sha256"] == assets["student.png"]["sha256"]
    assert assets["private.png"]["visibility"] == "editor"
    assert len([path for path in root.glob("*/*") if path.is_file()]) == 2

    url, revision = _commit(owner, private["version"])
    assert peer.get(url + "assets/private.png/").status_code == 404
    file = owner.get(url + "assets/private.png/")
    assert file.status_code == 200
    assert b"".join(file.streaming_content) == png
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert admin.post(url + "decision/", {
        "decision": "approve", "expected_approved": approved, "reason": "Verified",
    }, format="json").status_code == 200

    output = tmp_path / "review-build"
    call_command("build_studio_release", studio_db=store.path, output=output, build_id="asset-test")
    files = list((output / "static-data" / "assets").iterdir())
    assert [file.name for file in files] == [assets["student.png"]["sha256"]]
    assert files[0].read_bytes() == png
    assert store.get_approved(EDITOR_ID)[0] == revision


@pytest.mark.django_db
def test_edit_lease_renews_for_one_tab_expires_and_can_be_released_by_admin(studio):
    _, artifacts, approved, _, owner, peer, admin = studio
    peer_id = User.objects.get(username="studio-peer").pk
    assert admin.post(
        BASE_URL + "assignments/", {"user_id": peer_id, "role": "editor"}, format="json",
    ).status_code == 200
    path = BASE_URL + "edit-lease/"
    first, second = str(uuid4()), str(uuid4())
    got = owner.put(path, {"session": first}, format="json")
    assert got.status_code == 200 and got.data["lease"]["mine"] is True
    assert owner.put(path, {"session": second}, format="json").status_code == 409
    assert peer.put(path, {"session": second}, format="json").status_code == 409
    assert peer.patch(
        BASE_URL + "draft/", {"parent_revision": approved, "expected_version": None}, format="json",
    ).status_code == 409
    assert owner.get(path, HTTP_X_STUDIO_EDIT_SESSION=first).data["lease"]["mine"] is True
    slot = artifacts["layout"]["slots"][0]
    assert owner.patch(
        BASE_URL + "draft/",
        {"parent_revision": approved, "expected_version": None,
         "patches": [{"op": "update", "target": slot["id"], "value": {"x": slot["content"]["x"] + 2}}]},
        format="json", HTTP_X_STUDIO_EDIT_SESSION=first,
    ).status_code == 200
    assert peer.delete(path, {"session": second, "force": True}, format="json").status_code == 403

    StudioEditLease.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert peer.put(path, {"session": second}, format="json").status_code == 200
    assert admin.delete(path, {"force": True}, format="json").status_code == 204
    assert owner.get(path, HTTP_X_STUDIO_EDIT_SESSION=first).data["lease"] is None
