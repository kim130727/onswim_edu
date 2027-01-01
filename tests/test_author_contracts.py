from dataclasses import replace

import pytest

from modu_math.pipeline import author_contracts as contracts


def test_every_registered_rule_detects_its_counterexample():
    good = {"semantic": {"answer": {}}, "solvable": {"answer": {}},
            "layout": {"slots": [], "regions": []}, "renderer": {"elements": []}}
    bad = {
        "widget.values.v1": ({"renderer": {"elements": [{"id": "w", "type": "interactive_widget",
                              "widget": {"kind": "graph_2d", "props": {"yAxis": {"majorStep": 0}}}}]}},
                             "INVALID_WIDGET"),
        "component.alias.v1": ({"slots": [{"kind": "square", "side": 2}]}, "SHAPE_ALIAS"),
        "layout.edit.v1": ({"previous_layout": {"slots": [{"id": "s", "kind": "rect",
                             "content": {"semantic_role": "square"}}]}}, "LOST_COMPONENT"),
        "geometry.inputs.v1": ({"slots": [{"kind": "circle", "r": -1}]}, "INVALID_SIZE"),
        "geometry.component.v1": ({"semantic": {"metadata": {"author_math": {"object": "circle"}}}},
                                  "COMPONENT_REQUIRED"),
        "answer.independent.v2": ({"semantic": {"prompt": "1+2", "answer": {"value": "4"}}},
                                  "ANSWER_MISMATCH"),
        "visual.inputs.v1": ({"layout": {"slots": [{"kind": "blank", "id": "b",
                              "content": {"x": -1, "y": 0, "width": 40, "height": 30}}]}},
                             "INPUT_BOUNDS"),
        "fraction.denominator.v1": ({"slots": [{"kind": "fraction", "den": 0}]}, "ZERO_DENOMINATOR"),
        "fraction.numerator.v1": ({"slots": [{"kind": "fraction", "numerator": 0, "den": 2}]},
                                  "ZERO_NUMERATOR_ALIAS"),
        "number_line.divisions.v1": ({"slots": [{"kind": "number_line", "divisions": 0}]},
                                     "INVALID_DIVISIONS"),
        "preset.inputs.v1": ({"slots": [{"kind": "tape_diagram", "segments": [{"weight": 0, "parts": 2}]}]},
                             "INVALID_PRESET"),
        "bundle.references.v1": ({"renderer": {"elements": [{"id": "unknown"}]}}, "unknown"),
        "answer.sync.v1": ({"solvable": {"answer": {"choices": ["a"]}}}, "must exactly match"),
        "answer.bindings.v1": ({"semantic": {"answer": {"blanks": [{"slot_id": "lost"}]}}},
                               "missing layout slot"),
        "prompt.multi_blank.v1": (
            {"semantic": {"prompt": "2 ÷ 2 = □, 0.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 써 보세요.",
                          "answer": {"value": "1, 0.3"}}},
            "MULTI_BLANK_FLATTENED",
        ),
        "prompt.fraction_notation.v1": (
            {"semantic": {"prompt": "12.4 ÷ 4 = □/10 ÷ 4 = □/10", "answer": {"value": "124, 31"}}},
            "PLAIN_TEXT_FRACTION",
        ),
        "prompt.choice_format.v1": (
            {"semantic": {"problem_type": "short_answer",
                          "prompt": "다음 식과 계산한 값이 다른 것은 어느 것인가요?",
                          "answer": {"value": "3"}}},
            "CHOICE_FLATTENED",
        ),
        "solid.component.v1": (
            {"semantic": {"prompt": "각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.", "answer": {}},
             "layout": {"slots": [{"id": f"l{i}", "kind": "line"} for i in range(6)], "regions": []}},
            "RAW_SOLID_PRIMITIVES",
        ),
        "prompt.visual_slot.v1": (
            {"semantic": {"prompt": "수 카드 3장을 모두 사용하여 나눗셈을 만들고 계산해 보세요.", "answer": {}},
             "layout": {"slots": [{"id": "slot.question", "kind": "text_box",
                                   "content": {"semantic_role": "question"}}], "regions": []}},
            "MISSING_VISUAL_SLOT",
        ),
        "prompt.stem_canvas_split.v1": (
            {"semantic": {"prompt": "전개도를 접어서 각기둥을 만들었습니다. □ 안에 알맞은 수를 써넣으세요.", "answer": {}},
             "layout": {"slots": [
                 {"id": "slot.question", "kind": "text_box",
                  "content": {"semantic_role": "question", "text": "전개도를 접어서 각기둥을 만들었습니다. □ 안에 알맞은 수를 써넣으세요."}},
                 {"id": "dup_text", "kind": "text_box",
                  "content": {"text": "전개도를 접어서 각기둥을 만들었습니다. □ 안에 알맞은 수를 써넣으세요."}},
             ], "regions": []}},
            "DUPLICATE_PROMPT_IN_CANVAS",
        ),
        "prompt.math_diagram.v1": (
            {"semantic": {"prompt": "39 ÷ 3 = □일 때, □ 안에 알맞은 수를 써넣으세요.", "answer": {"value": "13"}},
             "layout": {"slots": [{"id": "slot.question", "kind": "text_box",
                                   "content": {"semantic_role": "question"}}], "regions": []}},
            "MISSING_MATH_DIAGRAM",
        ),
        "answer.canvas_blank_binding.v1": (
            {"semantic": {"answer": {"blanks": [{"slot_id": "slot.b1", "value": "옆면"}]}},
             "layout": {"slots": [{"id": "slot.b1", "kind": "blank",
                                   "content": {"x": 30, "y": 230, "width": 115, "height": 48}}], "regions": []},
             "renderer": {"elements": [{"id": "slot.b1.blank", "type": "rect",
                                        "source_ref": "slot.b1", "refs": {"layout_slot_id": "slot.b1"}}]}},
            "UNBOUND_CANVAS_BLANK",
        ),
        "storage.roundtrip.v1": ({"renderer": {"elements": [], "extra": True}}, "ROUNDTRIP_CHANGED"),
        "render.clipped.v1": (
            {"render_snapshot": {"nodes": [{"id": "txt_1", "clipped": True}], "metrics": {"clipped_count": 1}}},
            "RENDER_CLIPPED",
        ),
        "render.overflow.v1": (
            {"render_snapshot": {"nodes": [{"id": "txt_2", "overflow_x": True}], "metrics": {"overflow_count": 1}}},
            "RENDER_OVERFLOW",
        ),
        "render.overlap.v1": (
            {"render_snapshot": {"nodes": [], "metrics": {"overlap_count": 1, "overlap_pairs": [{"a": "a", "b": "b", "area_px": 40}]}}},
            "RENDER_OVERLAP",
        ),
        "render.broken_image.v1": (
            {"render_snapshot": {"nodes": [], "metrics": {"broken_image_count": 1, "broken_images": ["missing.png"]}}},
            "RENDER_BROKEN_IMAGE",
        ),
    }
    assert set(bad) == set(contracts.REGISTRY)
    clean_snapshot = {"nodes": [], "metrics": {"clipped_count": 0, "overflow_count": 0, "overlap_count": 0, "overlap_pairs": [], "broken_image_count": 0}}
    baseline = {**good, "before": good, "slots": [], "previous_layout": good["layout"], "render_snapshot": clean_snapshot}
    for key, rule in contracts.REGISTRY.items():
        operation = "edit" if key == "layout.edit.v1" else "save"
        contracts.evaluate(baseline, rule.phase, operation=operation, enforce=True)
        change, message = bad[key]
        result = contracts.evaluate({**baseline, **change}, rule.phase, operation=operation)
        row = next(item for item in result["checks"] if item["id"] == key)
        assert row["status"] == "FAIL", key
        assert message in row["message"]


