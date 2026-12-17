import json
import sqlite3
from io import BytesIO, StringIO
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
from pathlib import Path
from threading import Barrier
from unittest.mock import MagicMock

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client
from rest_framework.test import APIClient

from modu_math_web.learning.models import Problem, ProblemPublication, StudioReleaseRecord
from modu_math_web.problem_bank.repository import Conflict, Repository, digest, encode
from modu_math_web.problem_bank.revision_delta import apply_delta, make_delta
from modu_math_web.problem_bank.studio_release import validate_release
from modu_math_web.problem_bank.studio_revisions import RevisionIntegrityError, StudioRevisionStore

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures/problems/ko"
EDITOR_ID = "ko/P3_1_01_00040_15621.dsl.py"


@pytest.fixture
def problem():
    prefix = FIXTURE / Path(EDITOR_ID).name.removesuffix(".dsl.py")
    parts = {"semantic": "semantic", "solvable": "solvable.v1.2", "layout": "layout", "renderer": "renderer"}
    return {
        **{
            key: json.loads(prefix.with_name(f"{prefix.name}.{suffix}.json").read_bytes())
            for key, suffix in parts.items()
        },
        "svg": prefix.with_suffix(".svg").read_bytes().decode("utf-8"),
        "dsl": prefix.with_suffix(".dsl.py").read_bytes().decode("utf-8"),
    }


def edit(problem, value):
    changed = deepcopy(problem)
    element = changed["renderer"]["elements"][0]
    element["attributes"]["font-size"] = value
    return changed


def commit(store, base, artifacts, author="teacher"):
    version = store.save_draft(
        EDITOR_ID, author, parent_revision=base, expected_version=None, artifacts=artifacts,
    )
    return store.commit(EDITOR_ID, author, expected_version=version, reason="Adjust text size")


def test_component_delta_uses_id_and_keeps_order_and_numeric_type():
    before = {"items": [{"id": "a", "x": 1}, {"id": "b", "x": 3}], "keep": None}
    after = {"items": [{"id": "b", "x": 4}, {"id": "c", "x": 1.0}, {"id": "a", "x": 1.0}]}
    patch = make_delta(before, after)
    component_delta = patch["fields"]["items"]["components"]
    assert component_delta["order"] == ["b", "c", "a"]
    assert component_delta["fields"]["a"]["fields"]["x"] == {"value": 1.0}
    assert encode(apply_delta(before, patch)) == encode(after)
    assert list(before) == ["items", "keep"]
    assert make_delta(before, before) is None
    duplicates = [{"id": "a"}, {"id": "a", "x": 1}]
    assert make_delta(duplicates, duplicates[::-1]) == {"value": duplicates[::-1]}


def test_actual_problem_round_trip_and_fifth_revision_checkpoint(tmp_path, problem):
    db = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(db, initialize=True)
    initial = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Import approved fixture")
    parent = initial
    versions = {}
    for value in range(20, 26):
        candidate = edit(problem, value)
        parent = commit(store, parent, candidate)
        versions[parent] = encode(candidate)
    reopened = StudioRevisionStore(db)
    with closing(sqlite3.connect(db)) as connection:
        rows = connection.execute("SELECT id, depth, r.digest, payload FROM studio_revisions r ORDER BY id").fetchall()
        assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
    assert [depth for _, depth, *_ in rows] == [0, 1, 2, 3, 4, 0, 1]
    snapshot_bytes = sum(len(raw.encode()) for raw in versions.values()) + len(encode(problem).encode())
    assert sum(len(raw.encode()) for _, _, _, raw in rows) < snapshot_bytes
    for revision, expected in versions.items():
        actual = reopened.get_revision(EDITOR_ID, revision)
        assert encode(actual) == expected
        assert actual["dsl"] == problem["dsl"]
        assert actual["svg"] == problem["svg"]
        assert actual["layout"] == problem["layout"]
        assert actual["semantic"] == problem["semantic"]
    assert [digest(encode(reopened.get_revision(EDITOR_ID, row[0])).encode()) for row in rows] == [
        row[2] for row in rows
    ]


