"""PostgreSQL adapter for the Studio revision workflow."""

from contextlib import contextmanager
import os
import threading

import psycopg
from psycopg import IsolationLevel
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row

from .studio_revisions import StudioRevisionStore

_LOCAL_HOSTS = {"localhost": "127.0.0.1", "127.0.0.1": "127.0.0.1", "::1": "::1"}
_REVISIONS_LOCK = 1937012068
_PROBLEM_LOCK = 1937012069
_STUDIO_SCHEMA_CACHE_LOCK = threading.Lock()
_STUDIO_SCHEMA_CACHE: dict[tuple[str, bool], int] = {}
_STUDIO_THREAD_LOCAL = threading.local()


def is_local_studio_database(connection):
    if connection.vendor == "sqlite":
        return True
    options = connection.settings_dict.get("OPTIONS", {})
    return (
        connection.vendor == "postgresql"
        and connection.settings_dict.get("HOST") in _LOCAL_HOSTS
        and not {"service", "hostaddr", "host", "dbname"}.intersection(options)
        and not (os.environ.get("PGHOSTADDR") or os.environ.get("PGSERVICE"))
    )


class _StudioConnection:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, statement, params=()):
        return self.connection.execute(statement.replace("?", "%s"), params)

    def executemany(self, statement, params):
        with self.connection.cursor() as cursor:
            cursor.executemany(statement.replace("?", "%s"), params)


