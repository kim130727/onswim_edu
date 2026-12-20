"""Exercise historical SQLite schemas in temporary files only."""

import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from modu_math_web.problem_bank import studio_revisions


@pytest.mark.parametrize("version", [1, 2])
def test_historical_studio_backup_and_reopen(tmp_path, version):
    schema = Path(studio_revisions.__file__).parent
    path = tmp_path / "legacy.sqlite"
    with closing(sqlite3.connect(path)) as db:
        db.executescript((schema / "schema_studio.sql").read_text(encoding="utf-8"))
        if version == 2:
            db.executescript((schema / "schema_studio_v2.sql").read_text(encoding="utf-8"))
        db.execute("PRAGMA application_id=0x4F535354")
        db.execute(f"PRAGMA user_version={version}")
        db.execute(
            "INSERT INTO studio_revisions(editor_id, author, reason, digest, payload) "
            "VALUES ('ko/sample.dsl.py', 'fixture', 'phase0', 'sample', '{}')"
        )
        db.commit()
        original = db.execute("SELECT * FROM studio_revisions").fetchall()

    studio_revisions.StudioRevisionStore(path, initialize=True)
    studio_revisions.StudioRevisionStore(path)
    backup, = tmp_path.glob("*.bak")
    for file, expected_version in [(backup, version), (path, 3)]:
        with closing(sqlite3.connect(file.as_uri() + "?mode=ro", uri=True)) as db:
            assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)
            assert db.execute("PRAGMA user_version").fetchone() == (expected_version,)
            assert db.execute("SELECT * FROM studio_revisions").fetchall() == original
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            assert ("studio_revision_scores" in tables) == (expected_version >= 3)
            assert ("studio_rejections" in tables) == (expected_version >= 2)
