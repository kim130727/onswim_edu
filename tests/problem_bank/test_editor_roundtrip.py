"""Comprehensive round-trip tests for Problem Bank web editor saves.

Covers all editor tool patch formats (text, text_box, rect, line, circle, path,
table with move_dx/move_dy, interactive_widget, layer, group/ungroup, __canvas__),
all 6 answer review modes, tutor flow persistence, student preview grading,
and the fail-fast integrity guard.
"""

from __future__ import annotations

import pytest

from modu_math_web.editor.services.student_preview import preview_from_artifacts
from modu_math_web.problem_bank.editor_core import (
    apply_answer_review,
    apply_editor_patches,
    apply_tutor_flow,
    build_new_problem_artifacts,
    verify_compiled_artifacts,
)
from modu_math_web.problem_bank.repository import Repository


@pytest.fixture
def bank_problem(tmp_path):
    repo = Repository(tmp_path / "roundtrip.sqlite", initialize=True)
    artifacts, dsl_source = build_new_problem_artifacts(
        "ROUNDTRIP_001", "바르게 계산한 것을 선택하세요."
    )
    editor_id = "ko/roundtrip/ROUNDTRIP_001.dsl.py"
    repo.create_problem(
        editor_id=editor_id,
        problem_id="ROUNDTRIP_001",
        language="ko",
        source_path=f"examples/problems/{editor_id}",
        title="바르게 계산한 것을 선택하세요.",
        problem_type="authored",
        artifacts=artifacts,
        dsl_source=dsl_source,
    )
    return repo, editor_id


def _apply_and_save(repo: Repository, editor_id: str, patches: list[dict]):
    current = repo.get(editor_id)
    _, artifacts, applied = apply_editor_patches(
        repo, editor_id, current["revision"], current["digest"], patches
    )
    saved = repo.save(
        editor_id,
        current["revision"],
        current["digest"],
        artifacts,
        patches,
        "editor",
        "Roundtrip layout patch",
    )
    return saved, applied