def test_registry_rejects_duplicate_ids_and_unknown_phases():
    rule = contracts.RULES[0]
    with pytest.raises(ValueError):
        contracts.registry([rule, rule])
    with pytest.raises(ValueError):
        contracts.registry([replace(rule, phase="typo")])
    with pytest.raises(ValueError):
        contracts.evaluate({}, "typo")


def test_unrecognized_prompt_does_not_claim_independent_pass():
    data = {"semantic": {"prompt": "그림을 보세요.", "answer": {}}, "solvable": {"answer": {}},
            "layout": {"slots": [], "regions": []}, "renderer": {"elements": []}}
    report = contracts.evaluate(data, "ensures", enforce=True)
    row = next(item for item in report["checks"] if item["id"] == "answer.independent.v2")
    assert row["status"] == "NOT_CHECKED" and not row["required"]
    assert contracts.summarize(report["checks"], include_optional=True)["status"] == "NOT_CHECKED"


def test_missing_data_and_checker_errors_block_enforcement(monkeypatch):
    with pytest.raises(contracts.ContractFailure) as missing:
        contracts.evaluate({}, "ensures", enforce=True)
    assert missing.value.report["status"] == "NOT_CHECKED"

    def broken(slots):
        raise RuntimeError("checker unavailable")

    rule = contracts.RULES[0]
    monkeypatch.setitem(contracts.REGISTRY, rule.id, replace(rule, check=broken))
    with pytest.raises(contracts.ContractFailure) as error:
        contracts.prepare_slots([])
    assert error.value.report["status"] == "ERROR"


