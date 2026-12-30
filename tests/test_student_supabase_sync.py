from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

from modu_math_web.learning.services.student_supabase_sync import (
    assert_no_forbidden_keys,
    is_sync_enabled,
    sync_problem_to_student_supabase,
)
from modu_math_web.problem_bank.object_storage import MockStorageAdapter


def _fake_problem():
    return SimpleNamespace(
        pk=343,
        problem_id="S3_초등_4_007866",
        language="ko",
        grade=4,
        problem_type="ox_choice",
        catalog_data={"title": "삼각형 판별", "category": "도형"},
        renderer_data={"width": 860, "height": 460, "elements": []},
        layout_data={"slots": []},
        semantic_data={"prompt": "맞으면 ○, 틀리면 ×를 고르세요.", "answer": {"value": "○"}},
        solvable_data={"problem_type": "ox_choice", "target": {"type": "ox_choice"}},
        answer={
            "value": "○",
            "choices": [
                {"id": "choice.O", "label": "○", "is_correct": True},
                {"id": "choice.X", "label": "×"},
            ],
            "answer_key": [{"blank_id": "slot.choices", "value": "○"}],
        },
    )


def test_sync_problem_uploads_sanitized_json_to_b2_and_upserts_supabase(tmp_path: Path):
    calls: list[tuple[str, str, object]] = []

    def fake_request(method, path_and_query, body, extra_headers):
        calls.append((method, path_and_query, body))

    storage = MockStorageAdapter()
    result = sync_problem_to_student_supabase(
        _fake_problem(),
        is_public=True,
        storage=storage,
        request_fn=fake_request,
        static_dir=tmp_path,
        b2_prefix="student-public",
    )

    assert result["action"] == "synced"
    assert result["numeric_id"] == 343
    assert result["b2_key"] == "student-public/problems/343.json"

    # B2 & static file contain sanitized public JSON with zero answer leaks
    b2_payload = json.loads(storage.get("student-public/problems/343.json").decode("utf-8"))
    assert_no_forbidden_keys(b2_payload)
    assert "renderer_data" in b2_payload
    assert all("is_correct" not in c for c in b2_payload["choices"])
    assert (tmp_path / "problems" / "343.json").exists()

    # Supabase receives published_problems metadata + private problem_answer_keys
    assert len(calls) == 2
    assert calls[0][0] == "POST"
    assert calls[0][1].startswith("published_problems?")
    assert calls[0][2][0]["is_active"] is True
    assert calls[1][0] == "POST"
    assert calls[1][1].startswith("problem_answer_keys?")
    assert calls[1][2][0]["answer_spec"]["value"] == "○"


def test_sync_problem_deactivates_when_unpublished():
    calls: list[tuple[str, str, object]] = []

    def fake_request(method, path_and_query, body, extra_headers):
        calls.append((method, path_and_query, body))

    storage = MockStorageAdapter()
    result = sync_problem_to_student_supabase(
        _fake_problem(),
        is_public=False,
        storage=storage,
        request_fn=fake_request,
    )

    assert result == {"action": "deactivated", "numeric_id": 343}
    assert storage.data == {}
    assert calls == [("PATCH", "published_problems?numeric_id=eq.343", {"is_active": False})]


def test_sync_is_disabled_under_pytest(monkeypatch):
    monkeypatch.setenv("STUDENT_SUPABASE_SYNC_ENABLED", "true")
    # PYTEST_CURRENT_TEST is set by pytest, guaranteeing tests never write remotely.
    assert is_sync_enabled() is False
