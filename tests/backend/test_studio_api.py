import json
from base64 import b64decode
from datetime import timedelta
from pathlib import Path
from sqlite3 import connect
from types import SimpleNamespace
from uuid import uuid4

import pytest
from django.contrib.auth.models import Group, User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from modu_math_web.learning.models import Problem, ProblemPublication, StudioEditLease, StudioProblemAssignment, StudioReleaseRecord
from modu_math_web.problem_bank.studio_release import validate_release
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
def test_hosted_studio_uses_live_review_permissions_for_drafts_and_submissions(studio, settings, monkeypatch, tmp_path):
    from modu_math_web.editor import studio_views
    from modu_math_web.learning import authentication
    from modu_math_web.learning.services.review_teacher_auth import linked_teacher
    from modu_math_web.problem_bank import views as bank_views

    _, artifacts, _, published, owner, _, admin = studio
    settings.DEBUG = False
    settings.PROBLEM_BANK_WEB_EDITOR = True
    settings.STUDIO_HOSTED_WORKFLOW = True
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "fixture")
    hosted_store = StudioRevisionStore(tmp_path / "hosted.sqlite", initialize=True)
    monkeypatch.setattr(studio_views, "PostgresStudioRevisionStore", lambda _url, *, hosted: hosted_store)
    other_id = "uk/unassigned.dsl.py"
    bank_rows = {
        editor_id: {
            "editor_id": editor_id, "problem_id": "review-key", "language": language,
            "source_path": f"examples/problems/{editor_id}", "artifacts": artifacts, "revision": 5,
        }
        for editor_id, language in ((EDITOR_ID, "ko"), (other_id, "uk"))
    }
    bank = SimpleNamespace(editor_catalog=lambda: bank_rows.values(), get=bank_rows.__getitem__)
    monkeypatch.setattr(bank_views, "repository", lambda: bank)

    subject = uuid4()
    user = linked_teacher(subject, "reviewer@example.test", "Reviewer")
    StudioProblemAssignment.objects.create(publication=published.publication, user=user, role="editor")
    monkeypatch.setattr(authentication, "active_reviewer", lambda reviewer_id: reviewer_id == subject)
    allowed = set()
    monkeypatch.setattr(studio_views, "reviewable_problem_keys", lambda reviewer_id: allowed if reviewer_id == subject else set())
    reviewer = APIClient()
    reviewer.credentials(HTTP_AUTHORIZATION=f"Token {Token.objects.create(user=user).key}")

    assert reviewer.get(BASE_URL + "draft/").status_code == 404
    assert owner.get(BASE_URL + "draft/").status_code == 404
    allowed.add(("review-key", "ko"))
    page = reviewer.get("/editor-konva/")
    assert b'data-studio-linked="true"' in page.content
    assert reviewer.get(f"/api/editor/studio/problems/{other_id}/draft/").status_code == 404
    original = reviewer.get(BASE_URL + "draft/")
    assert original.status_code == 200 and original.data["draft"] is None
    approved = original.data["approved_revision"]
    version = _save(reviewer, approved, artifacts)
    assert reviewer.get(BASE_URL + "draft-preview/").status_code == 200
    revision_url, revision = _commit(reviewer, version)

    allowed.clear()
    assert reviewer.get(BASE_URL + "draft/").status_code == 404
    assert reviewer.post(revision_url + "submit/", format="json").status_code == 404
    allowed.update({("review-key", "ko"), ("review-key", "uk")})
    assert reviewer.get(f"/api/editor/studio/problems/{other_id}/draft/").status_code == 200
    assert reviewer.post(revision_url + "submit/", format="json").status_code == 200
    decision = {"decision": "approve", "expected_approved": approved, "reason": "Verified"}
    assert reviewer.post(revision_url + "decision/", decision, format="json").status_code == 403
    assert reviewer.post(f"/api/editor/problem-bank/editor/{EDITOR_ID}/layout-patch/", {}, format="json").status_code == 403
    assert admin.get("/api/editor/studio/review-queue/").data["items"][0]["revision"] == revision
    assert admin.get(revision_url + "comparison/").status_code == 200
    assert admin.post(revision_url + "decision/", decision, format="json").status_code == 200
    assert hosted_store.get_approved(EDITOR_ID)[0] == revision
    published.refresh_from_db()
    assert published.answer == {"value": "published"}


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
        db.execute("DROP TABLE studio_revision_scores")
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
        "can_review": True,
        "can_decide": False,
        "assets_enabled": False,
        "autosave_interval_seconds": 30,
        "edit_lease_seconds": 90,
        "allow_self_approval": True,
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
def test_scope_grants_match_all_filters_and_revoke_without_changing_owner_rights(studio):
    _, artifacts, approved, live, owner, peer, admin = studio
    live.grade = 3
    live.save(update_fields=["grade"])
    outside_scope = Problem.objects.create(problem_id="other-grade", language="ko", grade=4)
    ProblemPublication.objects.create(problem=outside_scope, source_path="ko/other-grade.dsl.py")
    translated = Problem.objects.create(problem_id="other-language", language="uk", grade=3)
    ProblemPublication.objects.create(problem=translated, source_path="uk/other-language.dsl.py")
    peer_id = User.objects.get(username="studio-peer").pk
    scopes = "/api/editor/studio/admin/scope-assignments/"
    grant = {"user_id": peer_id, "role": "reviewer", "subject": "math", "grade": 3, "language": "ko"}
    assert peer.post(scopes, grant, format="json").status_code == 403
    assert admin.post(scopes, {"user_id": peer_id, "role": "editor"}, format="json").status_code == 400
    reviewer_grant = admin.post(scopes, grant, format="json")
    assert reviewer_grant.status_code == 200
    assert admin.post(scopes, grant, format="json").data["id"] == reviewer_grant.data["id"]
    assert [row["editor_id"] for row in peer.get("/api/editor/studio/catalog/").data["items"]] == [EDITOR_ID]
    assert peer.get(BASE_URL + "draft/").status_code == 404
    url, revision = _commit(owner, _save(owner, approved, artifacts))
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert peer.get(url + "comparison/").status_code == 200
    assert peer.get("/api/editor/studio/review-queue/").data["items"][0]["revision"] == revision
    assert peer.post(url + "decision/", {"decision": "reject", "reason": "Check"}, format="json").status_code == 403

    editor_grant = admin.post(scopes, {**grant, "role": "editor"}, format="json")
    assert editor_grant.status_code == 200
    assert peer.get(BASE_URL + "draft/").status_code == 200
    assert admin.get(scopes, {"limit": 1}).data["next_offset"] == 1
    assert admin.delete(scopes + f"{editor_grant.data['id']}/").status_code == 204
    assert admin.delete(scopes + f"{reviewer_grant.data['id']}/").status_code == 204
    assert peer.get(BASE_URL + "draft/").status_code == 404
    assert peer.get(url + "comparison/").status_code == 404
    assert owner.get(BASE_URL + "draft/").status_code == 200


