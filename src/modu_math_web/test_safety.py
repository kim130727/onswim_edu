"""Keep automated tests away from remote databases and object storage.

Tests must never reach the production Supabase/PostgreSQL cluster or the
Backblaze B2 buckets. While pytest is running, settings skip the repository
`.env` file (which usually holds real connection strings) and this guard
rejects any remaining non-local database URL or non-local storage backend.
"""

from __future__ import annotations

import os
import sys
from urllib.parse import urlsplit

LOCAL_DATABASE_HOSTS = frozenset({"", "localhost", "127.0.0.1", "::1", "db", "postgres"})
LOCAL_STORAGE_BACKENDS = frozenset({"", "local"})
DATABASE_URL_VARIABLES = (
    "DATABASE_URL",
    "PROBLEM_BANK_DATABASE_URL",
    "REVIEW_DATABASE_URL",
    "MODU_STUDIO_POSTGRES_URL",
)


def running_tests() -> bool:
    return "pytest" in sys.modules or os.environ.get("MODU_TESTING") == "1"


def database_host(url: str) -> str:
    if url.lower().startswith("sqlite:"):
        return ""
    return (urlsplit(url).hostname or "").lower()


def remote_test_resources(environ: dict[str, str] | os._Environ[str] = os.environ) -> list[str]:
    problems = []
    for name in DATABASE_URL_VARIABLES:
        url = environ.get(name, "").strip()
        if url and database_host(url) not in LOCAL_DATABASE_HOSTS:
            problems.append(f"{name} points to a remote host ({database_host(url)})")
    backend = environ.get("STORAGE_BACKEND", "").strip().lower()
    if backend not in LOCAL_STORAGE_BACKENDS:
        problems.append(f"STORAGE_BACKEND={backend} (tests require 'local')")
    return problems


def assert_local_test_resources() -> None:
    problems = remote_test_resources()
    if problems:
        raise RuntimeError(
            "Refusing to run tests against remote resources: "
            + "; ".join(problems)
            + ". Unset these variables or point them at a local database."
        )