def test_all_editor_tools_roundtrip_without_data_loss(bank_problem):
    repo, editor_id = bank_problem
    patches = [
        {"target": "__canvas__", "op": "update", "value": {"width": 760, "height": 580}},
        {
            "target": "box_left",
            "op": "add",
            "value": {
                "kind": "rect",
                "region_id": "region.body",
                "content": {
                    "x": 60,
                    "y": 140,
                    "width": 260,
                    "height": 190,
                    "fill": "#ffffff",
                    "stroke": "#f59e0b",
                    "stroke_width": 2,
                    "stroke_dasharray": "6 4",
                    "interaction": None,
                    "flow_block": None,
                },
            },
        },
        {
            "target": "digit_5",
            "op": "add",
            "value": {
                "kind": "text",
                "region_id": "region.body",
                "content": {
                    "text": "5",
                    "x": 200,
                    "y": 180,
                    "font_size": 36,
                    "fill": "#0F172A",
                    "anchor": "middle",
                    "opacity": None,
                },
            },
        },
        {
            "target": "frac_box",
            "op": "add",
            "value": {
                "kind": "text_box",
                "region_id": "region.body",
                "content": {
                    "text": "50 × 60 = 3000",
                    "x": 360,
                    "y": 150,
                    "width": 220,
                    "height": 48,
                    "font_size": 24,
                    "align": "center",
                    "valign": "middle",
                    "line_height": 1.25,
                },
            },
        },
        {
            "target": "calc_bar",
            "op": "add",
            "value": {
                "kind": "line",
                "region_id": "region.body",
                "content": {
                    "x1": 90,
                    "y1": 250,
                    "x2": 290,
                    "y2": 250,
                    "stroke": "#1E293B",
                    "stroke_width": 2,
                },
            },
        },
        {
            "target": "dot_circle",
            "op": "add",
            "value": {
                "kind": "circle",
                "region_id": "region.body",
                "content": {
                    "cx": 420,
                    "cy": 280,
                    "r": 24,
                    "fill": "#dbeafe",
                    "stroke": "#2563eb",
                    "stroke_width": 2,
                },
            },
        },
        {
            "target": "arrow_path",
            "op": "add",
            "value": {
                "kind": "path",
                "region_id": "region.body",
                "content": {
                    "d": "M 100 360 L 220 360 L 200 345",
                    "fill": "none",
                    "stroke": "#0f172a",
                    "stroke_width": 2,
                },
            },
        },
        {
            "target": "tbl_1.outer",
            "op": "add",
            "value": {
                "kind": "rect",
                "region_id": "region.body",
                "content": {"x": 80, "y": 400, "width": 200, "height": 80, "fill": "#ffffff", "stroke": "#111827", "stroke_width": 1},
            },
        },
        {
            "target": "tbl_1.v1",
            "op": "add",
            "value": {
                "kind": "line",
                "region_id": "region.body",
                "content": {"x1": 180, "y1": 400, "x2": 180, "y2": 480, "stroke": "#111827", "stroke_width": 1},
            },
        },
        {
            "target": "tbl_1.r1c1",
            "op": "add",
            "value": {
                "kind": "text_box",
                "region_id": "region.body",
                "content": {"text": "10", "x": 84, "y": 404, "width": 92, "height": 72, "font_size": 20, "align": "center"},
            },
        },
        {
            "target": "widget_protractor",
            "op": "add",
            "value": {
                "kind": "interactive_widget",
                "region_id": "region.body",
                "content": {
                    "x": 450,
                    "y": 340,
                    "width": 220,
                    "height": 140,
                    "widget": {"kind": "protractor_2d", "props": {}},
                },
            },
        },
        {"target": "grp_1", "op": "group", "value": {"slot_ids": ["box_left", "digit_5"]}},
        {
            "target": "region.body",
            "op": "layer",
            "value": {"region_id": "region.body", "slot_ids": ["box_left", "digit_5", "calc_bar"]},
        },
    ]

    saved, applied = _apply_and_save(repo, editor_id, patches)
    assert len(applied) == len(patches)

    reloaded = repo.get(editor_id)["artifacts"]
    assert reloaded["layout"]["canvas"] == {"width": 760, "height": 580}
    slot_map = {s["id"]: s for s in reloaded["layout"]["slots"]}
    for expected_id in (
        "box_left",
        "digit_5",
        "frac_box",
        "calc_bar",
        "dot_circle",
        "arrow_path",
        "tbl_1.outer",
        "tbl_1.v1",
        "tbl_1.r1c1",
        "widget_protractor",
    ):
        assert expected_id in slot_map
        assert "content" not in slot_map[expected_id]["content"]

    # Dragging a compound table via move_dx/move_dy shifts all sub-slots cleanly.
    _apply_and_save(
        repo,
        editor_id,
        [
            {"target": "tbl_1", "op": "update", "value": {"move_dx": 25, "move_dy": -15}},
            {"target": "box_left", "op": "update", "value": {"stroke_dasharray": None}},
            {"target": "grp_1", "op": "ungroup"},
        ],
    )
    after_move = repo.get(editor_id)["artifacts"]
    after_map = {s["id"]: s for s in after_move["layout"]["slots"]}
    assert after_map["tbl_1.outer"]["content"]["x"] == 105
    assert after_map["tbl_1.outer"]["content"]["y"] == 385
    assert after_map["tbl_1.v1"]["content"]["x1"] == 205
    assert after_map["tbl_1.r1c1"]["content"]["x"] == 109
    assert "stroke_dasharray" not in after_map["box_left"]["content"]
    assert not after_move["layout"].get("groups")