@pytest.mark.django_db
def test_unit_scope_uses_the_catalog_unit_and_does_not_cross_term_boundaries(studio):
    store, artifacts, approved, live, owner, peer, admin = studio
    live.grade = 3
    live.problem_id = "P3_1_01_scope"
    live.catalog_data = {"unit_topic": None, "unitTopic": " 덧셈 "}
    live.save(update_fields=["grade", "problem_id", "catalog_data"])
    second_id = "ko/second-semester.dsl.py"
    second_problem = Problem.objects.create(
        problem_id="second-term", language="ko", grade=3,
        catalog_data={"semester": "2", "unitNumber": 1, "unit": "덧셈"},
    )
    ProblemPublication.objects.create(problem=second_problem, source_path=second_id)
    for semester in ("1", "2"):
        unnumbered = Problem.objects.create(
            problem_id=f"unnumbered-term-{semester}", language="ko", grade=3,
            catalog_data={"semester": semester, "unit": "창작"},
        )
        ProblemPublication.objects.create(problem=unnumbered, source_path=f"ko/unnumbered-term-{semester}.dsl.py")
    second_approved = store.seed_approved(second_id, artifacts, actor="import", reason="Existing fixture")
    author = f"user:{User.objects.get(username='studio-owner').pk}"
    changed = {**artifacts, "semantic": {**artifacts["semantic"], "note": "Second semester revision"}}
    token = store.save_draft(
        second_id, author, parent_revision=second_approved, expected_version=None, artifacts=changed,
    )
    second_revision = store.commit(second_id, author, expected_version=token, reason="Other unit draft")
    store.submit_for_review(second_id, second_revision, author=author)

    units = "/api/editor/studio/unit-options/"
    query = {"subject": "math", "grade": 3, "language": "ko"}
    unit = "unit:1:01:덧셈"
    assert admin.get(units, query).data["items"] == [
        {"unit": unit, "label": "덧셈"},
        {"unit": "unit:2:01:덧셈", "label": "덧셈"},
        {"unit": "unit:term:1:창작", "label": "창작"},
        {"unit": "unit:term:2:창작", "label": "창작"},
    ]
    assert peer.get(units, query).data["items"] == []
    scopes = "/api/editor/studio/admin/scope-assignments/"
    grant = {**query, "user_id": User.objects.get(username="studio-peer").pk, "role": "reviewer", "unit": unit}
    assert admin.post(scopes, {**grant, "grade": 0}, format="json").status_code == 400
    assert admin.post(scopes, {**grant, "unit": "unit:1:01:없는 단원"}, format="json").status_code == 400
    reviewer = admin.post(scopes, grant, format="json")
    assert reviewer.status_code == 200
    assert peer.get(units, query).data["items"] == [{"unit": unit, "label": "덧셈"}]
    catalog = "/api/editor/studio/catalog/"
    assert [item["editor_id"] for item in peer.get(catalog, {**query, "unit": unit}).data["items"]] == [EDITOR_ID]
    assert peer.get(catalog, {**query, "unit": "unit:2:01:덧셈"}).data["items"] == []
    comparison, revision = _commit(owner, _save(owner, approved, artifacts))
    assert owner.post(comparison + "submit/", format="json").status_code == 200
    assert peer.get(comparison + "comparison/").status_code == 200
    second_url = f"/api/editor/studio/problems/{second_id}/"
    assert peer.get(second_url + f"revisions/{second_revision}/comparison/").status_code == 404
    queue = peer.get("/api/editor/studio/review-queue/").data["items"]
    assert [(item["editor_id"], item["revision"]) for item in queue] == [(EDITOR_ID, revision)]
    assert admin.post(scopes, {**grant, "role": "editor"}, format="json").status_code == 200
    assert peer.get(BASE_URL + "draft/").status_code == 200
    assert peer.get(second_url + "draft/").status_code == 404
    assert admin.delete(scopes + f"{reviewer.data['id']}/").status_code == 204
    assert peer.get(comparison + "comparison/").status_code == 404


