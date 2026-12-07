"""Server connection to the separate review database."""

import os
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row


class ReviewStoreUnavailable(Exception):
    pass


@contextmanager
def review_store():
    database_url = os.environ.get("REVIEW_DATABASE_URL")
    if not database_url:
        raise ReviewStoreUnavailable("REVIEW_DATABASE_URL is not configured")
    try:
        with psycopg.connect(database_url, row_factory=dict_row, connect_timeout=5) as connection:
            with connection.cursor() as cursor:
                cursor.execute("set local statement_timeout = '5000'")
                yield cursor
    except psycopg.Error as exc:
        raise ReviewStoreUnavailable("Review storage is unavailable") from exc


LATEST_BUILD = "select id from public.review_builds order by registered_at desc, id desc limit 1"
