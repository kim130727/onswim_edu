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