@pytest.mark.django_db
def test_admin_group_membership_controls_editor_and_reviewer_access(studio):
    store, artifacts, approved, live, owner, peer, admin = studio
    live.grade = 3
    live.save(update_fields=["grade"])
    other = Problem.objects.create(problem_id="group-second-problem", language="ko", grade=4)
    other_id = "ko/other-group-problem.dsl.py"
    ProblemPublication.objects.create(problem=other, source_path=other_id, owner=User.objects.get(username="studio-owner"))
    store.seed_approved(other_id, artifacts, actor="import", reason="Other baseline")
    groups = "/api/editor/studio/admin/problem-groups/"
    member = {"editor_id": EDITOR_ID}
    scope = "/api/editor/studio/admin/scope-assignments/"
    peer_id = User.objects.get(username="studio-peer").pk
    assert peer.get(groups).status_code == 403
    assert peer.post(groups, {"name": "보충 문항"}, format="json").status_code == 403
    group_data = admin.post(groups, {"name": "보충 문항"}, format="json")
    assert group_data.status_code == 201
    group_id = group_data.data["id"]
    assert admin.post(groups, {"name": "보충 문항"}, format="json").data["id"] == group_id
    group = f"{groups}{group_id}/"
    members = group + "members/"
    assert peer.post(members, member, format="json").status_code == 403
    assert admin.post(members, member, format="json").status_code == 204
    assert admin.post(members, member, format="json").status_code == 204
    publications = admin.get(members).data["items"]
    assert len(publications) == 1
    assert admin.post(members, {"editor_id": "ko/not-in-bank.dsl.py"}, format="json").status_code == 404

    editor = {"user_id": peer_id, "role": "editor", "group_id": group_id}
    review = {**editor, "role": "reviewer", "grade": 3}
    assert admin.post(scope, editor, format="json").status_code == 200
    assert admin.post(scope, review, format="json").status_code == 200
    catalog = "/api/editor/studio/catalog/"
    assert [item["editor_id"] for item in peer.get(catalog).data["items"]] == [EDITOR_ID]
    assert peer.get(BASE_URL + "draft/").status_code == 200
    other_url = f"/api/editor/studio/problems/{other_id}/"
    assert peer.get(other_url + "draft/").status_code == 404
    url, revision = _commit(owner, _save(owner, approved, artifacts))
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert peer.get(url + "comparison/").status_code == 200
    assert peer.get("/api/editor/studio/review-queue/").data["items"][0]["revision"] == revision

    assert admin.post(members, {"editor_id": other_id}, format="json").status_code == 204
    assert peer.get(other_url + "draft/").status_code == 200
    other_source, other_artifacts = store.get_approved(other_id)
    author = f"user:{User.objects.get(username='studio-owner').pk}"
    changed = {**other_artifacts, "semantic": {**other_artifacts["semantic"], "note": "Other grade revision"}}
    version = store.save_draft(other_id, author, parent_revision=other_source, expected_version=None, artifacts=changed)
    other_revision = store.commit(other_id, author, expected_version=version, reason="Other grade")
    store.submit_for_review(other_id, other_revision, author=author)
    assert peer.get(other_url + f"revisions/{other_revision}/comparison/").status_code == 404
    assert [item["editor_id"] for item in peer.get("/api/editor/studio/review-queue/").data["items"]] == [EDITOR_ID]

    folder = "ko/group-folder"
    for path in (folder, f"{folder}/problem.dsl.py"):
        record = Problem.objects.create(problem_id=path, language="ko", grade=3)
        ProblemPublication.objects.create(problem=record, source_path=path)
    baseline = store.seed_approved(folder, artifacts, actor="import", reason="Another publication")
    version = store.save_draft(folder, author, parent_revision=baseline, expected_version=None, artifacts=changed)
    candidate = store.commit(folder, author, expected_version=version, reason="Ambiguous source")
    store.submit_for_review(folder, candidate, author=author)
    assert admin.post(members, {"editor_id": f"{folder}/problem.dsl.py"}, format="json").status_code == 204
    assert peer.get(f"/api/editor/studio/problems/{folder}/revisions/{candidate}/comparison/").status_code == 404
    assert [item["editor_id"] for item in peer.get("/api/editor/studio/review-queue/").data["items"]] == [EDITOR_ID]

    assert admin.patch(group, {"active": False}, format="json").status_code == 200
    assert admin.post(scope, editor, format="json").status_code == 400
    assert peer.get(BASE_URL + "draft/").status_code == 404
    assert peer.get(url + "comparison/").status_code == 404
    assert peer.get("/api/editor/studio/review-queue/").status_code == 403
    assert admin.get(groups, {"active": "false"}).data["items"][0]["id"] == group_id
    assert admin.patch(group, {"active": True}, format="json").status_code == 200
    assert peer.get(url + "comparison/").status_code == 200
    assert admin.delete(members + f"{publications[0]['id']}/").status_code == 204
    assert peer.get(BASE_URL + "draft/").status_code == 404
    assert peer.get(url + "comparison/").status_code == 404
    assert owner.get(BASE_URL + "draft/").status_code == 200
    assert Problem.objects.filter(pk=live.pk).exists()
    assert store.get_approved(EDITOR_ID)[0] == approved


