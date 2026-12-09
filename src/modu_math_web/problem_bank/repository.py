"""Local pilot SQLite adapter. The authored files remain the operational source."""

from __future__ import annotations

import hashlib
import json
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path, PurePosixPath


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def encode(value) -> str:
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )


class Conflict(ValueError):
    pass


class Repository:
    def __init__(self, path: Path, *, initialize=False):
        self.path = path.resolve()
        if initialize:
            self.path.parent.mkdir(parents=True, exist_ok=True)
        elif not self.path.is_file():
            raise FileNotFoundError("Trial problem bank has not been imported")
        with self.connection() as db:
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if initialize and version == 0:
                db.execute("PRAGMA journal_mode=WAL")
                db.executescript(
                    "BEGIN IMMEDIATE;\n"
                    + Path(__file__).with_name("schema.sql").read_text()
                    + "\nCOMMIT;"
                )
            elif version != 1:
                raise ValueError(f"Unsupported problem bank schema version: {version}")

    @contextmanager
    def connection(self, *, write=False):
        mode = "rw" if self.path.exists() else "rwc"
        db = sqlite3.connect(f"{self.path.as_uri()}?mode={mode}", uri=True, timeout=5)
        try:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            if write:
                db.execute("BEGIN IMMEDIATE")
            with db:
                yield db
        finally:
            db.close()

    def search(self, query="", language=None, limit=20, offset=0):
        where = "WHERE (? IS NULL OR language = ?) AND (? = '' OR instr(problem_id, ?) OR instr(source_path, ?) OR instr(title, ?) OR instr(problem_type, ?))"
        with self.connection() as db:
            rows = db.execute(
                f"""SELECT editor_id,problem_id,language,title,problem_type,source_path,current_revision
                    FROM problems {where} ORDER BY editor_id LIMIT ? OFFSET ?""",
                (language, language, query, query, query, query, query, limit, offset),
            )
            return [dict(row) for row in rows]

    def get(self, editor_id, revision=None, *, db=None):
        if db is None:
            with self.connection() as connection:
                return self.get(editor_id, revision, db=connection)
        row = db.execute(
            """SELECT p.*,r.revision,r.digest,r.artifacts,r.patches
               FROM problems p JOIN revisions r ON p.editor_id=r.editor_id
               WHERE p.editor_id=? AND r.revision=coalesce(?, p.current_revision)""",
            (editor_id, revision),
        ).fetchone()
        if row is None:
            raise FileNotFoundError("Problem or revision not found")
        return {
            **dict(row),
            "artifacts": json.loads(row["artifacts"]),
            "patches": json.loads(row["patches"]),
        }

    def sources(self, editor_id):
        with self.connection() as db:
            return [
                dict(row)
                for row in db.execute(
                    """SELECT f.* FROM problem_files p JOIN source_files f USING(path)
                   WHERE p.editor_id=? ORDER BY f.path""",
                    (editor_id,),
                )
            ]

    def assets(self, editor_id):
        with self.connection() as db:
            return [
                dict(row)
                for row in db.execute(
                    "SELECT path,digest,mime FROM assets WHERE editor_id=?",
                    (editor_id,),
                )
            ]

    def history(self, editor_id):
        with self.connection() as db:
            return [
                dict(row)
                for row in db.execute(
                    """SELECT revision,previous_revision,digest,patches,actor,reason,created_at FROM revisions
                   WHERE editor_id=? ORDER BY revision DESC""",
                    (editor_id,),
                )
            ]

    def save(
        self, editor_id, revision, expected_digest, artifacts, patches, actor, reason
    ):
        raw = encode(artifacts)
        candidate_digest = digest(raw.encode())
        with self.connection(write=True) as db:
            current = self.get(editor_id, db=db)
            if current["revision"] != revision or current["digest"] != expected_digest:
                raise Conflict(
                    "Trial revision has changed. Reopen the problem and review the diff."
                )
            if current["digest"] == candidate_digest:
                return current
            new_revision = revision + 1
            db.execute(
                "INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
                (
                    editor_id,
                    new_revision,
                    revision,
                    candidate_digest,
                    raw,
                    encode(patches),
                    actor,
                    reason,
                ),
            )
            db.execute(
                "UPDATE problems SET current_revision=? WHERE editor_id=?",
                (new_revision, editor_id),
            )
            return self.get(editor_id, db=db)

    def backup(self, destination: Path):
        with destination.open("xb"):
            pass
        with self.connection() as db:
            with closing(sqlite3.connect(destination)) as target:
                db.backup(target)
        Repository(destination).verify()

    def verify(self):
        with self.connection() as db:
            if (
                db.execute("PRAGMA integrity_check").fetchone()[0] != "ok"
                or db.execute("PRAGMA foreign_key_check").fetchone()
            ):
                raise ValueError("Problem bank failed integrity checks")
            for path, expected, raw in db.execute(
                "SELECT path,digest,bytes FROM source_files"
            ):
                if digest(raw) != expected:
                    raise ValueError(f"Source hash mismatch: {path}")
            for editor_id, revision, expected, raw in db.execute(
                "SELECT editor_id,revision,digest,artifacts FROM revisions"
            ):
                if digest(raw.encode()) != expected:
                    raise ValueError(f"Revision hash mismatch: {editor_id} #{revision}")

    def restore_sources(self, destination: Path):
        destination = destination.resolve()
        destination.mkdir(parents=True, exist_ok=False)
        with self.connection() as db:
            for path, expected, raw in db.execute(
                "SELECT path,digest,bytes FROM source_files ORDER BY path"
            ):
                target = destination.joinpath(*PurePosixPath(path).parts).resolve()
                if not target.is_relative_to(destination) or digest(raw) != expected:
                    raise ValueError(f"Invalid archive entry: {path}")
                target.parent.mkdir(parents=True, exist_ok=True)
                with target.open("xb") as stream:
                    stream.write(raw)
                if digest(target.read_bytes()) != expected:
                    raise ValueError(f"Restored hash mismatch: {path}")
