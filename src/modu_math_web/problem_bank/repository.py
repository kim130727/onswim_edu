"""Local pilot SQLite adapter. The authored files remain the operational source."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import threading
from contextlib import closing, contextmanager
from pathlib import Path, PurePosixPath


_CATALOG_CACHE_LOCK = threading.Lock()
_CATALOG_CACHE: dict[Path, tuple[tuple[int, int, int, int, int, int], list[dict]]] = {}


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

    def _catalog_signature(self, db: sqlite3.Connection) -> tuple[int, int, int, int, int, int]:
        stat = self.path.stat()
        wal_path = Path(f"{self.path}-wal")
        wal_stat = wal_path.stat() if wal_path.exists() else None
        count, rev_sum = db.execute(
            "SELECT count(*), coalesce(sum(current_revision), 0) FROM problems"
        ).fetchone()
        return (
            stat.st_mtime_ns,
            stat.st_size,
            wal_stat.st_mtime_ns if wal_stat else 0,
            wal_stat.st_size if wal_stat else 0,
            int(count),
            int(rev_sum),
        )

    def editor_catalog(self):
        with self.connection() as db:
            signature = self._catalog_signature(db)
            with _CATALOG_CACHE_LOCK:
                cached = _CATALOG_CACHE.get(self.path)
                if cached and cached[0] == signature:
                    return cached[1]
            rows = [
                dict(row)
                for row in db.execute("""
                SELECT p.editor_id, p.source_path, p.problem_id, p.language,
                    EXISTS (SELECT 1 FROM problem_files f
                            WHERE f.editor_id=p.editor_id AND f.path LIKE '%.dsl.py') AS has_dsl,
                    EXISTS (SELECT 1 FROM assets a WHERE a.editor_id=p.editor_id
                            AND (a.path LIKE '%/input.png'
                            OR a.path=substr(p.source_path,1,length(p.source_path)-7)||'.png')) AS has_input_png,
                    json_type(r.artifacts, '$.semantic')='object' AS has_semantic,
                    json_type(r.artifacts, '$.solvable')='object' AS has_solvable,
                    json_type(r.artifacts, '$.layout')='object' AS has_layout,
                    json_type(r.artifacts, '$.renderer')='object' AS has_renderer,
                    length(json_extract(r.artifacts, '$.svg'))>0 AS has_svg
                FROM problems p JOIN revisions r
                    ON r.editor_id=p.editor_id AND r.revision=p.current_revision
                ORDER BY p.editor_id
            """).fetchall()
            ]
            with _CATALOG_CACHE_LOCK:
                _CATALOG_CACHE[self.path] = (signature, rows)
            return rows

    def seed_missing(self, source: Repository) -> int:
        """Copy missing authored problems while preserving every existing draft."""
        if self.path == source.path:
            raise ValueError("Source and trial database must be separate files")
        with self.connection(write=True) as db:
            db.execute("ATTACH DATABASE ? AS seed", (source.path.as_uri() + "?mode=ro",))
            db.execute("""CREATE TEMP TABLE missing AS
                          SELECT editor_id FROM seed.problems
                          WHERE editor_id NOT IN (SELECT editor_id FROM main.problems)""")
            count = db.execute("SELECT count(*) FROM missing").fetchone()[0]
            if not count:
                return 0
            db.execute("""CREATE TEMP TABLE required_sources AS
                          SELECT DISTINCT path FROM seed.problem_files JOIN missing USING(editor_id)""")
            conflict = db.execute("""SELECT path FROM required_sources
                JOIN main.source_files AS current USING(path)
                JOIN seed.source_files AS original USING(path)
                WHERE current.digest <> original.digest LIMIT 1""").fetchone()
            if conflict:
                raise Conflict(f"Trial already contains different source bytes: {conflict['path']}")
            db.execute("""INSERT INTO main.source_files
                          SELECT original.* FROM seed.source_files AS original JOIN required_sources USING(path)
                          WHERE path NOT IN (SELECT path FROM main.source_files)""")
            for table in ("problems", "revisions", "problem_files", "assets"):
                order = " ORDER BY editor_id, revision" if table == "revisions" else ""
                db.execute(f"""INSERT INTO main.{table}
                               SELECT original.* FROM seed.{table} AS original JOIN missing USING(editor_id){order}""")
            return count

    def create_feature_request(self, editor_id: str | None, category: str, description: str) -> int:
        with self.connection(write=True) as db:
            return int(
                db.execute(
                    "INSERT INTO feature_requests(editor_id,category,description) VALUES (?,?,?)",
                    (editor_id, category, description),
                ).lastrowid
            )

    def get_metadata(self, editor_id: str) -> dict | None:
        with self.connection() as db:
            row = db.execute(
                "SELECT editor_id, problem_id, language, source_path, title, problem_type, current_revision FROM problems WHERE editor_id = ?",
                (editor_id,),
            ).fetchone()
            return dict(row) if row is not None else None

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

    def _prune_revisions(self, db: sqlite3.Connection, editor_id: str, keep_recent: int = 5):
        rows = db.execute(
            "SELECT revision FROM revisions WHERE editor_id=? ORDER BY revision DESC",
            (editor_id,),
        ).fetchall()
        all_revs = [int(r["revision"]) for r in rows]
        if len(all_revs) <= keep_recent + 1:
            return
        cur_rev = int(
            db.execute(
                "SELECT current_revision FROM problems WHERE editor_id=?", (editor_id,)
            ).fetchone()["current_revision"]
        )
        keep = {1, cur_rev} | set(all_revs[:keep_recent])
        drop = [r for r in all_revs if r not in keep]
        if not drop:
            return
        placeholders = ",".join("?" for _ in drop)
        db.execute(
            f"UPDATE revisions SET previous_revision=NULL WHERE editor_id=? AND previous_revision IN ({placeholders})",
            (editor_id, *drop),
        )
        db.execute(
            f"DELETE FROM revisions WHERE editor_id=? AND revision IN ({placeholders})",
            (editor_id, *drop),
        )

    def checkout_revision(self, editor_id: str, target_revision: int):
        with self.connection(write=True) as db:
            exists = db.execute(
                "SELECT 1 FROM revisions WHERE editor_id=? AND revision=?",
                (editor_id, int(target_revision)),
            ).fetchone()
            if not exists:
                raise FileNotFoundError(f"Revision #{target_revision} not found")
            db.execute(
                "UPDATE problems SET current_revision=? WHERE editor_id=?",
                (int(target_revision), editor_id),
            )
            return self.get(editor_id, db=db)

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
            max_rev = int(
                db.execute(
                    "SELECT coalesce(max(revision), 0) FROM revisions WHERE editor_id=?",
                    (editor_id,),
                ).fetchone()[0]
            )
            new_revision = max_rev + 1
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
            self._prune_revisions(db, editor_id)
            return self.get(editor_id, db=db)

    def create_problem(
        self,
        *,
        editor_id: str,
        problem_id: str,
        language: str,
        source_path: str,
        title: str,
        problem_type: str,
        artifacts: dict,
        dsl_source: str,
        actor: str = "editor",
        reason: str = "Create problem",
        new_identity_only: bool = False,
        uk_draft=None,
    ):
        raw = encode(artifacts)
        candidate_digest = digest(raw.encode())
        dsl_bytes = dsl_source.encode("utf-8")
        dsl_digest = digest(dsl_bytes)
        with self.connection(write=True) as db:
            if new_identity_only and db.execute(
                "SELECT 1 FROM problems WHERE language=? AND problem_id=? "
                "UNION ALL SELECT 1 FROM source_files WHERE path=?",
                (language, problem_id, source_path),
            ).fetchone():
                raise Conflict(f"Existing problem or source: {problem_id}")
            exists = db.execute(
                "SELECT 1 FROM problems WHERE editor_id=? OR source_path=?",
                (editor_id, source_path),
            ).fetchone()
            if exists:
                raise Conflict(f"Problem already exists: {editor_id}")
            db.execute(
                """INSERT INTO problems (editor_id, problem_id, language, source_path, title, problem_type, current_revision)
                   VALUES (?,?,?,?,?,?,1)""",
                (editor_id, problem_id, language, source_path, title, problem_type),
            )
            db.execute(
                "INSERT INTO revisions VALUES (?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
                (
                    editor_id,
                    1,
                    None,
                    candidate_digest,
                    raw,
                    encode([]),
                    actor,
                    reason,
                ),
            )
            db.execute(
                """INSERT OR REPLACE INTO source_files (path, digest, encoding, bytes)
                   VALUES (?,?,?,?)""",
                (source_path, dsl_digest, "utf-8", dsl_bytes),
            )
            db.execute(
                "INSERT OR IGNORE INTO problem_files (editor_id, path) VALUES (?,?)",
                (editor_id, source_path),
            )
            if uk_draft:
                from .studio_locales import attach_uk
                attach_uk(db, uk_draft, postgres=False)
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