@pytest.mark.parametrize("den", [0, "0.0", "-0", "−0", "0e5", "NaN"])
def test_nested_zero_denominator_cannot_be_repaired(den):
    card = {"kind": "choice_card", "mixed_fraction": {"whole": 1, "numerator": 0, "den": den}}
    with pytest.raises(contracts.ContractFailure, match="ZERO_DENOMINATOR"):
        contracts.prepare_slots([card])
    assert "num" not in card["mixed_fraction"]


def test_canonical_zero_symbol_and_number_line_bounds():
    slots = [{"kind": "fraction", "num": 0, "den": "x"},
             {"kind": "number_line", "divisions": 1},
             {"kind": "number_line", "divisions": "40"}]
    assert contracts.prepare_slots(slots)[1]["repairs"] == []


@pytest.mark.parametrize("count", [41, -1, 1.5, "x"])
def test_invalid_divisions_are_not_silently_clamped(count):
    with pytest.raises(contracts.ContractFailure, match="INVALID_DIVISIONS"):
        contracts.prepare_slots([{"kind": "number_line", "divisions": count}])


def test_retry_is_bounded_and_rechecks_every_rule(monkeypatch):
    calls = []

    def incorrect_repair(slots):
        calls.append(1)
        slots[0]["num"] = 0
        slots[0]["den"] = 0
        return ["bad repair"]

    rule = contracts.REGISTRY["fraction.numerator.v1"]
    monkeypatch.setitem(contracts.REGISTRY, rule.id, replace(rule, repair=incorrect_repair))
    slots = [{"kind": "fraction", "numerator": 0, "den": 4}]
    with pytest.raises(contracts.ContractFailure, match="ZERO_DENOMINATOR"):
        contracts.prepare_slots(slots)
    assert calls == [1]
    assert slots[0]["den"] == 4


def test_missing_required_object_and_disagreeing_answers_reported_together():
    data = {
        "semantic": {"metadata": {"required_layout_ids": ["slot.figure"]},
                     "answer": {"choices": ["a"]}},
        "layout": {"slots": [], "regions": []},
        "renderer": {"elements": []},
        "solvable": {"answer": {"choices": ["b"]}},
    }
    rows = contracts.evaluate(data, "ensures")["checks"]
    messages = {row["id"]: row["message"] for row in rows if row["status"] == "FAIL"}
    assert "slot.figure" in messages["bundle.references.v1"]
    assert "must exactly match" in messages["answer.sync.v1"]