@pytest.mark.django_db
def test_release_history_is_admin_only_and_lists_verified_milestones(studio):
    _, _, _, _, owner, peer, admin = studio
    now = timezone.now()
    StudioReleaseRecord.objects.create(
        build_id="former-release", manifest_version="a" * 64,
        problem_count=3, review_problem_count=2, prepared_at=now - timedelta(minutes=5),
        student_applied_at=now - timedelta(minutes=4),
    )
    StudioReleaseRecord.objects.create(
        build_id="current-candidate", manifest_version="b" * 64, restores_build_id="former-release",
        problem_count=3, review_problem_count=2, prepared_at=now,
    )
    url = "/api/editor/studio/admin/releases/"
    assert APIClient().get(url).status_code == 401
    assert owner.get(url).status_code == peer.get(url).status_code == 403
    assert admin.post(url, {}, format="json").status_code == 405
    page = admin.get(url, {"limit": 1}).json()
    assert page["next_offset"] == 1
    candidate = page["items"][0]
    assert candidate["build_id"] == "current-candidate"
    assert candidate["restores_build_id"] == "former-release"
    assert candidate["student_applied_at"] is None
    assert candidate["review_registered_at"] is None
    previous = admin.get(url, {"offset": 1}).json()["items"][0]
    assert previous["build_id"] == "former-release"
    assert previous["student_applied_at"] is not None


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
    manifest = validate_release(output)
    assert manifest["app_contracts"] == {"student": "django-v1", "review": "static-review-v1"}
    assert manifest["created_at"].endswith("+00:00")
    assert manifest["items"][0]["subject"] == "math"
    assert manifest["public_assets"] == {files[0].name: {"bytes": len(png), "content_type": "image/png"}}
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