def test_independent_drafts_stale_tab_and_approvals(tmp_path, problem):
    db = tmp_path / "studio.sqlite3"
    first = StudioRevisionStore(db, initialize=True)
    second = StudioRevisionStore(db)
    base = first.seed_approved(EDITOR_ID, problem, actor="admin", reason="Baseline")
    v1 = first.save_draft(EDITOR_ID, "first", parent_revision=base, expected_version=None, artifacts=edit(problem, 30))
    other = second.save_draft(EDITOR_ID, "second", parent_revision=base, expected_version=None, artifacts=edit(problem, 35))
    v2 = first.save_draft(EDITOR_ID, "first", parent_revision=base, expected_version=v1, artifacts=edit(problem, 40))
    with pytest.raises(Conflict, match="another session"):
        first.commit(EDITOR_ID, "first", expected_version=v1, reason="Stale tab")
    revised = first.commit(EDITOR_ID, "first", expected_version=v2, reason="New text size")
    with pytest.raises(Conflict, match="not been submitted"):
        first.approve(EDITOR_ID, revised, reviewer="admin", expected_approved=base, reason="Check")
    first.submit_for_review(EDITOR_ID, revised, author="first")
    still_draft = first.save_draft(
        EDITOR_ID, "first", parent_revision=revised, expected_version=None, artifacts=edit(problem, 50),
    )
    assert first.get_draft(EDITOR_ID, "first")["version"] == still_draft
    assert second.get_draft(EDITOR_ID, "second")["artifacts"] == edit(problem, 35)
    assert second.get_approved(EDITOR_ID) == (base, problem)
    with pytest.raises(Conflict, match="own commit"):
        first.approve(EDITOR_ID, revised, reviewer="first", expected_approved=base, reason="Check")
    first.approve(EDITOR_ID, revised, reviewer="admin", expected_approved=base, reason="Verify")
    assert second.get_approved(EDITOR_ID) == (revised, edit(problem, 40))
    with pytest.raises(Conflict, match="approved revision changed"):
        second.commit(EDITOR_ID, "second", expected_version=other, reason="Stale base")
    restored = commit(first, revised, first.get_revision(EDITOR_ID, base), author="reverter")
    assert restored > revised
    assert first.get_revision(EDITOR_ID, restored) == problem
    assert first.get_approved(EDITOR_ID)[0] == revised


def test_dry_run_protects_references_and_corruption_blocks_approval(tmp_path, problem):
    db = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(db, initialize=True)
    root = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Baseline")
    pending = commit(store, root, edit(problem, 20), author="pending")
    store.submit_for_review(EDITOR_ID, pending, author="pending")
    parent = commit(store, root, edit(problem, 22), author="working")
    store.save_draft(EDITOR_ID, "working", parent_revision=parent, expected_version=None, artifacts=edit(problem, 23))
    orphan = commit(store, root, edit(problem, 25), author="orphan")
    last = commit(store, root, edit(problem, 30))
    assert store.preview_prune(EDITOR_ID, keep_recent=1) == [orphan]
    assert store.get_revision(EDITOR_ID, orphan) == edit(problem, 25)
    store.submit_for_review(EDITOR_ID, last, author="teacher")
    with closing(sqlite3.connect(db)) as connection, connection:
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            connection.execute("UPDATE studio_approvals SET snapshot='{}'")
        with pytest.raises(sqlite3.IntegrityError, match="immutable"):
            connection.execute("UPDATE studio_revisions SET payload='{}' WHERE id=?", (last,))
        with pytest.raises(sqlite3.IntegrityError, match="retained"):
            connection.execute("DELETE FROM studio_approvals")
        connection.execute("DROP TRIGGER studio_revision_immutable")
        connection.execute("UPDATE studio_revisions SET payload='{}' WHERE id=?", (last,))
    with pytest.raises(RevisionIntegrityError, match="SHA-256"):
        store.approve(EDITOR_ID, last, reviewer="admin", expected_approved=root, reason="Check")
    assert store.get_approved(EDITOR_ID)[0] == root


def test_concurrent_saves_for_one_draft_accept_only_one_expected_version(tmp_path, problem):
    db = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(db, initialize=True)
    base = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Baseline")
    version = store.save_draft(
        EDITOR_ID, "teacher", parent_revision=base, expected_version=None, artifacts=edit(problem, 20),
    )
    ready = Barrier(2)

    def save(size):
        session = StudioRevisionStore(db)
        ready.wait(timeout=5)
        try:
            session.save_draft(
                EDITOR_ID, "teacher", parent_revision=base, expected_version=version, artifacts=edit(problem, size),
            )
        except Conflict:
            return None
        return size

    with ThreadPoolExecutor(max_workers=2) as executor:
        winners = [result for result in executor.map(save, (25, 35)) if result is not None]
    assert len(winners) == 1
    assert store.get_draft(EDITOR_ID, "teacher")["artifacts"] == edit(problem, winners[0])


def test_studio_refuses_existing_problem_bank_file(tmp_path):
    path = tmp_path / "original.sqlite3"
    Repository(path, initialize=True)
    original = path.read_bytes()
    with pytest.raises(ValueError, match="separate Studio"):
        StudioRevisionStore(path, initialize=True)
    assert path.read_bytes() == original


