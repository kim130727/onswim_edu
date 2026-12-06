from __future__ import annotations

from pathlib import Path

import pytest
from rest_framework.test import APIClient

from modu_math_web.settings import build_database_config


def test_build_database_config_sqlite_default(tmp_path: Path) -> None:
    sqlite_path = tmp_path / "db.sqlite3"
    cfg = build_database_config(None, default_sqlite_path=sqlite_path)
    assert cfg["ENGINE"] == "django.db.backends.sqlite3"
    assert cfg["CONN_MAX_AGE"] == 0
    assert cfg.get("DISABLE_SERVER_SIDE_CURSORS") is False


def test_build_database_config_supabase_session_pooler(tmp_path: Path) -> None:
    url = "postgresql://postgres.abcdef:secret@aws-0-ap-northeast-2.pooler.supabase.com:5432/postgres"
    cfg = build_database_config(url, default_sqlite_path=tmp_path / "db.sqlite3")
    assert cfg["ENGINE"] == "django.db.backends.postgresql"
    assert cfg["OPTIONS"]["sslmode"] == "require"
    assert cfg["CONN_MAX_AGE"] == 60
    assert cfg["CONN_HEALTH_CHECKS"] is True
    assert cfg.get("DISABLE_SERVER_SIDE_CURSORS") is False


def test_build_database_config_supabase_transaction_pooler(tmp_path: Path) -> None:
    url = "postgresql://postgres.abcdef:secret@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres"
    cfg = build_database_config(url, default_sqlite_path=tmp_path / "db.sqlite3")
    assert cfg["ENGINE"] == "django.db.backends.postgresql"
    assert cfg["OPTIONS"]["sslmode"] == "require"
    assert cfg["CONN_MAX_AGE"] == 0
    assert cfg["CONN_HEALTH_CHECKS"] is False
    assert cfg["DISABLE_SERVER_SIDE_CURSORS"] is True


@pytest.mark.django_db
def test_health_check_endpoint_returns_ok() -> None:
    client = APIClient()
    response = client.get("/api/v1/health/")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["database"] in {"sqlite", "postgresql"}