@pytest.mark.parametrize(
    "review,expected_presentation_mode,correct_answer,wrong_answer",
    [
        (
            {
                "mode": "canvas_select",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [{"value": "50 × 60 = 3000"}],
                "choices": [
                    {"id": "c1", "label": "1", "text": "50 × 60 = 300", "correct": False, "sourceRefs": ["box_1"]},
                    {"id": "c2", "label": "2", "text": "50 × 60 = 3000", "correct": True, "sourceRefs": ["box_2"]},
                ],
            },
            "canvas_select",
            "50 × 60 = 3000",
            "50 × 60 = 300",
        ),
        (
            {
                "mode": "choice",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [],
                "choices": [
                    {"id": "c1", "label": "①", "text": "300", "correct": False, "sourceRefs": []},
                    {"id": "c2", "label": "②", "text": "3000", "correct": True, "sourceRefs": []},
                ],
            },
            "choice",
            "3000",
            "300",
        ),
        (
            {
                "mode": "panel_input",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [{"value": "3000"}],
                "choices": [],
            },
            "panel_input",
            "3000",
            "300",
        ),
        (
            {
                "mode": "canvas_slots",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [{"value": "30", "ref": "slot.blank1"}, {"value": "3000", "ref": "slot.blank2"}],
                "choices": [],
                "accept_any_order": False,
            },
            "canvas_slots",
            ["30", "3000"],
            ["3000", "30"],
        ),
        (
            {
                "mode": "ox",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [{"value": "O"}],
                "choices": [],
            },
            "panel_input",
            "O",
            "X",
        ),
        (
            {
                "mode": "grouped_choice",
                "show_canvas": True,
                "status": "verified",
                "note": "",
                "answers": [],
                "choices": [],
                "groups": [
                    {"id": "g1", "label": "가", "choices": ["300", "3000"], "correct_index": 1},
                ],
            },
            "choice",
            "3000",
            "300",
        ),
    ],
)
def test_all_six_answer_modes_persist_and_grade_in_student_preview(
    bank_problem, review, expected_presentation_mode, correct_answer, wrong_answer
):
    repo, editor_id = bank_problem
    saved = apply_answer_review(repo, editor_id, review)
    reloaded = repo.get(editor_id)
    assert reloaded["revision"] == saved["revision"]
    artifacts = reloaded["artifacts"]

    for key in ("semantic", "solvable"):
        ans = artifacts[key]["answer"]
        assert isinstance(ans, dict)
        assert ans["presentation"]["mode"] == expected_presentation_mode
        assert ans["presentation"]["review"]["mode"] == review["mode"]

    problem, preview_payload = preview_from_artifacts(
        reloaded["source_path"],
        reloaded["language"],
        artifacts,
        reloaded["digest"],
        reloaded["problem_id"],
    )
    assert preview_payload is not None
    assert problem.check_answer(correct_answer) is True
    assert problem.check_answer(wrong_answer) is False


def test_tutor_flow_survives_subsequent_layout_and_answer_saves(bank_problem):
    repo, editor_id = bank_problem
    steps = [{"id": "step_1", "title": "1단계", "prompt": "5×6을 먼저 계산해요."}]
    apply_tutor_flow(repo, editor_id, steps)

    _apply_and_save(
        repo,
        editor_id,
        [
            {
                "target": "note_1",
                "op": "add",
                "value": {"kind": "text", "region_id": "region.body", "content": {"text": "5×6=30", "x": 100, "y": 200, "font_size": 24}},
            }
        ],
    )
    apply_answer_review(
        repo,
        editor_id,
        {
            "mode": "panel_input",
            "show_canvas": True,
            "status": "verified",
            "note": "",
            "answers": [{"value": "3000"}],
            "choices": [],
        },
    )
    reloaded = repo.get(editor_id)["artifacts"]
    assert reloaded["renderer"].get("tutor_flow") == steps


def test_fail_fast_integrity_guard_blocks_corrupted_artifacts(bank_problem):
    repo, editor_id = bank_problem
    artifacts = repo.get(editor_id)["artifacts"]

    # 1. Nested content.content must be rejected.
    bad_nested = {
        **artifacts,
        "layout": {
            **artifacts["layout"],
            "slots": [
                *artifacts["layout"]["slots"],
                {"id": "bad_slot", "kind": "text", "region_id": "region.body", "content": {"content": {"text": "5"}}},
            ],
        },
    }
    with pytest.raises(ValueError, match="nested content.content"):
        verify_compiled_artifacts(bad_nested)

    # 2. Renderable slot missing from renderer.elements must be rejected.
    bad_missing_render = {
        **artifacts,
        "layout": {
            **artifacts["layout"],
            "slots": [
                *artifacts["layout"]["slots"],
                {"id": "dropped_slot", "kind": "text", "region_id": "region.body", "content": {"text": "사라지면 안됨", "x": 10, "y": 20}},
            ],
        },
    }
    with pytest.raises(ValueError, match="did not produce any renderer element"):
        verify_compiled_artifacts(bad_missing_render)

    # 3. Corrupted scalar solvable.answer must be rejected on answer sync check.
    bad_answer = {
        **artifacts,
        "layout": {**artifacts["layout"], "answer_review": {"mode": "canvas_select"}},
        "semantic": {
            **artifacts["semantic"],
            "answer": {"presentation": {"mode": "canvas_select", "review": {"mode": "canvas_select"}}},
        },
        "solvable": {**artifacts["solvable"], "answer": 1},
    }
    with pytest.raises(ValueError, match="solvable.answer must be an object"):
        verify_compiled_artifacts(bad_answer, require_answer_sync=True)