def test_sqlite_backup_reopens_verified_revisions_without_overwriting_existing_file(tmp_path, problem):
    source = tmp_path / "studio.sqlite3"
    backup = tmp_path / "backup.sqlite3"
    store = StudioRevisionStore(source, initialize=True)
    root = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Baseline")
    committed = commit(store, root, edit(problem, 20))
    call_command("backup_studio_store", studio_db=source, output=backup)
    copy = StudioRevisionStore(backup)
    assert copy.get_approved(EDITOR_ID) == (root, problem)
    assert copy.get_revision(EDITOR_ID, committed) == edit(problem, 20)
    before = backup.read_bytes()
    with pytest.raises(CommandError, match="already exists"):
        call_command("backup_studio_store", studio_db=source, output=backup)
    assert backup.read_bytes() == before


@pytest.mark.django_db
def test_release_build_projects_only_approved_revisions_and_can_replay_old_release(tmp_path, problem):
    studio_db = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(studio_db, initialize=True)
    initial = store.seed_approved(EDITOR_ID, problem, actor="owner", reason="Approved baseline")
    changed = edit(problem, 42)
    changed["semantic"]["answer"] = {"value": "999"}
    submitted = commit(store, initial, changed)
    store.submit_for_review(EDITOR_ID, submitted, author="teacher")
    live = Problem.objects.create(problem_id="stable-student-id", language="ko", grade=3, answer={"value": "1"})
    ProblemPublication.objects.create(problem=live, source_path=EDITOR_ID, status="published", visibility="public")
    other = Problem.objects.create(problem_id="other-public-problem", language="ko")
    ProblemPublication.objects.create(problem=other, source_path="ko/other.dsl.py", status="published", visibility="public")

    def build(name, **options):
        destination = tmp_path / name
        call_command(
            "build_studio_release", studio_db=studio_db, output=destination, build_id=name, **options,
        )
        manifest = validate_release(destination)
        detail = json.loads((destination / "static-data" / "problems" / f"{live.pk}.json").read_bytes())
        assert manifest["items"][0]["problem_key"] == live.problem_id
        assert {item["static_id"] for item in manifest["items"]} == {live.pk}
        assert detail["id"] == live.pk
        return destination, manifest["items"][0], detail

    before, item, detail = build("baseline")
    assert item["revision"] == initial
    assert detail["_answer"] == problem["semantic"]["answer"]
    live.refresh_from_db()
    assert live.answer == {"value": "1"}

    store.approve(EDITOR_ID, submitted, reviewer="admin", expected_approved=initial, reason="Verify")
    _, item, detail = build("approved-update", apply_to_local_db=True)
    assert item["revision"] == submitted
    assert detail["_answer"] == changed["semantic"]["answer"]
    live.refresh_from_db()
    assert live.answer == changed["semantic"]["answer"]
    assert live.publication.visibility == "public"
    assert list(Problem.objects.order_by("pk").values_list("pk", flat=True)) == [live.pk, other.pk]

    _, item, detail = build("rollback", from_release=before, apply_to_local_db=True)
    assert item["revision"] == initial
    assert detail["_answer"] == problem["semantic"]["answer"]
    live.refresh_from_db()
    assert live.answer == problem["semantic"]["answer"]

    detail_path = before / "static-data" / "problems" / f"{live.pk}.json"
    detail_path.write_text("{}", encoding="utf-8")
    with pytest.raises(CommandError, match="file hash"):
        build("tampered", from_release=before, apply_to_local_db=True)
    assert not (tmp_path / "tampered").exists()


