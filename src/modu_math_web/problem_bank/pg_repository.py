"""PostgreSQL (Supabase) adapter for the Problem Bank repository."""

from __future__ import annotations

import json
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from . import bank_objects, object_storage as storage
from .repository import Conflict, digest, encode

_PG_CATALOG_CACHE_LOCK = threading.Lock()
_PG_CATALOG_CACHE: dict[str, tuple[tuple[int, int], list[dict]]] = {}
_PG_THREAD_LOCAL = threading.local()


def _iso_utc(value) -> str:
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")
    return str(value)


class PostgresRepository:
    """Drop-in PostgreSQL implementation matching the SQLite Repository interface."""

    def __init__(self, database_url: str, *, initialize: bool = False):
        if not database_url:
            raise ValueError("PROBLEM_BANK_DATABASE_URL is required")
        self.database_url = database_url
        self._dsl_cache: dict[tuple[str, str], bytes] = {}
        self.last_content_source: str | None = None
        if initialize:
            self.ensure_schema()

    def _borrow_connection(self):
        key = (self.database_url, psycopg.connect)
        in_use = getattr(_PG_THREAD_LOCAL, "in_use", False)
        cached = getattr(_PG_THREAD_LOCAL, "conn", None)
        cached_key = getattr(_PG_THREAD_LOCAL, "conn_key", None)
        if not in_use and cached is not None and cached_key == key and not cached.closed:
            _PG_THREAD_LOCAL.in_use = True
            return cached, True
        if not in_use and cached is not None and not cached.closed:
            try:
                cached.close()
            except Exception:
                pass
            _PG_THREAD_LOCAL.conn = None
            _PG_THREAD_LOCAL.conn_key = None
        conn = psycopg.connect(
            self.database_url,
            row_factory=dict_row,
            connect_timeout=10,
            autocommit=True,
        )
        if not in_use:
            _PG_THREAD_LOCAL.conn = conn
            _PG_THREAD_LOCAL.conn_key = key
            _PG_THREAD_LOCAL.in_use = True
            return conn, True
        return conn, False

    @staticmethod
    def _discard_cached_connection():
        cached = getattr(_PG_THREAD_LOCAL, "conn", None)
        _PG_THREAD_LOCAL.conn = None
        _PG_THREAD_LOCAL.conn_key = None
        if cached is not None and not cached.closed:
            try:
                cached.close()
            except Exception:
                pass

    @contextmanager
    def connection(self, *, write: bool = False):
        conn, is_cached = self._borrow_connection()
        try:
            if hasattr(conn, "autocommit"):
                target_autocommit = not write
                if conn.autocommit != target_autocommit:
                    conn.autocommit = target_autocommit
            yield conn
            if write:
                conn.commit()
            elif not getattr(conn, "autocommit", False):
                conn.rollback()
        except psycopg.OperationalError:
            if is_cached:
                self._discard_cached_connection()
            else:
                try:
                    conn.close()
                except Exception:
                    pass
            raise
        except Exception:
            try:
                if not conn.closed and not getattr(conn, "autocommit", False):
                    conn.rollback()
            except Exception:
                if is_cached:
                    self._discard_cached_connection()
            raise
        finally:
            if is_cached:
                _PG_THREAD_LOCAL.in_use = False
            elif not conn.closed:
                try:
                    conn.close()
                except Exception:
                    pass

    def ensure_schema(self) -> None:
        ddl = Path(__file__).with_name("schema_pg.sql").read_text(encoding="utf-8")
        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                cur.execute(ddl)

    def _catalog_signature(self, cur) -> tuple[int, int]:
        cur.execute(
            "SELECT count(*) AS cnt, coalesce(sum(current_revision), 0) AS rev_sum FROM problem_bank.problems"
        )
        row = cur.fetchone()
        return (int(row["cnt"]), int(row["rev_sum"]))

    def editor_catalog(self):
        with self.connection() as conn:
            with conn.cursor() as cur:
                signature = self._catalog_signature(cur)
                with _PG_CATALOG_CACHE_LOCK:
                    cached = _PG_CATALOG_CACHE.get(self.database_url)
                    if cached and cached[0] == signature:
                        return cached[1]
                cur.execute(
                    """
                    SELECT p.editor_id, p.source_path, p.problem_id, p.language,
                        EXISTS (SELECT 1 FROM problem_bank.problem_files f
                                WHERE f.editor_id = p.editor_id AND f.path LIKE '%.dsl.py') AS has_dsl,
                        EXISTS (SELECT 1 FROM problem_bank.assets a
                                WHERE a.editor_id = p.editor_id
                                AND (a.path LIKE '%/input.png'
                                OR a.path = left(p.source_path, length(p.source_path) - 7) || '.png')) AS has_input_png,
                        (jsonb_typeof((r.artifacts::jsonb)->'semantic') = 'object') AS has_semantic,
                        (jsonb_typeof((r.artifacts::jsonb)->'solvable') = 'object') AS has_solvable,
                        (jsonb_typeof((r.artifacts::jsonb)->'layout') = 'object') AS has_layout,
                        (jsonb_typeof((r.artifacts::jsonb)->'renderer') = 'object') AS has_renderer,
                        (coalesce(length((r.artifacts::jsonb)->>'svg'), 0) > 0) AS has_svg
                    FROM problem_bank.problems p
                    JOIN problem_bank.revisions r
                        ON r.editor_id = p.editor_id AND r.revision = p.current_revision
                    ORDER BY p.editor_id
                    """
                )
                rows = [dict(row) for row in cur.fetchall()]
                with _PG_CATALOG_CACHE_LOCK:
                    _PG_CATALOG_CACHE[self.database_url] = (signature, rows)
                return rows

    def search(self, query="", language=None, limit=20, offset=0):
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT editor_id, problem_id, language, title, problem_type, source_path, current_revision
                    FROM problem_bank.problems
                    WHERE (%s::text IS NULL OR language = %s)
                      AND (%s = '' OR strpos(problem_id, %s) > 0 OR strpos(source_path, %s) > 0
                           OR strpos(title, %s) > 0 OR strpos(problem_type, %s) > 0)
                    ORDER BY editor_id
                    LIMIT %s OFFSET %s
                    """,
                    (language, language, query, query, query, query, query, limit, offset),
                )
                return [dict(row) for row in cur.fetchall()]

    def _dsl_bytes(self, cur, editor_id: str, artifacts_digest: str) -> bytes | None:
        cur.execute(
            """
            SELECT f.path, f.digest
            FROM problem_bank.problem_files pf
            JOIN problem_bank.source_files f USING (path)
            WHERE pf.editor_id = %s AND f.path LIKE '%%.dsl.py'
            ORDER BY f.path
            LIMIT 1
            """,
            (editor_id,),
        )
        dsl_meta = cur.fetchone()
        if not dsl_meta:
            return None
        cached = self._dsl_cache.get((editor_id, dsl_meta["digest"]))
        if cached is not None:
            return cached
        payload = bank_objects.read(artifacts_digest, dsl_meta["digest"])
        if payload is not None:
            _, dsl_bytes = payload
            self._dsl_cache[(editor_id, dsl_meta["digest"])] = dsl_bytes
            return dsl_bytes
        cur.execute(
            "SELECT bytes FROM problem_bank.source_files WHERE path = %s",
            (dsl_meta["path"],),
        )
        row = cur.fetchone()
        if not row:
            return None
        raw = bytes(row["bytes"]) if isinstance(row["bytes"], memoryview) else row["bytes"]
        self._dsl_cache[(editor_id, dsl_meta["digest"])] = raw
        return raw

    def get(self, editor_id, revision=None, *, cur=None):
        if cur is None:
            with self.connection() as conn:
                with conn.cursor() as cursor:
                    return self.get(editor_id, revision, cur=cursor)
        backend = storage.mode()
        if backend == "local":
            cur.execute(
                """
                SELECT p.*, r.revision, r.digest, r.artifacts, r.patches, r.created_at
                FROM problem_bank.problems p
                JOIN problem_bank.revisions r ON p.editor_id = r.editor_id
                WHERE p.editor_id = %s AND r.revision = coalesce(%s, p.current_revision)
                """,
                (editor_id, revision),
            )
            row = cur.fetchone()
            if row is None:
                raise FileNotFoundError("Problem or revision not found")
            self.last_content_source = "database-local"
            return {
                **dict(row),
                "created_at": _iso_utc(row["created_at"]),
                "artifacts": json.loads(row["artifacts"]),
                "patches": json.loads(row["patches"]),
            }

        cur.execute(
            """
            SELECT p.*, r.revision, r.digest, r.patches, r.created_at,
                   dsl.digest AS dsl_digest
            FROM problem_bank.problems p
            JOIN problem_bank.revisions r ON p.editor_id = r.editor_id
            LEFT JOIN LATERAL (
                SELECT f.digest
                FROM problem_bank.problem_files pf
                JOIN problem_bank.source_files f USING (path)
                WHERE pf.editor_id = p.editor_id AND f.path LIKE '%%.dsl.py'
                ORDER BY f.path
                LIMIT 1
            ) dsl ON true
            WHERE p.editor_id = %s AND r.revision = coalesce(%s, p.current_revision)
            """,
            (editor_id, revision),
        )
        row = cur.fetchone()
        if row is None:
            raise FileNotFoundError("Problem or revision not found")
        row_data = dict(row)
        dsl_digest = row_data.pop("dsl_digest", None)
        payload = bank_objects.read(row_data["digest"], dsl_digest) if dsl_digest else None
        if payload is not None:
            artifacts, dsl_bytes = payload
            self._dsl_cache[(editor_id, dsl_digest)] = dsl_bytes
            self.last_content_source = "b2"
        else:
            if backend == "b2":
                raise storage.StorageError("Bank payload unavailable")
            cur.execute(
                """
                SELECT artifacts
                FROM problem_bank.revisions
                WHERE editor_id = %s AND revision = %s
                """,
                (editor_id, row_data["revision"]),
            )
            fallback = cur.fetchone()
            if fallback is None:
                raise FileNotFoundError("Problem or revision not found")
            artifacts = json.loads(fallback["artifacts"])
            self.last_content_source = "database-fallback"
        return {
            **row_data,
            "created_at": _iso_utc(row_data["created_at"]),
            "artifacts": artifacts,
            "patches": json.loads(row_data["patches"]),
        }

    def create_feature_request(self, editor_id: str | None, category: str, description: str) -> int:
        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO problem_bank.feature_requests(editor_id, category, description)
                       VALUES (%s, %s, %s) RETURNING id""",
                    (editor_id, category, description),
                )
                row = cur.fetchone()
                return int(row["id"])

    def get_metadata(self, editor_id: str) -> dict | None:
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """SELECT editor_id, problem_id, language, source_path, title, problem_type, current_revision
                       FROM problem_bank.problems
                       WHERE editor_id = %s""",
                    (editor_id,),
                )
                row = cur.fetchone()
                return dict(row) if row is not None else None

    def get_editor_detail(self, editor_id):
        """Fetch current problem artifacts, DSL source, and revision summaries in minimal RTTs."""
        backend = storage.mode()
        use_local = backend == "local"
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT p.*, r.revision, r.digest, r.patches, r.created_at,
                           CASE WHEN %s THEN r.artifacts ELSE NULL END AS artifacts,
                           dsl.path AS dsl_path,
                           dsl.digest AS dsl_digest,
                           dsl.encoding AS dsl_encoding,
                           CASE WHEN %s THEN dsl.bytes ELSE NULL END AS dsl_bytes,
                           hist.revisions AS history_revisions
                    FROM problem_bank.problems p
                    JOIN problem_bank.revisions r
                        ON p.editor_id = r.editor_id AND r.revision = p.current_revision
                    LEFT JOIN LATERAL (
                        SELECT f.path, f.digest, f.encoding, f.bytes
                        FROM problem_bank.problem_files pf
                        JOIN problem_bank.source_files f USING (path)
                        WHERE pf.editor_id = p.editor_id AND f.path LIKE '%%.dsl.py'
                        ORDER BY f.path
                        LIMIT 1
                    ) dsl ON true
                    LEFT JOIN LATERAL (
                        SELECT coalesce(
                            json_agg(
                                json_build_object(
                                    'revision', hr.revision,
                                    'created_at', to_char(hr.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                                    'reason', coalesce(hr.reason, '')
                                ) ORDER BY hr.revision DESC
                            ),
                            '[]'::json
                        ) AS revisions
                        FROM problem_bank.revisions hr
                        WHERE hr.editor_id = p.editor_id
                    ) hist ON true
                    WHERE p.editor_id = %s
                    """,
                    (use_local, use_local, editor_id),
                )
                row = cur.fetchone()
                if row is None:
                    raise FileNotFoundError("Problem or revision not found")
                row_data = dict(row)
                raw_artifacts = row_data.pop("artifacts", None)
                dsl_path = row_data.pop("dsl_path", None)
                dsl_digest = row_data.pop("dsl_digest", None)
                dsl_encoding = row_data.pop("dsl_encoding", None)
                raw_dsl_bytes = row_data.pop("dsl_bytes", None)
                history_revisions = row_data.pop("history_revisions", None) or []

                if use_local:
                    artifacts = json.loads(raw_artifacts)
                    dsl_bytes = (
                        bytes(raw_dsl_bytes)
                        if isinstance(raw_dsl_bytes, memoryview)
                        else raw_dsl_bytes
                    )
                    self.last_content_source = "database-local"
                else:
                    payload = (
                        bank_objects.read(row_data["digest"], dsl_digest)
                        if dsl_digest
                        else None
                    )
                    if payload is not None:
                        artifacts, dsl_bytes = payload
                        self._dsl_cache[(editor_id, dsl_digest)] = dsl_bytes
                        self.last_content_source = "b2"
                    else:
                        if backend == "b2":
                            raise storage.StorageError("Bank payload unavailable")
                        cur.execute(
                            """
                            SELECT r.artifacts,
                                   (SELECT f.bytes FROM problem_bank.source_files f WHERE f.path = %s) AS dsl_bytes
                            FROM problem_bank.revisions r
                            WHERE r.editor_id = %s AND r.revision = %s
                            """,
                            (dsl_path, editor_id, row_data["revision"]),
                        )
                        fallback = cur.fetchone()
                        if fallback is None:
                            raise FileNotFoundError("Problem or revision not found")
                        artifacts = json.loads(fallback["artifacts"])
                        fb_dsl = fallback["dsl_bytes"]
                        dsl_bytes = bytes(fb_dsl) if isinstance(fb_dsl, memoryview) else fb_dsl
                        if dsl_digest and dsl_bytes is not None:
                            self._dsl_cache[(editor_id, dsl_digest)] = dsl_bytes
                        self.last_content_source = "database-fallback"

        revisions = [
            {
                "revision": int(item["revision"]),
                "created_at": str(item["created_at"]),
                "reason": str(item.get("reason") or ""),
            }
            for item in history_revisions
        ]
        return {
            **row_data,
            "created_at": _iso_utc(row_data["created_at"]),
            "artifacts": artifacts,
            "patches": json.loads(row_data["patches"]),
            "_editor_dsl": (
                {"bytes": dsl_bytes, "encoding": dsl_encoding}
                if dsl_bytes is not None and dsl_encoding
                else None
            ),
            "_editor_revisions": revisions,
        }

    def sources(self, editor_id):
        with self.connection() as conn:
            with conn.cursor() as cur:
                backend = storage.mode()
                if backend == "local":
                    cur.execute(
                        """
                        SELECT f.path, f.digest, f.encoding, f.bytes
                        FROM problem_bank.problem_files p
                        JOIN problem_bank.source_files f USING (path)
                        WHERE p.editor_id = %s
                        ORDER BY f.path
                        """,
                        (editor_id,),
                    )
                    result = []
                    for row in cur.fetchall():
                        item = dict(row)
                        if isinstance(item["bytes"], memoryview):
                            item["bytes"] = bytes(item["bytes"])
                        result.append(item)
                    return result

                cur.execute(
                    """
                    SELECT f.path, f.digest, f.encoding, r.digest AS rev_digest
                    FROM problem_bank.problem_files pf
                    JOIN problem_bank.source_files f USING (path)
                    JOIN problem_bank.problems p ON p.editor_id = pf.editor_id
                    JOIN problem_bank.revisions r
                        ON r.editor_id = p.editor_id AND r.revision = p.current_revision
                    WHERE pf.editor_id = %s
                    ORDER BY f.path
                    """,
                    (editor_id,),
                )
                rows = cur.fetchall()
                result = []
                fallback_paths = []
                for row in rows:
                    item = {
                        "path": row["path"],
                        "digest": row["digest"],
                        "encoding": row["encoding"],
                        "bytes": None,
                    }
                    if row["path"].endswith(".dsl.py"):
                        cached = self._dsl_cache.get((editor_id, row["digest"]))
                        if cached is not None:
                            item["bytes"] = cached
                        else:
                            payload = bank_objects.read(row["rev_digest"], row["digest"])
                            if payload is not None:
                                _, dsl_bytes = payload
                                self._dsl_cache[(editor_id, row["digest"])] = dsl_bytes
                                item["bytes"] = dsl_bytes
                            elif backend == "b2":
                                raise storage.StorageError("Bank payload unavailable")
                            else:
                                fallback_paths.append(row["path"])
                    else:
                        fallback_paths.append(row["path"])
                    result.append(item)
                if fallback_paths:
                    cur.execute(
                        "SELECT path, bytes FROM problem_bank.source_files WHERE path = ANY(%s)",
                        (fallback_paths,),
                    )
                    by_path = {
                        r["path"]: bytes(r["bytes"]) if isinstance(r["bytes"], memoryview) else r["bytes"]
                        for r in cur.fetchall()
                    }
                    for item in result:
                        if item["bytes"] is None:
                            item["bytes"] = by_path[item["path"]]
                return result

    def assets(self, editor_id):
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT path, digest, mime FROM problem_bank.assets WHERE editor_id = %s",
                    (editor_id,),
                )
                return [dict(row) for row in cur.fetchall()]

    def history(self, editor_id):
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT revision, previous_revision, digest, patches, actor, reason, created_at
                    FROM problem_bank.revisions
                    WHERE editor_id = %s
                    ORDER BY revision DESC
                    """,
                    (editor_id,),
                )
                return [
                    {**dict(row), "created_at": _iso_utc(row["created_at"])}
                    for row in cur.fetchall()
                ]

    def publication_fingerprint(self) -> str:
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT md5(COALESCE(jsonb_agg(to_jsonb(p) || jsonb_build_object(
                    'digest', r.digest, 'created_at', r.created_at
                ) ORDER BY p.editor_id)::text, '[]')) AS fingerprint
                FROM problem_bank.problems p
                LEFT JOIN problem_bank.revisions r ON r.editor_id = p.editor_id
                    AND r.revision = p.current_revision
                """
            )
            return cur.fetchone()["fingerprint"]

    def sync_catalog(self):
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT p.editor_id, p.problem_id, p.language, p.source_path, p.title,
                       p.problem_type, r.revision, r.digest, r.created_at
                FROM problem_bank.problems p
                LEFT JOIN problem_bank.revisions r
                    ON r.editor_id = p.editor_id AND r.revision = p.current_revision
                ORDER BY p.editor_id
                """
            )
            rows = cur.fetchall()
        if any(row["revision"] is None for row in rows):
            raise ValueError("A problem bank entry is missing its current revision.")
        return [{**row, "created_at": _iso_utc(row["created_at"])} for row in rows]

    def sync_artifacts(self, revisions):
        if not revisions:
            return {}
        with self.connection() as conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT r.editor_id, r.artifacts
                FROM unnest(%s::text[], %s::integer[], %s::text[], %s::timestamptz[])
                    AS requested(editor_id, revision, digest, created_at)
                JOIN problem_bank.problems p
                    ON p.editor_id = requested.editor_id AND p.current_revision = requested.revision
                JOIN problem_bank.revisions r
                    ON r.editor_id = requested.editor_id AND r.revision = requested.revision
                    AND r.digest = requested.digest AND r.created_at = requested.created_at
                """,
                (
                    [row["editor_id"] for row in revisions],
                    [row["revision"] for row in revisions],
                    [row["digest"] for row in revisions],
                    [row["created_at"] for row in revisions],
                ),
            )
            rows = cur.fetchall()
        if len(rows) != len(revisions):
            raise ValueError("The problem bank changed during sync. Run the sync again.")
        return {row["editor_id"]: json.loads(row["artifacts"]) for row in rows}

    def all_current_for_sync(self):
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT p.editor_id, p.problem_id, p.language, p.source_path, p.title,
                           p.problem_type, r.artifacts, r.created_at
                    FROM problem_bank.problems p
                    LEFT JOIN problem_bank.revisions r
                        ON r.editor_id = p.editor_id AND r.revision = p.current_revision
                    ORDER BY p.editor_id
                    """
                )
                rows = cur.fetchall()
                if any(row["artifacts"] is None for row in rows):
                    raise ValueError("A problem bank entry is missing its current revision.")
                return [
                    {
                        **dict(row),
                        "artifacts": json.loads(row["artifacts"]),
                        "created_at": _iso_utc(row["created_at"]),
                    }
                    for row in rows
                ]

    def _prune_revisions(self, cur, editor_id: str, keep_recent: int = 5):
        cur.execute(
            "SELECT revision FROM problem_bank.revisions WHERE editor_id = %s ORDER BY revision DESC",
            (editor_id,),
        )
        all_revs = [int(r["revision"]) for r in cur.fetchall()]
        if len(all_revs) <= keep_recent + 1:
            return
        cur.execute(
            "SELECT current_revision FROM problem_bank.problems WHERE editor_id = %s",
            (editor_id,),
        )
        cur_rev = int(cur.fetchone()["current_revision"])
        keep = {1, cur_rev} | set(all_revs[:keep_recent])
        drop = [r for r in all_revs if r not in keep]
        if not drop:
            return
        cur.execute(
            "UPDATE problem_bank.revisions SET previous_revision = NULL WHERE editor_id = %s AND previous_revision = ANY(%s)",
            (editor_id, drop),
        )
        cur.execute(
            "DELETE FROM problem_bank.revisions WHERE editor_id = %s AND revision = ANY(%s)",
            (editor_id, drop),
        )

    def checkout_revision(self, editor_id: str, target_revision: int):
        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT current_revision FROM problem_bank.problems WHERE editor_id = %s FOR UPDATE",
                    (editor_id,),
                )
                if not cur.fetchone():
                    raise FileNotFoundError("Problem not found")
                cur.execute(
                    "SELECT 1 FROM problem_bank.revisions WHERE editor_id = %s AND revision = %s",
                    (editor_id, int(target_revision)),
                )
                if not cur.fetchone():
                    raise FileNotFoundError(f"Revision #{target_revision} not found")
                cur.execute(
                    "UPDATE problem_bank.problems SET current_revision = %s WHERE editor_id = %s",
                    (int(target_revision), editor_id),
                )
                return self.get(editor_id, cur=cur)

    def save(
        self, editor_id, revision, expected_digest, artifacts, patches, actor, reason
    ):
        raw = encode(artifacts)
        candidate_digest = digest(raw.encode())
        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT current_revision FROM problem_bank.problems WHERE editor_id = %s FOR UPDATE",
                    (editor_id,),
                )
                current = self.get(editor_id, cur=cur)
                if current["revision"] != revision or current["digest"] != expected_digest:
                    raise Conflict(
                        "Revision has changed. Reopen the problem and review the diff."
                    )
                if current["digest"] == candidate_digest:
                    return current
                if storage.mode() != "local":
                    dsl_bytes = self._dsl_bytes(cur, editor_id, current["digest"])
                    if dsl_bytes is not None:
                        bank_objects.write(raw, dsl_bytes)
                    elif storage.mode() == "b2":
                        raise storage.StorageError("Bank payload unavailable")
                cur.execute(
                    "SELECT coalesce(max(revision), 0) AS max_rev FROM problem_bank.revisions WHERE editor_id = %s",
                    (editor_id,),
                )
                new_revision = int(cur.fetchone()["max_rev"]) + 1
                cur.execute(
                    """
                    INSERT INTO problem_bank.revisions
                        (editor_id, revision, previous_revision, digest, artifacts, patches, actor, reason)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                    """,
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
                cur.execute(
                    "UPDATE problem_bank.problems SET current_revision = %s WHERE editor_id = %s",
                    (new_revision, editor_id),
                )
                self._prune_revisions(cur, editor_id)
                return self.get(editor_id, cur=cur)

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
        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                if new_identity_only:
                    cur.execute("SELECT pg_advisory_xact_lock(1937012071, hashtext(%s))", (language + "/" + problem_id,))
                    cur.execute(
                        "SELECT 1 FROM problem_bank.problems WHERE language=%s AND problem_id=%s "
                        "UNION ALL SELECT 1 FROM problem_bank.source_files WHERE path=%s",
                        (language, problem_id, source_path),
                    )
                    if cur.fetchone():
                        raise Conflict(f"Existing problem or source: {problem_id}")
                cur.execute(
                    "SELECT 1 FROM problem_bank.problems WHERE editor_id = %s OR source_path = %s",
                    (editor_id, source_path),
                )
                if cur.fetchone():
                    raise Conflict(f"Problem already exists: {editor_id}")
                if storage.mode() != "local":
                    bank_objects.write(raw, dsl_bytes)
                cur.execute(
                    """
                    INSERT INTO problem_bank.problems
                        (editor_id, problem_id, language, source_path, title, problem_type, current_revision)
                    VALUES (%s, %s, %s, %s, %s, %s, 1)
                    """,
                    (editor_id, problem_id, language, source_path, title, problem_type),
                )
                cur.execute(
                    """
                    INSERT INTO problem_bank.revisions
                        (editor_id, revision, previous_revision, digest, artifacts, patches, actor, reason)
                    VALUES (%s, 1, NULL, %s, %s, %s, %s, %s)
                    """,
                    (editor_id, candidate_digest, raw, encode([]), actor, reason),
                )
                cur.execute(
                    """
                    INSERT INTO problem_bank.source_files (path, digest, encoding, bytes)
                    VALUES (%s, %s, %s, %s)
                    """ + ("" if new_identity_only else """
                    ON CONFLICT (path) DO UPDATE
                        SET digest = excluded.digest, encoding = excluded.encoding, bytes = excluded.bytes
                    """),
                    (source_path, dsl_digest, "utf-8", dsl_bytes),
                )
                cur.execute(
                    """
                    INSERT INTO problem_bank.problem_files (editor_id, path)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    (editor_id, source_path),
                )
                if uk_draft:
                    from .studio_locales import attach_uk
                    attach_uk(conn, uk_draft, postgres=True)
                return self.get(editor_id, cur=cur)

    def verify(self) -> dict[str, int]:
        with self.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT path, digest, bytes FROM problem_bank.source_files")
                source_count = 0
                for row in cur.fetchall():
                    raw = bytes(row["bytes"]) if isinstance(row["bytes"], memoryview) else row["bytes"]
                    if digest(raw) != row["digest"]:
                        raise ValueError(f"Source hash mismatch: {row['path']}")
                    source_count += 1
                cur.execute("SELECT editor_id, revision, digest, artifacts FROM problem_bank.revisions")
                rev_count = 0
                for row in cur.fetchall():
                    if digest(row["artifacts"].encode()) != row["digest"]:
                        raise ValueError(f"Revision hash mismatch: {row['editor_id']} #{row['revision']}")
                    rev_count += 1
                cur.execute("SELECT count(*) AS cnt FROM problem_bank.problems")
                prob_count = int(cur.fetchone()["cnt"])
                return {
                    "problems": prob_count,
                    "revisions": rev_count,
                    "source_files": source_count,
                }

    def import_from_sqlite(self, sqlite_path: Path) -> dict[str, int]:
        """Migrate active problems, revisions, active source files, and assets from SQLite."""
        import sqlite3

        self.ensure_schema()
        src = sqlite3.connect(sqlite_path)
        src.row_factory = sqlite3.Row
        try:
            problems = src.execute(
                "SELECT editor_id, problem_id, language, source_path, title, problem_type, current_revision FROM problems ORDER BY editor_id"
            ).fetchall()
            revisions = src.execute(
                "SELECT editor_id, revision, previous_revision, digest, artifacts, patches, actor, reason, created_at FROM revisions ORDER BY editor_id, revision"
            ).fetchall()
            # Only migrate source files actively linked via problem_files (exclude unused storage archives).
            source_files = src.execute(
                """
                SELECT DISTINCT f.path, f.digest, f.encoding, f.bytes
                FROM source_files f
                JOIN problem_files pf USING (path)
                ORDER BY f.path
                """
            ).fetchall()
            problem_files = src.execute(
                "SELECT editor_id, path FROM problem_files ORDER BY editor_id, path"
            ).fetchall()
            assets = src.execute(
                "SELECT editor_id, path, digest, mime FROM assets ORDER BY editor_id, path"
            ).fetchall()
        finally:
            src.close()

        with self.connection(write=True) as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    """
                    INSERT INTO problem_bank.problems
                        (editor_id, problem_id, language, source_path, title, problem_type, current_revision)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (editor_id) DO UPDATE SET
                        problem_id = excluded.problem_id,
                        language = excluded.language,
                        source_path = excluded.source_path,
                        title = excluded.title,
                        problem_type = excluded.problem_type,
                        current_revision = excluded.current_revision
                    """,
                    [
                        (
                            r["editor_id"],
                            r["problem_id"],
                            r["language"],
                            r["source_path"],
                            r["title"],
                            r["problem_type"],
                            r["current_revision"],
                        )
                        for r in problems
                    ],
                )
                cur.executemany(
                    """
                    INSERT INTO problem_bank.revisions
                        (editor_id, revision, previous_revision, digest, artifacts, patches, actor, reason, created_at)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (editor_id, revision) DO NOTHING
                    """,
                    [
                        (
                            r["editor_id"],
                            r["revision"],
                            r["previous_revision"],
                            r["digest"],
                            r["artifacts"],
                            r["patches"],
                            r["actor"],
                            r["reason"],
                            r["created_at"],
                        )
                        for r in revisions
                    ],
                )
                cur.executemany(
                    """
                    INSERT INTO problem_bank.source_files (path, digest, encoding, bytes)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (path) DO UPDATE SET
                        digest = excluded.digest,
                        encoding = excluded.encoding,
                        bytes = excluded.bytes
                    """,
                    [(r["path"], r["digest"], r["encoding"], r["bytes"]) for r in source_files],
                )
                cur.executemany(
                    """
                    INSERT INTO problem_bank.problem_files (editor_id, path)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    [(r["editor_id"], r["path"]) for r in problem_files],
                )
                cur.executemany(
                    """
                    INSERT INTO problem_bank.assets (editor_id, path, digest, mime)
                    VALUES (%s, %s, %s, %s)
                    ON CONFLICT (editor_id, path) DO UPDATE SET
                        digest = excluded.digest,
                        mime = excluded.mime
                    """,
                    [(r["editor_id"], r["path"], r["digest"], r["mime"]) for r in assets],
                )
        return self.verify()
