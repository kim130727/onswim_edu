import json
from pathlib import Path
import sqlite3

import pytest

from modu_math_web.editor.services.content_store import paths_for, read_content
from modu_math_web.learning.services.review_content import review_content_version
from modu_math_web.problem_bank.distribution import export_snapshot, install_snapshot
from modu_math_web.problem_bank.editor_core import candidate, validate
from modu_math_web.problem_bank.interchange import logical_export, logical_import
from modu_math_web.problem_bank.repository import Conflict, Repository, digest, encode

ROOT = Path(__file__).resolve().parents[2]
PROBLEM_ROOT = ROOT / "examples/problems"


@pytest.fixture
def trial(tmp_path):
    source = next(PROBLEM_ROOT.rglob("*15621.dsl.py"))
    path = source.relative_to(PROBLEM_ROOT).as_posix()
    artifacts = read_content(paths_for(PROBLEM_ROOT, path))
    repo = Repository(tmp_path / "trial.sqlite", initialize=True)
    raw = encode(artifacts)
    original = source.read_bytes()
    source_path = source.relative_to(ROOT).as_posix()
    with repo.connection(write=True) as db:
        db.execute(
            "INSERT INTO problems VALUES (?,?,?,?,?,?,?)",
            (
                path,
                source.stem.removesuffix(".dsl"),
                "ko",
                source_path,
                "fixture",
                "arithmetic",
                1,
            ),
        )
        db.execute(
            """INSERT INTO revisions(editor_id,revision,digest,artifacts,patches,actor,reason)
                      VALUES (?,1,?,?,'[]','test','fixture')""",
            (path, digest(raw.encode()), raw),
        )
        db.execute(
            "INSERT INTO source_files VALUES (?,?,?,?)",
            (source_path, digest(original), "utf-8", original),
        )
        db.execute("INSERT INTO problem_files VALUES (?,?)", (path, source_path))
    return repo, path


def edit(repo, path):
    current = repo.get(path)
    key = (path, current["revision"], current["digest"])
    patches = [
        {"op": "update", "target": "slot.instruction", "value": {"font_size": 22}}
    ]
    _, artifacts, changes, receipt = candidate(repo, *key, patches)
    assert [change["target"] for change in changes] == ["slot.instruction"]
    assert receipt != current["digest"]
    assert artifacts["semantic"] == current["artifacts"]["semantic"]
    assert artifacts["solvable"] == current["artifacts"]["solvable"]
    return key, artifacts, patches


def test_edit_survives_reload_and_rejects_stale_hash(trial):
    repo, path = trial
    key, artifacts, patches = edit(repo, path)
    saved = repo.save(*key, artifacts, patches, "test", "font sizing")
    assert validate(artifacts)["interaction_bindings"] == "passed"
    assert saved["revision"] == 2
    assert repo.get(path, 1)["revision"] == 1
    with pytest.raises(Conflict):
        repo.save(*key, artifacts, patches, "test", "stale")
    with pytest.raises(Conflict):
        repo.save(path, 2, key[2], artifacts, patches, "test", "wrong hash")
    assert repo.get(path) == saved


def test_failed_current_revision_update_rolls_back_insert(trial):
    repo, path = trial
    key, artifacts, patches = edit(repo, path)
    with repo.connection(write=True) as db:
        db.execute("""CREATE TRIGGER fail_update BEFORE UPDATE ON problems
                      BEGIN SELECT RAISE(ABORT,'simulated failure'); END""")
    with pytest.raises(sqlite3.IntegrityError, match="simulated failure"):
        repo.save(*key, artifacts, patches, "test", "fails")
    assert repo.get(path)["revision"] == 1
    assert len(repo.history(path)) == 1
    repo.verify()


def test_restore_backup_and_logical_roundtrip(trial, tmp_path):
    repo, path = trial
    before = repo.sources(path)[0]
    backup_path = tmp_path / "backup.sqlite"
    repo.backup(backup_path)
    backup = Repository(backup_path)
    output = tmp_path / "restored"
    backup.restore_sources(output)
    assert (output / before["path"]).read_bytes() == before["bytes"]
    archive_path = tmp_path / "bank.jsonl"
    logical_export(backup, archive_path)
    restored = logical_import(archive_path, tmp_path / "new.sqlite")
    assert restored.get(path) == repo.get(path)
    assert restored.sources(path) == repo.sources(path)


def test_rejects_unsupported_component_changes(trial):
    repo, path = trial
    current = repo.get(path)
    for value in ({"text": "different math"}, {"interaction": {}}, {"font_size": -2}):
        patch = {"op": "update", "target": "slot.instruction", "value": value}
        with pytest.raises(ValueError):
            candidate(repo, path, 1, current["digest"], [patch])
    assert repo.get(path)["revision"] == 1


def test_snapshot_excludes_private_data_and_preserves_older_release(tmp_path):
    source = tmp_path / "static"
    (source / "problems").mkdir(parents=True)
    payload = {
        "id": 1,
        "problem_id": "fixture",
        "language": "ko",
        "title": "Fixture",
        "grade": 3,
        "prompt": "2 + 2",
        "_answer": {"value": "4"},
        "dsl": "private",
        "semantic_data": {"answer": {"value": "4"}, "review_notes": "private"},
        "_review_build_id": "synthetic",
    }
    version = review_content_version(payload, payload["_answer"])
    payload["_review_version"] = version
    (source / "problems/1.json").write_text(encode(payload), encoding="utf-8")
    destination = tmp_path / "release"
    manifest = export_snapshot(
        source,
        destination,
        approvals=[
            {
                "static_id": 1,
                "problem_key": "fixture",
                "language": "ko",
                "version": version,
                "build_id": "synthetic",
                "category": "arithmetic",
            },
        ],
    )
    assert manifest["problem_count"] == 1
    snapshot = json.loads(
        (destination / "static-data/problems/1.json").read_text(encoding="utf-8")
    )
    assert snapshot["semantic_data"] == {}
    assert "dsl" not in snapshot
    assert snapshot["_answer"] == {"value": "4"}
    cache = tmp_path / "cache"
    installed = install_snapshot(destination, cache)
    expected_pointer = (cache / "current.json").read_bytes()
    (destination / "static-data/problems/1.json").write_text("{}", encoding="utf-8")
    with pytest.raises(ValueError, match="verification failed"):
        install_snapshot(destination, cache)
    assert (cache / "current.json").read_bytes() == expected_pointer
    assert (installed / "static-data/problems/1.json").exists()
