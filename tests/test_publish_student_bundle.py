from __future__ import annotations

import json
from pathlib import Path

import pytest

from scripts.publish_student_bundle import (
    assert_no_forbidden_keys,
    build_public_problem_entry,
    write_bundle,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
SAMPLE_DRAFT = REPO_ROOT / "examples" / "problems" / "drafts" / "offline" / "S3_초등_5_002860"
MIGRATION_SQL = REPO_ROOT / "supabase" / "migrations" / "202612310001_student_practice_core.sql"


def test_build_public_problem_entry_strips_answers_and_extracts_private_key(tmp_path: Path):
    entry = build_public_problem_entry(SAMPLE_DRAFT, language="ko")
    assert entry["problem_id"] == "S3_초등_5_002860"
    assert entry["grade"] == "5"
    assert entry["numeric_id"] > 0
    assert entry["revision"].startswith("offline:")
    assert len(entry["content_sha256"]) == 64

    # Private answer spec preserved for server-side grading
    assert entry["answer_spec"]["value"] == "시우, 예지"

    # Public payload must contain zero forbidden answer keys
    assert_no_forbidden_keys(entry["public_content"])

    manifest = write_bundle([entry], tmp_path, language="ko")
    assert manifest["count"] == 1
    public_file = tmp_path / "problems" / f"{entry['numeric_id']}.json"
    assert public_file.exists()
    loaded = json.loads(public_file.read_text(encoding="utf-8"))
    assert_no_forbidden_keys(loaded)
    assert loaded["revision"] == entry["revision"]

    catalog = json.loads((tmp_path / "catalog-ko.json").read_text(encoding="utf-8"))
    assert catalog["grades"][0]["grade"] == "5"
    assert catalog["grades"][0]["count"] == 1


def test_assert_no_forbidden_keys_rejects_leaked_answer():
    with pytest.raises(ValueError, match="Forbidden key"):
        assert_no_forbidden_keys({"id": 1, "nested": {"_answer": {"value": "5"}}})
    with pytest.raises(ValueError, match="Forbidden key"):
        assert_no_forbidden_keys({"id": 1, "choices": [{"id": "c1", "answer_key": []}]})


def test_student_practice_migration_enforces_rls_on_private_answer_keys():
    sql = MIGRATION_SQL.read_text(encoding="utf-8").lower()
    assert "alter table public.problem_answer_keys enable row level security;" in sql
    assert "revoke all on public.problem_answer_keys from public, anon, authenticated;" in sql
    assert "alter table public.student_practice_attempts enable row level security;" in sql
    assert "create policy student_practice_attempts_select_own" in sql