class PostgresStudioRevisionStore(StudioRevisionStore):
    _payload_size = "octet_length(payload)"
    _snapshot_size = "octet_length(snapshot)"
    def __init__(self, conninfo, *, initialize=False, hosted=False):
        options = conninfo_to_dict(conninfo)
        host = options.get("host", "")
        named_host = options.get("dbname") and host and not {"hostaddr", "service"}.intersection(options)
        if hosted:
            if not named_host:
                raise ValueError("Hosted Studio PostgreSQL requires an explicitly named database and host.")
            if options.get("sslmode") not in {"require", "verify-ca", "verify-full"}:
                raise ValueError("Hosted Studio PostgreSQL requires TLS.")
        elif not named_host or host not in _LOCAL_HOSTS:
            raise ValueError("Studio PostgreSQL pilot requires an explicitly named loopback database.")
        self._conninfo = conninfo
        self._connection_options = {} if hosted else {"hostaddr": _LOCAL_HOSTS[host]}
        cache_key = (self._conninfo, hosted)
        if initialize:
            self._initialize()
            with _STUDIO_SCHEMA_CACHE_LOCK:
                _STUDIO_SCHEMA_CACHE.pop(cache_key, None)
        cached_version = None
        if not initialize:
            with _STUDIO_SCHEMA_CACHE_LOCK:
                cached_version = _STUDIO_SCHEMA_CACHE.get(cache_key)
        if cached_version is not None:
            self._has_scores_table = cached_version >= 3
            return
        with self._connection() as db:
            exists = db.execute("SELECT to_regclass('onswim_studio.schema_version') AS marker").fetchone()
            if not exists["marker"]:
                raise ValueError("Initialize the local Studio PostgreSQL schema first.")
            version = db.execute("SELECT version FROM schema_version").fetchone()
            if not version or version["version"] not in (2, 3):
                raise ValueError("Unsupported Studio PostgreSQL schema version.")
            current_version = version["version"]
        self._has_scores_table = current_version >= 3
        if current_version == 2:
            try:
                self._upgrade_v2_to_v3()
                current_version = 3
                self._has_scores_table = True
            except psycopg.Error:
                self._has_scores_table = False
        with _STUDIO_SCHEMA_CACHE_LOCK:
            _STUDIO_SCHEMA_CACHE[cache_key] = current_version

    def _open(self, *, autocommit=False):
        conn = psycopg.connect(
            self._conninfo,
            **self._connection_options,
            row_factory=dict_row,
            connect_timeout=5,
            autocommit=autocommit,
        )
        if autocommit:
            try:
                conn.execute("SET search_path TO onswim_studio, pg_catalog")
                conn.execute("SET lock_timeout TO '4s'")
            except Exception:
                conn.close()
                raise
        return conn

    def _upgrade_v2_to_v3(self):
        with self._open() as db:
            db.execute("SELECT pg_advisory_xact_lock(%s, 0)", (_REVISIONS_LOCK,))
            db.execute("SET LOCAL search_path TO onswim_studio, pg_catalog")
            row = db.execute("SELECT version FROM schema_version").fetchone()
            if row and row["version"] == 2:
                db.execute("""
                    CREATE TABLE IF NOT EXISTS studio_revision_scores (
                        revision_id bigint PRIMARY KEY REFERENCES studio_revisions(id) ON DELETE CASCADE,
                        auto_score integer NOT NULL CHECK (auto_score BETWEEN 0 AND 100),
                        auto_breakdown text NOT NULL DEFAULT '{}',
                        human_score integer CHECK (human_score BETWEEN 0 AND 100),
                        human_rubric text,
                        issue_tags text NOT NULL DEFAULT '[]',
                        actor_type text NOT NULL DEFAULT 'human' CHECK (actor_type IN ('human', 'mcp')),
                        review_ref_id bigint,
                        scored_at timestamptz NOT NULL DEFAULT clock_timestamp()
                    );
                    CREATE INDEX IF NOT EXISTS studio_revision_scores_actor ON studio_revision_scores(actor_type, auto_score);
                    ALTER TABLE schema_version DROP CONSTRAINT IF EXISTS schema_version_version_check;
                    ALTER TABLE schema_version ADD CONSTRAINT schema_version_version_check CHECK (version = 3);
                    UPDATE schema_version SET version = 3;
                """)

    def _initialize(self):
        with self._open() as db:
            db.execute("SELECT pg_advisory_xact_lock(%s, 0)", (_REVISIONS_LOCK,))
            marker = db.execute("SELECT to_regclass('onswim_studio.schema_version') AS marker").fetchone()
            if not marker["marker"]:
                db.execute(self._schema("schema_studio_pg.sql"))
                return
        self._upgrade_v2_to_v3()

    def _borrow_connection(self):
        key = (self._conninfo, tuple(sorted(self._connection_options.items())), psycopg.connect)
        in_use = getattr(_STUDIO_THREAD_LOCAL, "in_use", False)
        cached = getattr(_STUDIO_THREAD_LOCAL, "conn", None)
        cached_key = getattr(_STUDIO_THREAD_LOCAL, "conn_key", None)
        if not in_use and cached is not None and cached_key == key and not cached.closed:
            _STUDIO_THREAD_LOCAL.in_use = True
            return cached, True
        if not in_use and cached is not None and not cached.closed:
            try:
                cached.close()
            except Exception:
                pass
            _STUDIO_THREAD_LOCAL.conn = None
            _STUDIO_THREAD_LOCAL.conn_key = None
        conn = self._open(autocommit=True)
        if not in_use:
            _STUDIO_THREAD_LOCAL.conn = conn
            _STUDIO_THREAD_LOCAL.conn_key = key
            _STUDIO_THREAD_LOCAL.in_use = True
            return conn, True
        return conn, False

    @staticmethod
    def _discard_cached_connection():
        cached = getattr(_STUDIO_THREAD_LOCAL, "conn", None)
        _STUDIO_THREAD_LOCAL.conn = None
        _STUDIO_THREAD_LOCAL.conn_key = None
        if cached is not None and not cached.closed:
            try:
                cached.close()
            except Exception:
                pass

    @contextmanager
    def _connection(self, *, write=False, problem_keys=(), global_write=False):
        connection, is_cached = self._borrow_connection()
        use_autocommit_read = not write and not problem_keys and not global_write
        try:
            if use_autocommit_read:
                if hasattr(connection, "autocommit") and not connection.autocommit:
                    connection.autocommit = True
            else:
                if hasattr(connection, "autocommit") and connection.autocommit:
                    connection.autocommit = False
                connection.isolation_level = IsolationLevel.READ_COMMITTED if write else IsolationLevel.REPEATABLE_READ
                connection.read_only = not write
                connection.execute("SET LOCAL search_path TO onswim_studio, pg_catalog")
                connection.execute("SET LOCAL lock_timeout TO '4s'")
                if global_write:
                    connection.execute("SELECT pg_advisory_xact_lock(%s, 0)", (_REVISIONS_LOCK,))
                elif write:
                    connection.execute("SELECT pg_advisory_xact_lock_shared(%s, 0)", (_REVISIONS_LOCK,))
                for key in sorted(set(problem_keys)):
                    connection.execute(
                        "SELECT pg_advisory_xact_lock(%s, hashtext(%s))", (_PROBLEM_LOCK, key),
                    )
            yield _StudioConnection(connection)
            if not use_autocommit_read:
                if write:
                    connection.commit()
                else:
                    connection.rollback()
        except psycopg.OperationalError:
            if is_cached:
                self._discard_cached_connection()
            else:
                try:
                    connection.close()
                except Exception:
                    pass
            raise
        except Exception:
            try:
                if not connection.closed and not getattr(connection, "autocommit", False):
                    connection.rollback()
            except Exception:
                if is_cached:
                    self._discard_cached_connection()
            raise
        finally:
            if is_cached:
                _STUDIO_THREAD_LOCAL.in_use = False
            elif not connection.closed:
                try:
                    connection.close()
                except Exception:
                    pass

    @staticmethod
    def _queue_scope(editor_ids):
        if editor_ids is None:
            return "", ()
        return "AND r.editor_id = ANY(?::text[])", (editor_ids,)