@pytest.mark.django_db
def test_studio_admin_settings_crud_validation_and_runtime_wiring(studio):
    _, artifacts, approved, _, owner, _, admin = studio
    url = "/api/editor/studio/admin/settings/"

    assert owner.get(url).status_code == 403
    assert owner.patch(url, {"max_revisions_per_problem": 15}, format="json").status_code == 403

    initial = admin.get(url)
    assert initial.status_code == 200
    assert initial.data["max_revisions_per_problem"] == 10
    assert initial.data["snapshot_interval"] == 5
    assert initial.data["rejected_retention_days"] == 90
    assert initial.data["autosave_interval_seconds"] == 30
    assert initial.data["edit_lease_seconds"] == 90
    assert initial.data["allow_self_approval"] is True
    assert initial.data["db_warning_threshold_mb"] == 500

    assert admin.patch(url, {"autosave_interval_seconds": 5}, format="json").status_code == 400
    assert admin.patch(url, {"snapshot_interval": 0}, format="json").status_code == 400

    updated = admin.patch(url, {
        "max_revisions_per_problem": 7,
        "snapshot_interval": 1,
        "rejected_retention_days": 60,
        "autosave_interval_seconds": 45,
        "edit_lease_seconds": 180,
        "allow_self_approval": False,
        "db_warning_threshold_mb": 1,
    }, format="json")
    assert updated.status_code == 200
    assert updated.data["updated_by"] == "studio-admin"
    assert updated.data["max_revisions_per_problem"] == 7
    assert updated.data["allow_self_approval"] is False

    caps = owner.get("/api/editor/studio/capabilities/")
    assert caps.status_code == 200
    assert caps.data["autosave_interval_seconds"] == 45
    assert caps.data["edit_lease_seconds"] == 180
    assert caps.data["allow_self_approval"] is False

    stats = admin.get("/api/editor/studio/admin/stats/")
    assert stats.status_code == 200
    assert stats.data["db_warning_threshold_mb"] == 1
    assert isinstance(stats.data["storage_warning"], bool)

    retention = admin.get(BASE_URL + "retention-preview/")
    assert retention.status_code == 200
    assert retention.data["keep_recent"] == 7

    before = timezone.now()
    lease_session = str(uuid4())
    lease_resp = owner.put(BASE_URL + "edit-lease/", {"session": lease_session}, format="json")
    assert lease_resp.status_code == 200
    lease = StudioEditLease.objects.get()
    remaining = (lease.expires_at - before).total_seconds()
    assert 150 <= remaining <= 200
    assert owner.delete(BASE_URL + "edit-lease/", {"session": lease_session}, format="json").status_code == 204

    # snapshot_interval=1 forces checkpoint snapshot (depth == 0) on commit
    slot = artifacts["layout"]["slots"][0]
    draft = admin.patch(
        BASE_URL + "draft/",
        {"parent_revision": approved, "expected_version": None,
         "patches": [{"op": "update", "target": slot["id"], "value": {"x": slot["content"]["x"] + 3}}]},
        format="json",
    )
    assert draft.status_code == 200
    commit = admin.post(
        BASE_URL + "revisions/",
        {"expected_version": draft.data["version"], "reason": "Checkpoint policy test"},
        format="json",
    )
    assert commit.status_code == 201
    revision = commit.data["revision"]
    assert admin.post(f"{BASE_URL}revisions/{revision}/submit/", format="json").status_code == 200

    # allow_self_approval=False blocks the same admin from approving their own revision
    blocked = admin.post(
        f"{BASE_URL}revisions/{revision}/decision/",
        {"decision": "approve", "expected_approved": approved, "reason": "Self approve"},
        format="json",
    )
    assert blocked.status_code == 403

    # Another admin can still approve
    second_admin_user = User.objects.create_user("studio-admin-2", is_staff=True)
    second_admin = APIClient()
    second_admin.force_authenticate(second_admin_user)
    approved_resp = second_admin.post(
        f"{BASE_URL}revisions/{revision}/decision/",
        {"decision": "approve", "expected_approved": approved, "reason": "Peer admin approve"},
        format="json",
    )
    assert approved_resp.status_code == 200
    assert approved_resp.data["status"] == "approved"


