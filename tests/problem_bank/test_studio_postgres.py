import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import pytest

from modu_math_web.problem_bank.repository import Conflict
from modu_math_web.problem_bank.studio_postgres import PostgresStudioRevisionStore
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from modu_math_web.problem_bank.studio_transfer import transfer_studio_store


@pytest.fixture
def postgres():
    url = os.environ.get("MODU_STUDIO_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("Set MODU_STUDIO_TEST_POSTGRES_URL to an isolated loopback PostgreSQL database")
    return PostgresStudioRevisionStore(url, initialize=True)


def _change(value):
    return {"semantic": {"answer": {"value": value}}, "renderer": {"elements": []}}


def test_loopback_database_is_required():
    for url in (
        "postgresql://account@example.com/db",
        "postgresql://account@localhost/db?hostaddr=192.0.2.1",
        "host=localhost service=remote dbname=studio",
    ):
        with pytest.raises(ValueError, match="loopback database"):
            PostgresStudioRevisionStore(url)


def test_postgres_serializes_concurrent_draft_saves_and_approval(postgres):
    editor_id = f"ko/studio-{uuid4().hex}.dsl.py"
    base = postgres.seed_approved(editor_id, _change("0"), actor="import", reason="Baseline")
    version = postgres.save_draft(editor_id, "teacher", parent_revision=base, expected_version=None, artifacts=_change("1"))
    ready = Barrier(2)

    def race(action, *values):
        def run(value):
            ready.wait(timeout=8)
            try:
                return action(value)
            except Conflict:
                return None
        with ThreadPoolExecutor(max_workers=2) as pool:
            return [result for result in pool.map(run, values) if result is not None]

    def save(value):
        return postgres.save_draft(
            editor_id, "teacher", parent_revision=base, expected_version=version, artifacts=_change(value),
        )

    versions = race(save, "2", "3")
    assert len(versions) == 1
    winning = postgres.get_draft(editor_id, "teacher")["artifacts"]
    first = postgres.commit(editor_id, "teacher", expected_version=versions[0], reason="Change answer")
    peer = postgres.save_draft(editor_id, "peer", parent_revision=base, expected_version=None, artifacts=_change("4"))
    second = postgres.commit(editor_id, "peer", expected_version=peer, reason="Different answer")
    postgres.submit_for_review(editor_id, first, author="teacher")
    postgres.submit_for_review(editor_id, second, author="peer")
    assert {item["revision"] for item in postgres.review_queue(editor_ids=[editor_id])} == {first, second}
    assert postgres.review_queue(editor_ids=[]) == []

    def approve(revision):
        postgres.approve(editor_id, revision, reviewer="admin", expected_approved=base, reason="Verify")
        return revision

    approved = race(approve, first, second)
    assert len(approved) == 1
    revision, actual = postgres.get_approved(editor_id)
    assert revision == approved[0]
    assert actual == (winning if revision == first else _change("4"))
    assert postgres.release_approvals(editor_ids=[editor_id])[0]["revision"] == revision


def test_sqlite_to_postgres_transfer_is_verified_and_preserves_decisions(tmp_path: Path):
    url = os.environ.get("MODU_STUDIO_TEST_TRANSFER_URL")
    if not url:
        pytest.skip("Set MODU_STUDIO_TEST_TRANSFER_URL to a fresh loopback PostgreSQL database")
    target = PostgresStudioRevisionStore(url, initialize=True)
    source = StudioRevisionStore(tmp_path / "source.sqlite", initialize=True)
    editor_id = "ko/transfer-test.dsl.py"
    baseline = source.seed_approved(editor_id, _change("0"), actor="import", reason="Baseline")
    token = source.save_draft(editor_id, "editor", parent_revision=baseline, expected_version=None, artifacts=_change("1"))
    pending = source.commit(editor_id, "editor", expected_version=token, reason="Edit")
    source.submit_for_review(editor_id, pending, author="editor")
    source.reject(editor_id, pending, reviewer="admin", reason="Recheck")
    source.save_draft(editor_id, "editor", parent_revision=baseline, expected_version=None, artifacts=_change("2"))

    dry_run = transfer_studio_store(source, target)
    assert dry_run["studio_revisions"]["count"] == 2
    assert dry_run["studio_rejections"]["count"] == 1
    assert target.storage_summary()["problems"] == 0
    assert transfer_studio_store(source, target, apply=True) == dry_run
    assert target.get_approved(editor_id) == source.get_approved(editor_id)
    assert target.get_draft(editor_id, "editor") == source.get_draft(editor_id, "editor")
    assert target.revision_history(editor_id, author="editor")[0]["status"] == "rejected"
    assert target.approved_catalog(prefix="ko/transfer") == [{"editor_id": editor_id, "revision": baseline}]
    assert target.seed_approved("ko/other.dsl.py", _change("5"), actor="import", reason="After transfer") > pending
    with pytest.raises(ValueError, match="must be empty"):
        transfer_studio_store(source, target, apply=True)