def test_prompt_and_solid_rules_allow_valid_structures_and_exemptions():
    base = {"solvable": {"answer": {}}, "renderer": {"elements": []}}
    # 1) Single inequality □ + Korean instruction "□ 안에" is allowed without multi-blank
    single_box = {
        **base,
        "semantic": {"prompt": "□/6 < 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.",
                     "answer": {"value": "1, 2, 3"}},
        "solvable": {"answer": {"value": "1, 2, 3"}},
        "layout": {"slots": [{"id": "f1", "kind": "fraction"}], "regions": []},
    }
    contracts.evaluate(single_box, "ensures", enforce=True)

    # 2) Multi-blank prompt with >=2 blank slots passes
    multi_blank_ok = {
        **base,
        "semantic": {"prompt": "2 ÷ 2 = □, 0.6 ÷ 2 = □",
                     "answer": {"blanks": [{"slot_id": "b1", "value": "1"}, {"slot_id": "b2", "value": "0.3"}]}},
        "solvable": {"answer": {"blanks": [{"slot_id": "b1", "value": "1"}, {"slot_id": "b2", "value": "0.3"}]}},
        "layout": {"slots": [{"id": "b1", "kind": "blank"}, {"id": "b2", "kind": "blank"}], "regions": []},
    }
    contracts.evaluate(multi_blank_ok, "ensures", enforce=True)

    # 3) Multiple choice with choices passes
    choice_ok = {
        **base,
        "semantic": {"problem_type": "multiple_choice",
                     "prompt": "다음 식과 계산한 값이 다른 것은 어느 것인가요?",
                     "answer": {"choices": ["3"]}},
        "solvable": {"answer": {"choices": ["3"]}},
        "layout": {"slots": [{"id": "c1", "kind": "choice_card"}], "regions": []},
    }
    contracts.evaluate(choice_ok, "ensures", enforce=True)

    # 4) Net/solid with explicit contract exemption reason passes
    net_exempt = {
        **base,
        "semantic": {"prompt": "전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.",
                     "metadata": {"contract_exemptions": {"solid.component.v1": "전개도 전용 위젯 미지원"}},
                     "answer": {}},
        "layout": {"slots": [{"id": f"l{i}", "kind": "line",
                              "content": {"x1": 0, "y1": i * 10, "x2": 40, "y2": i * 10}}
                             for i in range(8)], "regions": []},
    }
    contracts.evaluate(net_exempt, "ensures", enforce=True)

    # 5) Pure word problem mentioning shape without visual reference passes with no diagram slots
    word_only = {
        **base,
        "semantic": {"prompt": "둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.", "answer": {}},
        "layout": {"slots": [{"id": "slot.question", "kind": "text_box",
                              "content": {"semantic_role": "question"}}], "regions": []},
    }
    contracts.evaluate(word_only, "ensures", enforce=True)


def test_solid_3d_slot_compiles_and_validates_extended_props():
    from modu_math.dsl.exporter import export_layout_to_dsl_source
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "오각뿔",
        "prompt": "각뿔을 보고 밑면의 모양을 써 보세요.",
        "problem_type": "short_answer",
        "slots": [{
            "id": "solid_1",
            "kind": "solid_3d",
            "x": 60,
            "y": 120,
            "width": 300,
            "height": 240,
            "solids": [{
                "id": "p1",
                "shape": "pyramid",
                "baseSides": 5,
                "vertexLabels": ["ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ"],
                "dimensions": {"w": 4, "d": 4, "h": 5, "unit": "cm"},
                "showHiddenEdges": True,
            }],
        }],
        "answer": {"value": "오각형"},
    }
    bundle = compile_author_spec("TEST_SOLID_3D", spec)
    assert any(el.get("type") == "interactive_widget" for el in bundle["renderer"]["elements"])
    assert "InteractiveWidgetSlot" in export_layout_to_dsl_source(bundle["layout"], semantic=bundle["semantic"])

    # Invalid baseSides and invalid shape must be rejected by widget.values.v1
    for bad_solid in (
        {"id": "p1", "shape": "pyramid", "baseSides": 2, "dimensions": {"w": 3, "d": 3, "h": 4}},
        {"id": "p1", "shape": "torus", "dimensions": {"w": 3, "d": 3, "h": 4}},
    ):
        bad = {
            "semantic": {"answer": {}},
            "solvable": {"answer": {}},
            "layout": {"slots": [], "regions": []},
            "renderer": {"elements": [{"id": "w", "type": "interactive_widget",
                                       "widget": {"kind": "solid_3d", "props": {"solids": [bad_solid]}}}]},
        }
        report = contracts.evaluate(bad, "ensures")
        row = next(r for r in report["checks"] if r["id"] == "widget.values.v1")
        assert row["status"] == "FAIL"