@pytest.mark.django_db
def test_release_rejects_unapproved_revisions_and_rolls_back_if_mapping_is_not_public(tmp_path, problem):
    studio_db = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(studio_db, initialize=True)
    first = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Baseline")
    changed = edit(problem, 35)
    pending = commit(store, first, changed)
    with pytest.raises(RevisionIntegrityError, match="approved revision"):
        store.release_approvals(pinned=[{
            "editor_id": EDITOR_ID, "revision": pending, "sha256": digest(encode(changed).encode()),
        }])

    store.seed_approved("ko/private.dsl.py", problem, actor="admin", reason="Private baseline")
    public = Problem.objects.create(problem_id="public", language="ko", answer={"value": "untouched"})
    private = Problem.objects.create(problem_id="private", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    ProblemPublication.objects.create(problem=private, source_path="ko/private.dsl.py", status="published", visibility="private")
    output = tmp_path / "reject"
    with pytest.raises(CommandError, match="not student-visible"):
        call_command(
            "build_studio_release", studio_db=studio_db, output=output, build_id="reject", apply_to_local_db=True,
        )
    public.refresh_from_db()
    assert public.answer == {"value": "untouched"}
    assert not output.exists()


@pytest.mark.django_db
def test_approved_only_projection_keeps_class_content_out_of_public_review_build(tmp_path, problem, settings):
    from modu_math_web.learning.services.authoring_access import sync_authored_artifacts

    settings.STUDIO_APPROVED_RELEASE_ONLY = True
    source = tmp_path / "studio.sqlite"
    store = StudioRevisionStore(source, initialize=True)
    public_revision = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Public baseline")
    class_editor_id = "ko/class-problem.dsl.py"
    class_revision = store.seed_approved(class_editor_id, problem, actor="admin", reason="Class baseline")
    store.seed_approved("ko/private-problem.dsl.py", problem, actor="admin", reason="Private baseline")
    public = Problem.objects.create(problem_id="public-studio", language="ko")
    class_only = Problem.objects.create(problem_id="class-studio", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    ProblemPublication.objects.create(problem=class_only, source_path=class_editor_id, status="published", visibility="class")
    private = Problem.objects.create(problem_id="private-studio", language="ko")
    ProblemPublication.objects.create(
        problem=private, source_path="ko/private-problem.dsl.py", status="published", visibility="private",
    )
    student = Client()
    assert student.get(f"/api/v1/problems/{public.pk}/").status_code == 404
    with pytest.raises(CommandError, match="complete approved student baseline"):
        call_command("studio_release_readiness", check=True, stdout=StringIO())
    with pytest.raises(CommandError, match="Legacy synchronization"):
        call_command("sync_problems")
    assert sync_authored_artifacts(None, {"semantic": {"answer": "draft"}}) is None

    destination = tmp_path / "approved"
    with pytest.raises(CommandError, match="1 missing student records"):
        call_command(
            "build_studio_release", studio_db=source, output=destination, build_id="approved-guard",
            editor_id=[EDITOR_ID], apply_to_local_db=True, require_complete=True, stdout=StringIO(),
        )
    assert not destination.exists()
    assert student.get(f"/api/v1/problems/{public.pk}/").status_code == 404
    call_command(
        "build_studio_release", studio_db=source, output=destination, build_id="approved-guard",
        apply_to_local_db=True, require_complete=True, stdout=StringIO(),
    )
    manifest = validate_release(destination)
    assert [(item["revision"], item["review_visible"]) for item in manifest["items"]] == [
        (public_revision, True), (class_revision, False),
    ]
    assert not (destination / "static-data" / "problems" / f"{class_only.pk}.json").exists()
    assert student.get(f"/api/v1/problems/{public.pk}/").status_code == 200
    assert student.get(f"/api/v1/problems/{class_only.pk}/").status_code == 404
    public.refresh_from_db()
    assert public.studio_approved_revision == public_revision
    assert public.answer == problem["semantic"]["answer"]
    stats = StringIO()
    call_command("studio_release_readiness", release=destination, check=True, stdout=stats)
    report = json.loads(stats.getvalue())
    assert report["pending"] == 0
    assert report["release_match"] is True

    Problem.objects.filter(pk=public.pk).update(studio_approved_sha256="c" * 64)
    stats = StringIO()
    with pytest.raises(CommandError, match="complete approved student baseline"):
        call_command("studio_release_readiness", release=destination, check=True, stdout=stats)
    report = json.loads(stats.getvalue())
    assert report["pending"] == 0
    assert report["release_mismatched"] == 1


@pytest.mark.django_db
def test_legacy_paths_preserve_studio_projection_even_without_mode_flag(tmp_path, problem, settings, monkeypatch):
    from modu_math_web.learning.services import authoring_access
    from modu_math_web.problem_bank.pg_repository import PostgresRepository

    settings.STUDIO_APPROVED_RELEASE_ONLY = False
    path = "ko/approved.dsl.py"
    reference = Problem.objects.create(
        problem_id="approved", language="ko", answer={"value": "kept"},
        studio_approved_revision=11, studio_approved_sha256="a" * 64,
    )
    publication = ProblemPublication.objects.create(
        problem=reference, source_path=path, status="published", visibility="public", bank_source_present=True,
    )
    monkeypatch.setattr(authoring_access, "source_publication", lambda paths: publication)
    candidate = {**problem, "semantic": {"answer": {"value": "would overwrite"}}}
    assert authoring_access.sync_authored_artifacts(None, candidate) is None

    bank_entry = {
        "editor_id": path, "problem_id": "approved", "language": "ko", "source_path": path,
        "title": "Legacy", "problem_type": "authored", "created_at": "2026-12-11T00:00:00Z",
        "revision": 12, "digest": "b" * 64,
    }
    monkeypatch.setenv("PROBLEM_BANK_DATABASE_URL", "postgresql://test-fixture")
    monkeypatch.setattr(PostgresRepository, "sync_catalog", lambda self: [bank_entry])
    def unexpected_download(self, entries):
        pytest.fail("Legacy sync requested the approved problem's artifacts")
    monkeypatch.setattr(PostgresRepository, "sync_artifacts", unexpected_download)
    call_command("sync_problems", root=tmp_path, supabase_only=True, stdout=StringIO())
    monkeypatch.setattr(PostgresRepository, "sync_catalog", lambda self: [])
    call_command("sync_problems", root=tmp_path, supabase_only=True, stdout=StringIO())
    reference.refresh_from_db()
    publication.refresh_from_db()
    assert reference.answer == {"value": "kept"}
    assert publication.bank_source_present is True


@pytest.mark.django_db
def test_private_student_package_checks_baseline_and_is_safe_to_retry(tmp_path, problem, settings):
    settings.STUDIO_APPROVED_RELEASE_ONLY = True
    store = StudioRevisionStore(tmp_path / "bundle-source.sqlite", initialize=True)
    class_id = "ko/class-package.dsl.py"
    approved = store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Public baseline")
    store.seed_approved(class_id, problem, actor="admin", reason="Class baseline")
    public = Problem.objects.create(problem_id="package-public", language="ko")
    class_only = Problem.objects.create(problem_id="package-class", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    ProblemPublication.objects.create(problem=class_only, source_path=class_id, status="published", visibility="class")

    def stage(build_id, **options):
        destination = tmp_path / build_id
        call_command(
            "build_studio_release", studio_db=store.path, output=destination, build_id=build_id,
            require_complete=True, package_student_changes=True, stdout=StringIO(), **options,
        )
        return destination, validate_release(destination)

    def apply(release, manifest, *, write=True):
        log = StringIO()
        call_command(
            "apply_studio_release", release, expected_version=manifest["version"], apply_to_local_db=write, stdout=log,
        )
        return log.getvalue()

    first, manifest = stage("package-baseline")
    status = StudioReleaseRecord.objects.get(build_id=manifest["build_id"])
    assert status.problem_count == 2 and status.review_problem_count == 1
    assert status.student_applied_at is None
    assert status.web_prepared_at is None
    assert status.review_registered_at is None
    duplicate = tmp_path / "duplicate-build"
    with pytest.raises(CommandError, match="already belongs to a different release"):
        call_command(
            "build_studio_release", studio_db=store.path, output=duplicate, build_id=manifest["build_id"],
            require_complete=True, apply_to_local_db=True, stdout=StringIO(),
        )
    assert not duplicate.exists()
    assert manifest["student_changes"] == {
        str(public.pk): {"revision": None, "sha256": ""},
        str(class_only.pk): {"revision": None, "sha256": ""},
    }
    assert not (first / f"static-data/problems/{class_only.pk}.json").exists()
    assert not (first / f"student-public/problems/{class_only.pk}.json").exists()
    assert (first / f"student-changes/{class_only.pk}.json").is_file()
    student_content = json.loads((first / f"student-public/problems/{public.pk}.json").read_bytes())
    assert set(student_content).isdisjoint({"answer", "_answer", "_review_build_id", "_review_version"})
    with pytest.raises(CommandError, match="trusted build"):
        apply(first, {"version": "b" * 64})
    assert "2 student changes ready to apply" in apply(first, manifest, write=False)
    status.refresh_from_db()
    assert status.student_applied_at is None
    public.refresh_from_db()
    assert public.studio_approved_revision is None
    assert "2 student changes applied" in apply(first, manifest)
    status.refresh_from_db()
    applied = status.student_applied_at
    assert applied is not None
    assert "0 student changes applied" in apply(first, manifest)
    status.refresh_from_db()
    assert status.student_applied_at == applied
    call_command("studio_release_readiness", release=first, check=True, stdout=StringIO())
    student = APIClient()
    student.force_authenticate(get_user_model().objects.create_user("studio-public-student"))
    problem_url = f"/api/v1/problems/{public.pk}/"
    assert student.get(problem_url, {"presentation": "student"}).data["revision"] == student_content["revision"]
    assert student.get(problem_url + "version/").data["revision"] == student_content["revision"]

    candidate = edit(problem, 49)
    revision = commit(store, approved, candidate)
    store.submit_for_review(EDITOR_ID, revision, author="teacher")
    store.approve(EDITOR_ID, revision, reviewer="admin", expected_approved=approved, reason="Changed one problem")
    second, update = stage("package-update")
    assert list(update["student_changes"]) == [str(public.pk)]
    assert "1 student changes applied" in apply(second, update)
    public.refresh_from_db()
    assert public.studio_approved_revision == revision
    assert student.post("/api/v1/attempts/", {
        "problem": public.pk, "submitted_answer": 42, "content_revision": student_content["revision"],
    }, format="json").status_code == 409
    latest = json.loads((second / f"student-public/problems/{public.pk}.json").read_bytes())
    assert student.post("/api/v1/attempts/", {
        "problem": public.pk, "submitted_answer": 42, "content_revision": latest["revision"],
    }, format="json").status_code == 201
    with pytest.raises(CommandError, match="student baseline has changed"):
        apply(first, manifest)
    rollback, previous = stage("package-rollback", from_release=first)
    assert previous["restores_build_id"] == manifest["build_id"]
    assert StudioReleaseRecord.objects.get(build_id=previous["build_id"]).restores_build_id == manifest["build_id"]
    assert list(previous["student_changes"]) == [str(public.pk)]
    assert "1 student changes applied" in apply(rollback, previous)
    public.refresh_from_db()
    assert public.studio_approved_revision == approved


@pytest.mark.django_db
def test_review_registration_requires_the_manifest_from_the_pinned_build(tmp_path, problem, monkeypatch):
    from modu_math_web.learning.management.commands import register_review_build

    store = StudioRevisionStore(tmp_path / "registration.sqlite", initialize=True)
    store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Public baseline")
    public = Problem.objects.create(problem_id="review-registration", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    release = tmp_path / "registration"
    call_command(
        "build_studio_release", studio_db=store.path, output=release, build_id="registration-check",
        require_complete=True, stdout=StringIO(),
    )
    manifest = validate_release(release)
    served = (release / "static-data/review-manifest.json").read_bytes()
    different = json.loads(served)
    different["items"][0]["title"] = "Changed on the review origin"
    monkeypatch.setenv("REVIEW_APP_URL", "https://review.example.test")
    origin = MagicMock(side_effect=[BytesIO(json.dumps(different).encode()), BytesIO(served), BytesIO(served)])
    monkeypatch.setattr(register_review_build, "urlopen", origin)
    room = MagicMock()
    monkeypatch.setattr(register_review_build, "review_store", room)
    cursor = room.return_value.__enter__.return_value
    cursor.fetchone.side_effect = [{"id": manifest["build_id"]}, None]

    def register():
        call_command(
            "register_review_build", manifest["build_id"], studio_release=release,
            expected_version=manifest["version"], record_studio_status=True, stdout=StringIO(),
        )

    with pytest.raises(CommandError, match="expected Cloudflare review manifest could not be verified"):
        register()
    room.assert_not_called()
    status = StudioReleaseRecord.objects.get(build_id=manifest["build_id"])
    assert status.review_registered_at is None
    register()
    cursor.executemany.assert_called_once()
    status.refresh_from_db()
    registered_at = status.review_registered_at
    assert registered_at is not None
    rows = cursor.executemany.call_args.args[1]
    cursor.fetchall.return_value = [dict(zip(range(len(row)), row)) for row in rows]
    register()
    cursor.executemany.assert_called_once()
    status.refresh_from_db()
    assert status.review_registered_at == registered_at


@pytest.mark.django_db
def test_student_host_status_requires_the_approved_release_marker(tmp_path, problem, monkeypatch):
    from modu_math_web.learning.management.commands import verify_studio_student_host as verifier

    store = StudioRevisionStore(tmp_path / "student-host.sqlite", initialize=True)
    store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Approved fixture")
    public = Problem.objects.create(problem_id="student-host-check", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    source = tmp_path / "source"
    call_command(
        "build_studio_release", studio_db=store.path, output=source, build_id="student-host-test",
        require_complete=True, stdout=StringIO(),
    )
    manifest = validate_release(source)
    marker = (source / "student-public/release.json").read_bytes()
    fail = True
    requests = []

    def mock_origin(request, timeout):
        requests.append(request.full_url)
        response = BytesIO(b"obsolete" if fail else marker)
        response.geturl = lambda: request.full_url
        return response

    monkeypatch.setattr(verifier, "urlopen", mock_origin)

    def verify(host):
        call_command(
            "verify_studio_student_host", source, expected_version=manifest["version"],
            student_app_url=host, record_studio_status=True, stdout=StringIO(),
        )

    status = StudioReleaseRecord.objects.get(build_id=manifest["build_id"])
    with pytest.raises(CommandError, match="served student marker differs"):
        verify("https://students.invalid")
    status.refresh_from_db()
    assert status.student_web_verified_at is None
    fail = False
    verify("https://students.invalid")
    status.refresh_from_db()
    verified_at = status.student_web_verified_at
    assert verified_at and status.student_web_url == "https://students.invalid"
    assert status.student_applied_at is None
    verify("https://students.invalid")
    status.refresh_from_db()
    assert verified_at == status.student_web_verified_at
    with pytest.raises(CommandError, match="already has an observed student-host URL"):
        verify("https://another-host.invalid")
    assert requests[0] == "https://students.invalid/student-public/release.json?build=student-host-test"
    assert all("/student-public/release.json?" in url for url in requests)


@pytest.mark.django_db
def test_web_release_prepares_separate_apps_and_rejects_mixed_output(tmp_path, problem, settings, monkeypatch):
    from shutil import copyfile, copytree
    from modu_math_web.learning.management.commands import prepare_studio_web_release as web_release

    store = StudioRevisionStore(tmp_path / "web-source.sqlite", initialize=True)
    store.seed_approved(EDITOR_ID, problem, actor="admin", reason="Approved fixture")
    public = Problem.objects.create(problem_id="web-public", language="ko")
    ProblemPublication.objects.create(problem=public, source_path=EDITOR_ID, status="published", visibility="public")
    source = tmp_path / "source"
    call_command(
        "build_studio_release", studio_db=store.path, output=source, build_id="web-preparation",
        require_complete=True, package_student_changes=True, stdout=StringIO(),
    )
    manifest = validate_release(source)
    repository = Path(settings.BASE_DIR)
    settings.BASE_DIR = tmp_path / "fake-repo"
    vite = settings.BASE_DIR / "apps/mobile/node_modules/vite/bin/vite.js"
    vite.parent.mkdir(parents=True)
    vite.touch()
    (settings.BASE_DIR / "docker").mkdir()
    for path in ("wrangler.review.jsonc", "docker/review-worker.mjs"):
        copyfile(repository / path, settings.BASE_DIR / path)
    monkeypatch.setattr(web_release.shutil, "which", lambda _: "node")
    monkeypatch.setenv("VITE_REVIEW_SUPABASE_URL", "https://fixture.invalid")
    monkeypatch.setenv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "sb_secret_do_not_bundle")
    output = tmp_path / "web"

    def prepare(destination):
        call_command(
            "prepare_studio_web_release", source, expected_version=manifest["version"],
            output=destination, student_api_base_url="https://students.invalid", record_studio_status=True,
            stdout=StringIO(),
        )

    with pytest.raises(CommandError, match="publishable or anon key"):
        prepare(output)
    assert not output.exists()
    monkeypatch.setenv("VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fixture")
    built = []
    mix_review_into_student = False

    def mock_vite(args, *, cwd, env, check):
        built.append(env)
        target = Path(args[-1])
        copytree(env["MODU_STUDIO_WEB_PUBLIC_DIR"], target)
        (target / "index.html").write_text("fixture", encoding="utf-8")
        if target.name == "student" and mix_review_into_student:
            copytree(source / "static-data", target / "static-data")

    monkeypatch.setattr(web_release.subprocess, "run", mock_vite)
    mix_review_into_student = True
    failed = tmp_path / "mixed-output"
    with pytest.raises(CommandError, match="different audience"):
        prepare(failed)
    assert not failed.exists()
    status = StudioReleaseRecord.objects.get(build_id=manifest["build_id"])
    assert status.web_prepared_at is None
    mix_review_into_student = False
    built.clear()
    prepare(output)
    status.refresh_from_db()
    assert status.web_prepared_at is not None
    assert status.student_applied_at is None
    student = json.loads((output / f"student/student-public/problems/{public.pk}.json").read_bytes())
    review = json.loads((output / f"review/static-data/problems/{public.pk}.json").read_bytes())
    assert "_answer" not in student and "_answer" in review
    assert not (output / "student/static-data").exists()
    assert not (output / "review/student-public").exists()
    assert not list(output.rglob("student-changes"))
    assert json.loads((output / "release.json").read_bytes())["version"] == manifest["version"]
    assert built[0]["VITE_STUDIO_PUBLIC_SNAPSHOT"] == "true"
    assert built[0]["VITE_API_BASE_URL"] == "https://students.invalid"
    assert built[0]["VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY"] == ""
    assert built[1]["VITE_TEST_REVIEW_MODE"] == "true"
    assert built[1]["VITE_REVIEW_PROTECTED_DETAILS"] == "true"
    assert built[1]["VITE_REVIEW_SUPABASE_PUBLISHABLE_KEY"] == "sb_publishable_fixture"
    worker_config = json.loads((output / "wrangler.review.jsonc").read_bytes())
    assert worker_config["assets"]["run_worker_first"] is True
    assert worker_config["assets"]["directory"] == "./review"
    assert (output / "review-worker.mjs").is_file()
    assert not (output / "review/review-worker.mjs").exists()

    with pytest.raises(CommandError, match="new output directory"):
        prepare(output)


@pytest.mark.django_db
def test_repeated_release_fetches_and_renders_only_changed_problems(tmp_path, problem, monkeypatch):
    store = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    source_ids = (EDITOR_ID, "ko/second.dsl.py")
    initial = store.seed_approved_batch(
        [(editor_id, problem) for editor_id in source_ids], actor="admin", reason="Baseline",
    )
    for index, editor_id in enumerate(source_ids):
        student = Problem.objects.create(problem_id=f"student-{index}", language="ko")
        ProblemPublication.objects.create(problem=student, source_path=editor_id, visibility="public", status="published")

    cache_dir = tmp_path / "export-cache"
    fetches = []
    read = StudioRevisionStore.release_approvals
    def record_read(self, **kwargs):
        fetches.append([item["editor_id"] for item in kwargs["pinned"]])
        return read(self, **kwargs)
    monkeypatch.setattr(StudioRevisionStore, "release_approvals", record_read)

    def build(build_id):
        output = tmp_path / build_id
        log = StringIO()
        call_command(
            "build_studio_release", studio_db=store.path, output=output, build_id=build_id, cache_dir=cache_dir,
            apply_to_local_db=True, stdout=log,
        )
        assert len(validate_release(output)["items"]) == 2
        return log.getvalue()

    assert "2 rendered" in build("initial")
    assert fetches == [list(source_ids)]
    fetches.clear()
    timestamps = dict(Problem.objects.values_list("problem_id", "updated_at"))
    assert "0 rendered" in build("same")
    assert not fetches
    assert dict(Problem.objects.values_list("problem_id", "updated_at")) == timestamps

    revised = commit(store, initial[EDITOR_ID], edit(problem, 40))
    store.submit_for_review(EDITOR_ID, revised, author="teacher")
    store.approve(EDITOR_ID, revised, reviewer="admin", expected_approved=initial[EDITOR_ID], reason="Verified")
    assert "1 rendered" in build("changed")
    assert fetches == [[EDITOR_ID]]
    assert Problem.objects.get(problem_id="student-1").updated_at == timestamps["student-1"]
    fetches.clear()

    pk = Problem.objects.get(problem_id="student-1").pk
    cached = cache_dir / f"{pk}.json"
    altered = json.loads(cached.read_bytes())
    altered["_answer"] = {"value": "tampered"}
    cached.write_text(encode(altered), encoding="utf-8")
    assert "1 rendered" in build("cache-restored")
    assert not fetches
    detail = tmp_path / "cache-restored" / "static-data" / "problems" / f"{pk}.json"
    assert json.loads(detail.read_bytes())["_answer"] == problem["semantic"]["answer"]


@pytest.mark.django_db
def test_publish_applied_release_to_private_gateway(tmp_path, problem, monkeypatch, client):
    from modu_math_web.problem_bank import object_storage

    monkeypatch.setenv("STORAGE_BACKEND", "hybrid")
    monkeypatch.setenv("B2_STATE_DIR", str(tmp_path / "mirror"))
    stores = {role: object_storage.MockStorageAdapter() for role in ("CONTENT", "PUBLISHED")}
    monkeypatch.setattr(object_storage, "remote", lambda role, window: stores[role])
    studio = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    studio.seed_approved(EDITOR_ID, problem, actor="admin", reason="Test approval")
    live = Problem.objects.create(problem_id="stable", grade=3)
    ProblemPublication.objects.create(problem=live, source_path=EDITOR_ID, visibility="public", status="published")
    output = tmp_path / "release"
    call_command("build_studio_release", studio_db=studio.path, output=output, build_id="gateway-test",
                 require_complete=True, apply_to_local_db=True)
    version = validate_release(output)["version"]
    with pytest.raises(CommandError):
        call_command("publish_content", str(output), expected_version="0" * 64)
    assert not stores["PUBLISHED"].data
    call_command("publish_content", str(output), expected_version=version)
    assert stores["PUBLISHED"].exists(f"manifests/{version}/root.json")
    info = client.get(f"/api/v1/content/manifest/?id={live.pk}").json()["problems"][0]
    response = client.get(f"/api/v1/content/problems/{live.pk}/?hash={info['hash']}")
    live.refresh_from_db()
    assert response.json()["revision"] == live.content_revision
    assert not {"_answer", "answer", "dsl", "owner_name", "solvable_data"} & response.json().keys()
    assert digest(response.content) == info["hash"]
    assert not set(stores["PUBLISHED"].data).intersection(stores["CONTENT"].data)
