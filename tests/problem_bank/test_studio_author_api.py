from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from modu_math_web.problem_bank.editor_core import compile_author_spec
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


def _pattern_block_spec() -> dict:
    return {
        "title": "모양 조각으로 다각형 만들기 (O/X)",
        "prompt": "모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
        "problem_type": "ox_choice",
        "canvas": {"width": 900, "height": 620},
        "slots": [
            {
                "id": "slot.question",
                "kind": "text_box",
                "text": "모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
                "semantic_role": "question",
                "x": 40,
                "y": 24,
                "width": 820,
                "height": 68,
                "font_size": 24,
                "line_height": 1.35,
            },
            {
                "id": "slot.pieces_box",
                "kind": "rect",
                "x": 40,
                "y": 110,
                "width": 820,
                "height": 132,
                "rx": 10,
                "ry": 10,
                "fill": "#FFFFFF",
                "stroke": "#F59E0B",
                "stroke_width": 2.0,
            },
            {
                "id": "slot.piece_ga",
                "kind": "polygon",
                "points": [[74, 176], [96, 138], [140, 138], [162, 176], [140, 214], [96, 214]],
                "fill": "#FDE047",
                "stroke": "#A16207",
                "stroke_width": 1.6,
            },
            {
                "id": "slot.label_ga",
                "kind": "text",
                "text": "가",
                "x": 118,
                "y": 183,
                "font_size": 20,
                "align": "center",
                "anchor": "middle",
                "fill": "#1E293B",
            },
            {
                "id": "slot.target_area",
                "kind": "rect",
                "x": 220,
                "y": 260,
                "width": 460,
                "height": 240,
                "fill": "none",
                "stroke": "none",
            },
            {
                "id": "slot.target_silhouette",
                "kind": "polygon",
                "points": [[320, 382], [414, 328], [441, 281], [495, 281], [468, 328], [515, 355], [562, 328], [562, 436], [515, 409], [468, 436], [495, 483], [441, 483], [414, 436]],
                "fill": "#FFFFFF",
                "stroke": "#1E293B",
                "stroke_width": 2.2,
            },
            {
                "id": "slot.choices",
                "kind": "choice",
                "choices": ["○", "×"],
                "answer_key": ["○"],
                "multiple_select": False,
            },
        ],
        "answer": {
            "value": "○",
            "choices": [
                {"id": "choice.O", "label": "○", "text": "○"},
                {"id": "choice.X", "label": "×", "text": "×"},
            ],
            "answer_key": [{"blank_id": "slot.choices", "value": "○", "unit": ""}],
        },
    }


def test_compile_author_spec_builds_valid_artifacts_and_svg():
    artifacts = compile_author_spec("S3_초등_4_007866", _pattern_block_spec())
    assert artifacts["layout"]["problem_id"] == "S3_초등_4_007866"
    assert len(artifacts["layout"]["slots"]) == 7
    assert "<svg" in artifacts["svg"]
    assert "<polygon" in artifacts["svg"]
    assert artifacts["semantic"]["answer"]["value"] == "○"
    assert artifacts["solvable"]["target"]["type"] == "multiple_choice"


@pytest.mark.django_db
def test_studio_author_draft_endpoint_saves_draft_and_enforces_version(tmp_path, monkeypatch):
    User = get_user_model()
    admin = User.objects.create_superuser("studio_author_admin", "admin@example.com", "pass1234")
    client = APIClient()
    client.force_authenticate(user=admin)

    store = StudioRevisionStore(tmp_path / "studio.sqlite", initialize=True)
    editor_id = "ko/drafts/S3_초등_4_007866.dsl.py"
    baseline = compile_author_spec("S3_초등_4_007866", _pattern_block_spec())
    store.seed_approved(editor_id, baseline, actor="seed", reason="initial")

    from modu_math_web.editor.studio_views import StudioSource

    monkeypatch.setattr("modu_math_web.editor.studio_views._store", lambda hosted=True: store)
    monkeypatch.setattr(
        "modu_math_web.editor.studio_views._workflow_source",
        lambda request, eid, edit=True: (
            editor_id,
            StudioSource(path=editor_id, problem_id="S3_초등_4_007866", language="ko", publication=None),
            True,
        ),
    )
    monkeypatch.setattr("modu_math_web.editor.studio_views._can_write_draft", lambda request, pub: None)
    monkeypatch.setattr("modu_math_web.editor.studio_views._ensure_hosted_baseline", lambda s, eid: None)

    res = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"spec": _pattern_block_spec()},
        format="json",
    )
    assert res.status_code == 200
    assert res.data["editor_id"] == editor_id
    assert res.data["slot_count"] == 7
    assert isinstance(res.data["version"], str) and len(res.data["version"]) == 32
    assert "auto_score" in res.data["draft_score"]

    # Stale expected_version returns 409 Conflict
    conflict = client.post(
        f"/api/editor/studio/problems/{editor_id}/author/",
        {"expected_version": "0" * 32, "spec": _pattern_block_spec()},
        format="json",
    )
    assert conflict.status_code == 409