def test_choice_grid_enforces_readable_canvas_fonts_and_tight_card_height():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "나눗셈 비교",
        "prompt": "바르게 계산한 것을 찾아 기호를 쓰세요.",
        "problem_type": "multiple_choice",
        "layout_preset": "choice_grid_2x2",
        "cards": [
            {"label": "㉠", "text": "6 ÷ 3 = 2"},
            {"label": "㉡", "text": "6 ÷ 3 = 3"},
        ],
        "answer": {
            "value": "㉠",
            "choices": [
                {"id": "choice.1", "label": "㉠", "text": "6 ÷ 3 = 2", "value": "㉠"},
                {"id": "choice.2", "label": "㉡", "text": "6 ÷ 3 = 3", "value": "㉡"},
            ],
        },
    }
    bundle = compile_author_spec("TEST_READABLE_CARDS", spec)
    slots = bundle["layout"]["slots"]
    card_texts = [s for s in slots if s.get("kind") == "text" and s["id"].endswith(".text")]
    card_boxes = [s for s in slots if s.get("kind") == "rect" and s["id"].endswith(".box")]
    assert card_texts and all(s["content"]["font_size"] >= 36 for s in card_texts)
    assert card_boxes and all(s["content"]["height"] <= 100 for s in card_boxes)


def test_dimension_arc_expands_into_dashed_bezier_paths_and_label():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "정삼각형 변 치수",
        "prompt": "한 변의 길이가 주어진 정삼각형입니다.",
        "problem_type": "short_answer",
        "slots": [
            {"id": "tri", "kind": "polygon", "points": [[250, 140], [150, 313], [350, 313]], "stroke": "#15803D"},
            {"id": "dim_side", "kind": "dimension_arc", "x1": 250, "y1": 140, "x2": 350, "y2": 313,
             "bulge": -36, "fraction": {"num": 2, "den": 7}, "unit": "m"},
        ],
        "answer": {"value": "2/7"},
    }
    bundle = compile_author_spec("TEST_DIM_ARC", spec)
    slots = bundle["layout"]["slots"]
    paths = [s for s in slots if s.get("kind") == "path"]
    assert len(paths) == 1
    assert paths[0]["content"].get("stroke_dasharray") == "5 4"
    assert paths[0]["content"].get("x") == 0.0 and paths[0]["content"].get("y") == 0.0
    assert paths[0]["content"].get("d", "").startswith("M ") and " Q " in paths[0]["content"].get("d", "")
    assert any(s["id"].endswith(".frac.bar") for s in slots)
    assert any(s["id"].endswith(".unit") and s["content"]["text"] == "m" for s in slots)


def test_positioned_canvas_blanks_auto_bind_interaction_and_presentation():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "각기둥 구성 요소",
        "prompt": "□ 안에 각 부분의 이름을 써넣으세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "canvas": {"width": 900, "height": 460},
        "slots": [
            {"id": "slot.b_side", "kind": "blank", "x": 30, "y": 230, "width": 115, "height": 48},
            {"id": "slot.b_base", "kind": "blank", "x": 440, "y": 95, "width": 115, "height": 48},
        ],
        "answer": {
            "blanks": [
                {"slot_id": "slot.b_side", "value": "옆면"},
                {"slot_id": "slot.b_base", "value": "밑면"},
            ],
            "value": {"slot.b_side": "옆면", "slot.b_base": "밑면"},
        },
    }
    bundle = compile_author_spec("TEST_CANVAS_BLANKS", spec)
    layout_blanks = {s["id"]: s for s in bundle["layout"]["slots"] if s.get("kind") == "blank"}
    for sid in ("slot.b_side", "slot.b_base"):
        inter = layout_blanks[sid]["content"].get("interaction")
        assert inter["role"] == "answer"
        assert inter["type"] == "input"
        assert inter["include_in_submission"] is True

    renderer_blanks = {e["id"]: e for e in bundle["renderer"]["elements"] if e["id"].endswith(".blank")}
    for sid in ("slot.b_side", "slot.b_base"):
        el = renderer_blanks[f"{sid}.blank"]
        assert el.get("interaction", {}).get("role") == "answer"
        assert el.get("interaction", {}).get("type") == "input"

    sem_answer = bundle["semantic"]["answer"]
    assert sem_answer.get("presentation", {}).get("mode") == "canvas_slots"
    assert sem_answer["presentation"]["canvas_bindings"] == {"slot.b_side.blank": 0, "slot.b_base.blank": 1}
    assert bundle["renderer"].get("field_bindings") == {"slot.b_side.blank": 0, "slot.b_base.blank": 1}
    assert [k["slot_id"] for k in sem_answer["answer_key"]] == ["slot.b_side", "slot.b_base"]
    assert [k["value"] for k in sem_answer["answer_key"]] == ["옆면", "밑면"]