@pytest.mark.django_db
def test_studio_admin_editors_and_audit_logs_require_admin_and_track_activity(studio):
    _, artifacts, approved, _, owner, peer, admin = studio
    editors_url = "/api/editor/studio/admin/editors/"
    audit_url = "/api/editor/studio/admin/audit-logs/"

    assert owner.get(editors_url).status_code == 403
    assert owner.get(audit_url).status_code == 403

    peer_id = User.objects.get(username="studio-peer").pk
    assert admin.post(
        BASE_URL + "assignments/", {"user_id": peer_id, "role": "editor"}, format="json",
    ).status_code == 200

    # Peer creates a draft, owner commits + submits + admin approves
    peer_version = _save(peer, approved, artifacts)
    assert peer_version
    owner_version = _save(owner, approved, artifacts)
    url, revision = _commit(owner, owner_version)
    assert owner.post(url + "submit/", format="json").status_code == 200
    assert admin.post(
        url + "decision/",
        {"decision": "approve", "expected_approved": approved, "reason": "Audit verified"},
        format="json",
    ).status_code == 200

    editors_resp = admin.get(editors_url)
    assert editors_resp.status_code == 200
    by_user = {item["username"]: item for item in editors_resp.data["items"]}
    assert by_user["studio-owner"]["commits"] == 1
    assert by_user["studio-owner"]["approved"] == 1
    assert by_user["studio-peer"]["assigned_problems"] == 1
    assert by_user["studio-peer"]["drafts"] == 1

    logs_resp = admin.get(audit_url)
    assert logs_resp.status_code == 200
    actions = [entry["action"] for entry in logs_resp.data["items"]]
    assert "assignment.grant" in actions
    assert "revision.commit" in actions
    assert "revision.submit" in actions
    assert "revision.approved" in actions

    filtered = admin.get(audit_url + "?action=revision.approved")
    assert filtered.status_code == 200
    assert len(filtered.data["items"]) == 1
    assert filtered.data["items"][0]["actor"] == "studio-admin"
    assert filtered.data["items"][0]["revision"] == revision
