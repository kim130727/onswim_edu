"""Server connection to the separate review database."""

import os
import threading
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row


class ReviewStoreUnavailable(Exception):
    pass


_thread_local = threading.local()


@contextmanager
def review_read_mode(enabled: bool):
    prev = getattr(_thread_local, "review_read_only", False)
    _thread_local.review_read_only = enabled
    try:
        yield
    finally:
        _thread_local.review_read_only = prev


def _get_connection(database_url: str):
    cached = getattr(_thread_local, "review_conn", None)
    cached_key = getattr(_thread_local, "review_conn_key", None)
    key = (database_url, psycopg.connect)
    if cached is not None and cached_key == key and not cached.closed:
        return cached
    if cached is not None and not cached.closed:
        try:
            cached.close()
        except Exception:
            pass
    conn = psycopg.connect(database_url, row_factory=dict_row, connect_timeout=5, autocommit=True)
    try:
        conn.execute("set statement_timeout = '5000'")
    except Exception:
        conn.close()
        raise
    _thread_local.review_conn = conn
    _thread_local.review_conn_key = key
    return conn


def _discard_connection():
    cached = getattr(_thread_local, "review_conn", None)
    _thread_local.review_conn = None
    _thread_local.review_conn_key = None
    if cached is not None and not cached.closed:
        try:
            cached.close()
        except Exception:
            pass


@contextmanager
def review_store():
    database_url = os.environ.get("REVIEW_DATABASE_URL")
    if not database_url:
        raise ReviewStoreUnavailable("REVIEW_DATABASE_URL is not configured")
    read_only_mode = bool(getattr(_thread_local, "review_read_only", False))
    try:
        connection = _get_connection(database_url)
        try:
            if hasattr(connection, "autocommit"):
                target_autocommit = read_only_mode
                if connection.autocommit != target_autocommit:
                    connection.autocommit = target_autocommit
            if not read_only_mode:
                connection.execute("set local statement_timeout = '5000'")
        except psycopg.OperationalError:
            _discard_connection()
            connection = _get_connection(database_url)
            if hasattr(connection, "autocommit"):
                target_autocommit = read_only_mode
                if connection.autocommit != target_autocommit:
                    connection.autocommit = target_autocommit
        try:
            with connection.cursor() as cursor:
                if not read_only_mode:
                    cursor.execute("set local statement_timeout = '5000'")
                yield cursor
            if not read_only_mode and not getattr(connection, "autocommit", False):
                connection.commit()
        except psycopg.OperationalError:
            _discard_connection()
            raise
        except Exception:
            try:
                if not connection.closed and not getattr(connection, "autocommit", False):
                    connection.rollback()
            except Exception:
                _discard_connection()
            raise
    except psycopg.Error as exc:
        _discard_connection()
        raise ReviewStoreUnavailable("Review storage is unavailable") from exc


LATEST_BUILD = "select id from public.review_builds order by registered_at desc, id desc limit 1"
