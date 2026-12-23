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
        "answer.independent.v1": ({"semantic": {"prompt": "1+2", "answer": {"value": "4"}}},
                                  "ANSWER_MISMATCH"),
        "visual.inputs.v1": ({"layout": {"slots": [{"kind": "blank", "id": "b",
                              "content": {"x": -1, "y": 0, "width": 40, "height": 30}}]}},
                             "INPUT_BOUNDS"),
        "fraction.denominator.v1": ({"slots": [{"kind": "fraction", "den": 0}]}, "ZERO_DENOMINATOR"),
        "fraction.numerator.v1": ({"slots": [{"kind": "fraction", "numerator": 0, "den": 2}]},
                                  "ZERO_NUMERATOR_ALIAS"),
        "number_line.divisions.v1": ({"slots": [{"kind": "number_line", "divisions": 0}]},
                                     "INVALID_DIVISIONS"),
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
        "storage.roundtrip.v1": ({"renderer": {"elements": [], "extra": True}}, "ROUNDTRIP_CHANGED"),
    }
    assert set(bad) == set(contracts.REGISTRY)
    baseline = {**good, "before": good, "slots": [], "previous_layout": good["layout"]}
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
    row = next(item for item in report["checks"] if item["id"] == "answer.independent.v1")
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