def test_decorative_canvas_blank_is_exempt_from_answer_binding():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "장식용 빈 상자 예외",
        "prompt": "□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [
            {"id": "box_deco", "kind": "blank", "x": 120, "y": 140, "width": 56, "height": 44, "decorative": True},
            {"id": "lbl_expr", "kind": "text", "text": "< 4", "x": 200, "y": 170, "font_size": 24},
        ],
        "answer": {"value": "1, 2, 3"},
    }
    bundle = compile_author_spec("TEST_DECORATIVE_BLANK", spec)
    slot = next(s for s in bundle["layout"]["slots"] if s["id"] == "box_deco")
    assert "interaction" not in slot["content"]
    assert slot["content"].get("decorative") is True
    assert "presentation" not in bundle["semantic"]["answer"]


def test_arrow_and_right_angle_presets_expand_cleanly():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    spec = {
        "title": "각기둥 지시선과 높이 직각 표시",
        "prompt": "높이를 확인하세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [
            {"id": "callout", "kind": "arrow", "x1": 100, "y1": 200, "x2": 220, "y2": 200, "stroke": "#DB2777"},
            {"id": "ra_top", "kind": "right_angle", "x": 300, "y": 150, "quadrant": "bl", "size": 10},
        ],
        "answer": {"value": "높이"},
    }
    bundle = compile_author_spec("TEST_ARROW_RA", spec)
    slot_ids = {s["id"] for s in bundle["layout"]["slots"]}
    assert "callout.shaft" in slot_ids
    assert "callout.head" in slot_ids
    assert "ra_top.mark" in slot_ids
    head = next(s for s in bundle["layout"]["slots"] if s["id"] == "callout.head")
    assert head["kind"] == "polygon" and len(head["content"]["points"]) == 3
    mark = next(s for s in bundle["layout"]["slots"] if s["id"] == "ra_top.mark")
    assert mark["kind"] == "path" and " L " in mark["content"]["d"]


