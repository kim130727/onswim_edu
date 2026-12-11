import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
from pathlib import Path
from threading import Barrier

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from modu_math_web.learning.models import Problem, ProblemPublication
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
    with pytest.raises(CommandError, match="not student-public"):
        call_command(
            "build_studio_release", studio_db=studio_db, output=output, build_id="reject", apply_to_local_db=True,
        )
    public.refresh_from_db()
    assert public.answer == {"value": "untouched"}
    assert not output.exists()
