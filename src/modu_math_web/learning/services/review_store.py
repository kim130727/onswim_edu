"""Server connection to the separate review database."""

import os
import threading
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row


class ReviewStoreUnavailable(Exception):
    pass


_thread_local = threading.local()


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
    conn = psycopg.connect(database_url, row_factory=dict_row, connect_timeout=5)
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
    try:
        connection = _get_connection(database_url)
        try:
            with connection.cursor() as cursor:
                cursor.execute("set local statement_timeout = '5000'")
                yield cursor
            connection.commit()
        except psycopg.OperationalError:
            _discard_connection()
            raise
        except Exception:
            try:
                connection.rollback()
            except Exception:
                _discard_connection()
            raise
    except psycopg.Error as exc:
        _discard_connection()
        raise ReviewStoreUnavailable("Review storage is unavailable") from exc


LATEST_BUILD = "select id from public.review_builds order by registered_at desc, id desc limit 1"