def test_math_expr_tape_flow_and_dialogue_presets_compile_and_bind():
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    # 1) Unified math_expr with inline blank inside fraction numerator (Image 1)
    expr_spec = {
        "title": "분수 부등식",
        "prompt": "□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [{
            "id": "ineq",
            "kind": "math_expr",
            "x": 180,
            "y": 210,
            "font_size": 32,
            "items": [
                {"kind": "fraction", "num_blank": {"id": "box_num", "decorative": True}, "den": 6},
                {"kind": "op", "text": "<"},
                {"kind": "mixed_fraction", "whole": 4, "num": 2, "den": 3},
                {"kind": "op", "text": "÷"},
                "4",
            ],
        }],
        "answer": {"value": "1, 2, 3, 4, 5, 6"},
    }
    expr_bundle = compile_author_spec("TEST_MATH_EXPR", expr_spec)
    expr_ids = {s["id"] for s in expr_bundle["layout"]["slots"]}
    assert "box_num" in expr_ids
    assert any(sid.endswith(".bar") for sid in expr_ids)

    # 2) tape_diagram with segmented bars and dimension arcs (Image 4)
    tape_spec = {
        "title": "소수의 나눗셈 막대 모델",
        "prompt": "2.6 ÷ 2를 계산하는 방법입니다.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [{
            "id": "tape1",
            "kind": "tape_diagram",
            "x": 80,
            "y": 140,
            "width": 740,
            "height": 44,
            "segments": [
                {"weight": 2, "parts": 2, "fill": "#FBC8BD", "divider": "solid", "top_label": "2", "bottom_groups": 2},
                {"weight": 0.6, "parts": 6, "fill": "#A8D5A2", "divider": "dashed", "top_label": "0.6", "bottom_groups": 2},
            ],
        }],
        "answer": {"value": "1.3"},
    }
    tape_bundle = compile_author_spec("TEST_TAPE_DIAGRAM", tape_spec)
    tape_slots = tape_bundle["layout"]["slots"]
    assert sum(1 for s in tape_slots if s["kind"] == "rect") >= 2
    assert sum(1 for s in tape_slots if s["kind"] == "path") >= 4

    # 3) math_flow with bound canvas blanks and curved labeled edges (Image 5)
    flow_spec = {
        "title": "나눗셈 관계도",
        "prompt": "□ 안에 알맞은 수를 써넣으세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [{
            "id": "flow1",
            "kind": "math_flow",
            "box": {"x": 80, "y": 90, "width": 740, "height": 300, "fill": "#E8F5EC", "rx": 18},
            "nodes": [
                {"id": "n1", "x": 280, "y": 165, "items": ["39", "÷", "3", "=", {"kind": "blank", "id": "slot.b1"}]},
                {"id": "n2", "x": 280, "y": 315, "items": ["3.9", "÷", "3", "=", {"kind": "blank", "id": "slot.b2"}]},
            ],
            "edges": [
                {"from": "n1", "to": "n2", "side": "left", "bulge": -55, "fraction": {"num": 1, "den": 10}, "unit": "배", "stroke": "#EF4444"},
                {"from": "n1", "to": "n2", "side": "right", "bulge": 55, "blank": {"id": "slot.b3", "width": 64, "height": 50}, "unit": "배", "stroke": "#EF4444"},
            ],
        }],
        "answer": {
            "blanks": [
                {"slot_id": "slot.b1", "value": "13"},
                {"slot_id": "slot.b2", "value": "1.3"},
                {"slot_id": "slot.b3", "value": "1/10"},
            ],
            "value": {"slot.b1": "13", "slot.b2": "1.3", "slot.b3": "1/10"},
        },
    }
    flow_bundle = compile_author_spec("TEST_MATH_FLOW", flow_spec)
    assert flow_bundle["semantic"]["answer"]["presentation"]["mode"] == "canvas_slots"
    assert set(flow_bundle["semantic"]["answer"]["presentation"]["canvas_bindings"]) == {
        "slot.b1.blank", "slot.b2.blank", "slot.b3.blank"
    }

    # 4) dialogue with deterministic character + speech bubble (Image 6)
    dlg_spec = {
        "title": "캐릭터 대화",
        "prompt": "대화를 읽고 답을 구하세요.",
        "problem_type": "short_answer",
        "auto_fit": False,
        "slots": [{
            "id": "dlg1",
            "kind": "dialogue",
            "seed": 42,
            "speakers": [
                {"name": "태오", "text": "리본 84.8 cm를 네 명에게 똑같이 나누어 주면?", "gender": "boy", "glasses": True},
            ],
        }],
        "answer": {"value": "21.2", "unit": "cm"},
    }
    dlg_bundle = compile_author_spec("TEST_DIALOGUE", dlg_spec)
    dialogue = {s["id"]: s["content"] for s in dlg_bundle["layout"]["slots"] if s["id"].startswith("dlg1.sp0.")}
    assert "dlg1.sp0.balloon.body" in dialogue
    assert dialogue["dlg1.sp0.avatar"]["href"].startswith("avatar://")
    speaker = dlg_spec["slots"][0]["speakers"][0]
    assert dialogue["dlg1.sp0.balloon.text"]["text"] == speaker["text"]
    assert dialogue["dlg1.sp0.name"]["text"] == speaker["name"]


@pytest.mark.parametrize("bad_slot", [
    {"kind": "math_expr", "items": []},
    {"kind": "tape_diagram", "segments": []},
    {"kind": "tape_diagram", "segments": [{"weight": -1, "parts": 2}]},
    {"kind": "tape_diagram", "segments": [{"weight": 1, "parts": 0}]},
    {"kind": "math_flow", "nodes": [{"id": "n1", "items": ["1"]}], "edges": [{"from": "n1", "to": "missing"}]},
    {"kind": "dialogue", "speakers": [{"name": "태오", "text": ""}]},
    {"kind": "arrow", "x1": 10, "y1": 10, "x2": 10, "y2": 10},
])
def test_preset_inputs_contract_rejects_invalid_specs(bad_slot):
    with pytest.raises(contracts.ContractFailure, match="INVALID_PRESET"):
        contracts.prepare_slots([bad_slot])







