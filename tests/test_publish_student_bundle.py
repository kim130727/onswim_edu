from __future__ import annotations

import json
from pathlib import Path

import pytest

from scripts.publish_student_bundle import (
    assert_no_forbidden_keys,
    build_entry_from_learning_row,
    build_public_problem_entry,
    push_bundle_to_b2,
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


def test_push_bundle_to_b2_uploads_sanitized_public_objects_only(tmp_path: Path):
    from modu_math_web.problem_bank.object_storage import MockStorageAdapter

    entry = build_public_problem_entry(SAMPLE_DRAFT, language="ko")
    write_bundle([entry], tmp_path, language="ko")
    storage = MockStorageAdapter()

    keys = push_bundle_to_b2(tmp_path, [entry], language="ko", storage=storage, prefix="student-public")
    expected_problem_key = f"student-public/problems/{entry['numeric_id']}.json"
    assert expected_problem_key in keys
    assert "student-public/catalog-ko.json" in keys
    assert "student-public/manifest.json" in keys

    uploaded_problem = json.loads(storage.get(expected_problem_key).decode("utf-8"))
    assert_no_forbidden_keys(uploaded_problem)
    assert uploaded_problem["revision"] == entry["revision"]
    assert "renderer_data" in uploaded_problem


def test_build_entry_from_learning_row_preserves_id_and_strips_answers():
    row = {
        "id": 343,
        "problem_id": "S3_초등_4_007866",
        "language": "ko",
        "grade": 4,
        "problem_type": "ox_choice",
        "catalog_data": {"title": "삼각형 판별", "category": "도형"},
        "renderer_data": {"width": 860, "height": 460, "elements": []},
        "layout_data": {"slots": []},
        "semantic_data": {"prompt": "맞으면 ○, 틀리면 ×를 고르세요.", "answer": {"value": "○"}},
        "solvable_data": {"problem_type": "ox_choice", "target": {"type": "ox_choice"}},
        "answer": {
            "value": "○",
            "choices": [{"id": "choice.O", "label": "○", "is_correct": True}, {"id": "choice.X", "label": "×"}],
            "answer_key": [{"blank_id": "slot.choices", "value": "○"}],
        },
    }
    entry = build_entry_from_learning_row(row)
    assert entry["numeric_id"] == 343
    assert entry["grade"] == "4"
    assert entry["answer_spec"]["value"] == "○"
    assert_no_forbidden_keys(entry["public_content"])
    assert "renderer_data" in entry["public_content"]
    assert all("is_correct" not in c for c in entry["public_content"]["choices"])
