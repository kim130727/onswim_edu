"""Versioned authoring checks shared by Studio, offline saves and read-only audits."""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Callable

from .answer_contracts import AnswerContractError, validate_answer_slot_contract
from .prompt_contracts import (
    choice_format_prompt,
    fraction_notation_prompt,
    multi_blank_prompt,
    solid_component_usage,
    visual_slot_required,
)
from .widget_contracts import renderer_widgets
from .math_contracts import (
    Violation, author_geometry, canonical_shapes, check_edit, denominator_value, independent_answer,
    layout_math, normalize_shapes, visible_inputs,
)
from .validate_contracts import (
    CrossLayerValidationError,
    validate_contract_bundle,
    validate_semantic_solvable_answer_match,
)


class ContractFailure(ValueError):
    def __init__(self, report):
        self.report = report
        super().__init__("; ".join(
            f"{r['id']} {r['status']}: {r['message']}"
            for r in report["checks"] if r["status"] != "PASS" and r.get("required", True)
        ))


@dataclass(frozen=True)
class Rule:
    id: str
    phase: str
    inputs: tuple[str, ...]
    check: Callable
    description: str
    repair: Callable | None = None


def _fractions(slots):
    for index, slot in enumerate(slots):
        path = f"slots[{index}]"
        kind = str(slot.get("kind", "")).strip().lower()
        if kind in ("fraction", "mixed_fraction"):
            yield path, slot
        elif kind == "choice_card":
            for key in ("mixed_fraction", "fraction"):
                if isinstance(slot.get(key), dict):
                    yield f"{path}.{key}", slot[key]
                    break


def _fraction_inputs(slots):
    for path, entry in _fractions(slots):
        den = entry.get("den")
        if den is None:
            den = entry.get("denominator")
        denominator_value(den, path)


def _zero_aliases(slots):
    for path, entry in _fractions(slots):
        value = entry.get("numerator")
        if entry.get("num") is None and type(value) in (int, float) and value == 0:
            yield path, entry


def _numerator_alias(slots):
    for path, _ in _zero_aliases(slots):
        raise Violation(f"ZERO_NUMERATOR_ALIAS {path}: use num=0")


def _repair_numerator(slots):
    for path, entry in _zero_aliases(slots):
        entry["num"] = 0
        yield f"{path}.numerator -> num=0"


def _number_lines(slots):
    for index, entry in enumerate(slots):
        if str(entry.get("kind", "")).strip().lower() != "number_line":
            continue
        try:
            count = Decimal(str(entry.get("divisions", 10)))
            if count.is_finite() and 1 <= count <= 40 and count == count.to_integral_value():
                continue
        except InvalidOperation:
            pass
        raise Violation(f"INVALID_DIVISIONS slots[{index}]: expected an integer in 1..40")


def _bindings(layout, semantic, solvable):
    validate_answer_slot_contract(layout=layout, semantic=semantic, solvable=solvable)


def _roundtrip(before, semantic, solvable, layout, renderer):
    for name, current in (("semantic", semantic), ("solvable", solvable),
                          ("layout", layout), ("renderer", renderer)):
        if current != before[name]:
            raise Violation(f"ROUNDTRIP_CHANGED {name}")


