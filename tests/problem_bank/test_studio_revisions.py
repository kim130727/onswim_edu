import json
import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from copy import deepcopy
from pathlib import Path
from threading import Barrier

import pytest

from modu_math_web.problem_bank.repository import Conflict, Repository, digest, encode
from modu_math_web.problem_bank.revision_delta import apply_delta, make_delta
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