def test_new_problem_and_add_delete_pass_validate_layout_json(bank_problem):
    from modu_math.layout.validate import validate_layout_json

    repo, editor_id = bank_problem
    validate_layout_json(repo.get(editor_id)["artifacts"]["layout"])

    _apply_and_save(
        repo,
        editor_id,
        [
            {
                "target": "added_box",
                "op": "add",
                "value": {
                    "kind": "rect",
                    "region_id": "region.body",
                    "content": {"x": 50, "y": 150, "width": 120, "height": 80, "fill": "#fff", "stroke": "#000"},
                },
            }
        ],
    )
    after_add = repo.get(editor_id)["artifacts"]["layout"]
    validate_layout_json(after_add)
    body_region = next(r for r in after_add["regions"] if r["id"] == "region.body")
    assert "added_box" in body_region["slot_ids"]

    _apply_and_save(repo, editor_id, [{"target": "added_box", "op": "delete"}])
    after_del = repo.get(editor_id)["artifacts"]["layout"]
    validate_layout_json(after_del)
    body_region_del = next(r for r in after_del["regions"] if r["id"] == "region.body")
    assert "added_box" not in body_region_del["slot_ids"]


def test_occ_conflict_on_stale_answer_review_and_tutor_flow(bank_problem):
    from modu_math_web.problem_bank.repository import Conflict

    repo, editor_id = bank_problem
    with pytest.raises(Conflict):
        apply_answer_review(
            repo,
            editor_id,
            {"mode": "panel_input", "show_canvas": True, "status": "verified", "note": "", "answers": [{"value": "42"}], "choices": []},
            expected_revision=999,
            expected_digest="stale",
        )
    with pytest.raises(Conflict):
        apply_tutor_flow(
            repo,
            editor_id,
            [{"id": "s1", "title": "1단계", "prompt": "확인"}],
            expected_revision=999,
            expected_digest="stale",
        )


def test_learning_boolean_ox_numeric_minus_and_grouped_choice_schema():
    from types import SimpleNamespace
    from modu_math_web.learning.math_answers import same_math_notation
    from modu_math_web.learning.models import answer_matches
    from modu_math_web.learning.services.assignment_content import input_schema

    # Boolean O/X must grade true when client sends "true" / "false" strings
    assert answer_matches({"value": True}, "true") is True
    assert answer_matches({"value": True}, "O") is True
    assert answer_matches({"value": True}, "false") is False
    assert answer_matches({"value": False}, "false") is True
    assert answer_matches({"value": False}, "X") is True

    # Numeric expected -5 must match keypad Unicode minus "−5"
    assert same_math_notation(-5, "−5") is True
    assert answer_matches({"value": -5}, "−5") is True

    # grouped_choice must produce choice fields with group labels and options
    fake_problem = SimpleNamespace(
        answer={
            "presentation": {"mode": "choice", "review": {"mode": "grouped_choice"}},
            "choice_groups": [
                {"id": "group.1", "label": "(1)번 문제", "choices": ["가 물병", "나 물병"], "correct_index": 0},
                {"id": "group.2", "label": "(2)번 문제", "choices": ["다 물병", "라 물병"], "correct_index": 1},
            ],
            "choices": [],
            "answer_key": [{"id": "group.1", "value": "가 물병"}, {"id": "group.2", "value": "라 물병"}],
            "unit": "",
        },
        semantic_data={},
    )
    schema = input_schema(fake_problem)
    assert len(schema["fields"]) == 2
    assert schema["fields"][0]["type"] == "choice"
    assert schema["fields"][0]["label"] == "(1)번 문제"
    assert [c["label"] for c in schema["fields"][0]["choices"]] == ["가 물병", "나 물병"]
    assert schema["fields"][1]["type"] == "choice"
    assert [c["label"] for c in schema["fields"][1]["choices"]] == ["다 물병", "라 물병"]