RULES = (
    Rule("component.alias.v1", "requires", ("slots",), canonical_shapes,
         "Normalize rectangle/square, circle radius and redundant polygon closure.", normalize_shapes),
    Rule("layout.edit.v1", "invariants", ("previous_layout", "semantic", "layout"), check_edit,
         "Preserve declared shapes, fractions and number line intervals on layout edits."),
    Rule("geometry.inputs.v1", "requires", ("slots",), author_geometry,
         "Use positive dimensions, finite coordinates and nondegenerate shapes."),
    Rule("geometry.component.v1", "ensures", ("semantic", "layout"), layout_math,
         "Use math={object,slot_id} to bind rectangle/square to rect, triangle to polygon or circle to circle."),
    Rule("answer.independent.v1", "ensures", ("semantic",), independent_answer,
         "Check arithmetic, area/perimeter or word_problem with expression trees using prompt number indices."),
    Rule("visual.inputs.v1", "ensures", ("layout",), visible_inputs,
         "Keep positioned answer blanks on canvas and disjoint."),
    Rule("widget.values.v1", "ensures", ("renderer",), renderer_widgets,
         "Validate protractor, graph, geometry, voxel and solid widget values before display."),
    Rule("fraction.denominator.v1", "requires", ("slots",), _fraction_inputs,
         "Numeric denominators must be finite and nonzero."),
    Rule("fraction.numerator.v1", "requires", ("slots",), _numerator_alias,
         "Use num=0 for a zero numerator.", _repair_numerator),
    Rule("number_line.divisions.v1", "requires", ("slots",), _number_lines,
         "Use 1..40 integer divisions on a number line."),
    Rule("bundle.references.v1", "ensures", ("semantic", "layout", "renderer"),
         validate_contract_bundle, "Match problem IDs and cross-layer references."),
    Rule("answer.sync.v1", "ensures", ("semantic", "solvable"),
         validate_semantic_solvable_answer_match, "Match problem IDs and answers."),
    Rule("answer.bindings.v1", "ensures", ("layout", "semantic", "solvable"),
         _bindings, "Bind answers to the submitted slots."),
    Rule("prompt.multi_blank.v1", "ensures", ("semantic", "layout"),
         multi_blank_prompt, "Use separate blank slots when a prompt contains multiple □ blanks."),
    Rule("prompt.fraction_notation.v1", "ensures", ("semantic", "layout"),
         fraction_notation_prompt, "Use fraction slots instead of plain slash notation in prompts."),
    Rule("prompt.choice_format.v1", "ensures", ("semantic", "layout"),
         choice_format_prompt, "Use choices or choice slots for multiple-choice/selection prompts."),
    Rule("solid.component.v1", "ensures", ("semantic", "layout"),
         solid_component_usage, "Use solid widgets or an explicit math.reason instead of raw 3D line/polygon drawings."),
    Rule("prompt.visual_slot.v1", "ensures", ("semantic", "layout"),
         visual_slot_required, "Provide visual slots when a prompt references cards, figures, tables, or dialogs."),
    Rule("storage.roundtrip.v1", "invariants", ("before", "semantic", "solvable", "layout", "renderer"),
         _roundtrip, "Preserve all four JSON artifacts across save and reopen."),
)


def registry(rules):
    registered = {}
    for rule in rules:
        if rule.id in registered or rule.phase not in ("requires", "ensures", "invariants"):
            raise ValueError(f"Duplicate or invalid contract: {rule.id}")
        if rule.repair and (rule.phase != "requires" or rule.inputs != ("slots",)):
            raise ValueError(f"Only author slot repairs are supported: {rule.id}")
        registered[rule.id] = rule
    return registered


REGISTRY = registry(RULES)


def catalog():
    return [{"id": rule.id, "phase": rule.phase, "description": rule.description}
            for rule in REGISTRY.values()]


def evaluate(data, phase, *, enforce=False, operation="save"):
    """Only requested phases participate. Missing inputs never count as success."""
    checks = []
    for rule in REGISTRY.values():
        if rule.phase != phase:
            continue
        if phase == "invariants" and ("previous_layout" in rule.inputs) != (operation == "edit"):
            continue
        row = {"id": rule.id, "phase": phase, "status": "PASS"}
        missing = [key for key in rule.inputs if data.get(key) is None]
        if missing:
            row.update(status="NOT_CHECKED", message="missing " + ", ".join(missing))
        else:
            try:
                method = rule.check(*(data[key] for key in rule.inputs))
                if method:
                    row["method"] = method
                if method == "not_checked":
                    row.update(status="NOT_CHECKED", required=False,
                               message="자동 독립 풀이 범위 밖입니다.")
            except (Violation, CrossLayerValidationError, AnswerContractError) as exc:
                row.update(status="FAIL", message=str(exc))
            except Exception as exc:
                row.update(status="ERROR", message=f"{type(exc).__name__}: {exc}")
        checks.append(row)
    if not checks:
        raise ValueError(f"Unknown contract phase: {phase}")
    report = summarize(checks)
    if enforce and report["status"] != "PASS":
        raise ContractFailure(report)
    return report


def summarize(checks, *, include_optional=False):
    states = (r["status"] for r in checks if include_optional or r.get("required", True))
    status = max(states, key=("PASS", "NOT_CHECKED", "FAIL", "ERROR").index, default="NOT_CHECKED")
    return {"status": status, "checks": checks}


def prepare_slots(slots):
    """One bounded retry on a copy. No repair of mathematical values or answers."""
    report = evaluate({"slots": slots}, "requires")
    repairs = []
    if report["status"] != "PASS":
        failed = [REGISTRY[r["id"]] for r in report["checks"] if r["status"] != "PASS"]
        if report["status"] != "FAIL" or not all(rule.repair for rule in failed):
            raise ContractFailure(report)
        slots = deepcopy(slots)
        for rule in failed:
            try:
                repairs.extend(rule.repair(slots))
            except Violation as exc:
                raise ContractFailure(summarize([{"id": rule.id, "phase": rule.phase, "status": "FAIL",
                                                  "message": str(exc)}])) from exc
        report = evaluate({"slots": slots}, "requires", enforce=True)
    return slots, {**report, "repairs": repairs}
