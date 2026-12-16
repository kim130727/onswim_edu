from __future__ import annotations

import os

from modu_math_web.test_safety import remote_test_resources, running_tests


def test_pytest_run_is_detected():
    assert running_tests()


def test_local_resources_are_allowed():
    assert remote_test_resources({}) == []
    assert remote_test_resources({
        "DATABASE_URL": "postgresql://u:p@localhost:5432/modu_math",
        "PROBLEM_BANK_DATABASE_URL": "sqlite:///tmp/bank.sqlite3",
        "REVIEW_DATABASE_URL": "postgresql://u:p@db:5432/review",
        "STORAGE_BACKEND": "local",
    }) == []


def test_remote_database_and_storage_are_rejected():
    problems = remote_test_resources({
        "DATABASE_URL": "postgresql://u:p@aws-0-ap-southeast-2.pooler.supabase.com:6543/postgres",
        "STORAGE_BACKEND": "hybrid",
    })
    assert len(problems) == 2
    assert "DATABASE_URL" in problems[0]
    assert "STORAGE_BACKEND" in problems[1]


def test_current_test_settings_are_local():
    from django.conf import settings

    assert remote_test_resources(os.environ) == []
    assert settings.DATABASES["default"]["ENGINE"].endswith(("sqlite3", "postgresql"))
