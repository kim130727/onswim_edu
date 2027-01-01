"""Versioned authoring checks shared by Studio, offline saves and read-only audits."""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Callable

from .answer_contracts import AnswerContractError, validate_answer_slot_contract
from .prompt_contracts import (
    canvas_blank_binding,
    choice_format_prompt,
    fraction_notation_prompt,
    math_diagram_required,
    multi_blank_prompt,
    solid_component_usage,
    stem_canvas_split,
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


def _preset_inputs(slots):
    for index, entry in enumerate(slots):
        if not isinstance(entry, dict):
            continue
        kind = str(entry.get("kind", "")).strip().lower()
        path = f"slots[{index}]"
        if kind == "math_expr":
            items = entry.get("items")
            if not isinstance(items, list) or not items:
                raise Violation(f"INVALID_PRESET {path}: math_expr requires non-empty items")
            for i_idx, tok in enumerate(items):
                if isinstance(tok, dict) and str(tok.get("kind", "")).strip().lower() in ("fraction", "mixed_fraction"):
                    den = tok.get("den") if tok.get("den") is not None else tok.get("denominator")
                    if den is not None:
                        denominator_value(den, f"{path}.items[{i_idx}]")
        elif kind == "tape_diagram":
            segments = entry.get("segments")
            if not isinstance(segments, list) or not segments:
                raise Violation(f"INVALID_PRESET {path}: tape_diagram requires non-empty segments")
            for s_idx, seg in enumerate(segments):
                if not isinstance(seg, dict):
                    raise Violation(f"INVALID_PRESET {path}.segments[{s_idx}]: expected object")
                w = seg.get("weight", 1)
                if not isinstance(w, (int, float)) or isinstance(w, bool) or w <= 0:
                    raise Violation(f"INVALID_PRESET {path}.segments[{s_idx}]: weight must be > 0")
                parts = seg.get("parts", 1)
                if not isinstance(parts, int) or isinstance(parts, bool) or not (1 <= parts <= 40):
                    raise Violation(f"INVALID_PRESET {path}.segments[{s_idx}]: parts must be integer in 1..40")
        elif kind == "math_flow":
            nodes = entry.get("nodes")
            if not isinstance(nodes, list) or not nodes:
                raise Violation(f"INVALID_PRESET {path}: math_flow requires non-empty nodes")
            node_ids = {str(n.get("id") or f"n{i}") for i, n in enumerate(nodes) if isinstance(n, dict)}
            edges = entry.get("edges") or []
            if not isinstance(edges, list):
                raise Violation(f"INVALID_PRESET {path}: edges must be a list")
            for e_idx, edge in enumerate(edges):
                if not isinstance(edge, dict):
                    raise Violation(f"INVALID_PRESET {path}.edges[{e_idx}]: expected object")
                src, dst = str(edge.get("from") or ""), str(edge.get("to") or "")
                if src not in node_ids or dst not in node_ids:
                    raise Violation(f"INVALID_PRESET {path}.edges[{e_idx}]: unknown node ref {src!r}->{dst!r}")
        elif kind == "dialogue":
            speakers = entry.get("speakers")
            if not isinstance(speakers, list) or not speakers:
                raise Violation(f"INVALID_PRESET {path}: dialogue requires non-empty speakers")
            for s_idx, sp in enumerate(speakers):
                if not isinstance(sp, dict) or not str(sp.get("text") or "").strip():
                    raise Violation(f"INVALID_PRESET {path}.speakers[{s_idx}]: speaker text must be non-empty")
        elif kind == "arrow":
            x1, y1 = entry.get("x1", 0), entry.get("y1", 0)
            x2, y2 = entry.get("x2", 0), entry.get("y2", 0)
            if x1 == x2 and y1 == y2:
                raise Violation(f"INVALID_PRESET {path}: arrow requires distinct endpoints")


def _bindings(layout, semantic, solvable):
    validate_answer_slot_contract(layout=layout, semantic=semantic, solvable=solvable)


def _roundtrip(before, semantic, solvable, layout, renderer):
    for name, current in (("semantic", semantic), ("solvable", solvable),
                          ("layout", layout), ("renderer", renderer)):
        if current != before[name]:
            raise Violation(f"ROUNDTRIP_CHANGED {name}")


def _render_clipped(render_snapshot):
    if not isinstance(render_snapshot, dict):
        raise Violation("INVALID_RENDER_SNAPSHOT expected object")
    metrics = render_snapshot.get("metrics") or {}
    nodes = render_snapshot.get("nodes") or []
    clipped_ids = [str(n.get("id")) for n in nodes if isinstance(n, dict) and n.get("clipped")]
    count = int(metrics.get("clipped_count") or 0)
    if count > 0 or clipped_ids:
        sample = ", ".join(clipped_ids[:5]) if clipped_ids else f"count={count}"
        raise Violation(f"RENDER_CLIPPED {sample}")


def _render_overflow(render_snapshot):
    if not isinstance(render_snapshot, dict):
        raise Violation("INVALID_RENDER_SNAPSHOT expected object")
    metrics = render_snapshot.get("metrics") or {}
    nodes = render_snapshot.get("nodes") or []
    overflow_ids = [
        str(n.get("id")) for n in nodes
        if isinstance(n, dict) and (n.get("overflow_x") or n.get("overflow_y"))
    ]
    count = int(metrics.get("overflow_count") or 0)
    if count > 0 or overflow_ids:
        sample = ", ".join(overflow_ids[:5]) if overflow_ids else f"count={count}"
        raise Violation(f"RENDER_OVERFLOW {sample}")


def _render_overlap(render_snapshot):
    if not isinstance(render_snapshot, dict):
        raise Violation("INVALID_RENDER_SNAPSHOT expected object")
    metrics = render_snapshot.get("metrics") or {}
    pairs = metrics.get("overlap_pairs") or []
    count = int(metrics.get("overlap_count") or 0)
    if count > 0 or pairs:
        sample = ", ".join(
            f"{p.get('a')}<->{p.get('b')}({p.get('area_px')}px²)"
            for p in pairs[:3] if isinstance(p, dict)
        ) or f"count={count}"
        raise Violation(f"RENDER_OVERLAP {sample}")


def _render_broken_image(render_snapshot):
    if not isinstance(render_snapshot, dict):
        raise Violation("INVALID_RENDER_SNAPSHOT expected object")
    metrics = render_snapshot.get("metrics") or {}
    broken = metrics.get("broken_images") or []
    count = int(metrics.get("broken_image_count") or 0)
    if count > 0 or broken:
        sample = ", ".join(str(b) for b in broken[:5]) if broken else f"count={count}"
        raise Violation(f"RENDER_BROKEN_IMAGE {sample}")


INDEPENDENT_ANSWER_RULE = "answer.independent.v2"


RULES = (
    Rule("component.alias.v1", "requires", ("slots",), canonical_shapes,
         "Normalize rectangle/square, circle radius and redundant polygon closure.", normalize_shapes),
    Rule("layout.edit.v1", "invariants", ("previous_layout", "semantic", "layout"), check_edit,
         "Preserve declared shapes, fractions and number line intervals on layout edits."),
    Rule("geometry.inputs.v1", "requires", ("slots",), author_geometry,
         "Use positive dimensions, finite coordinates and nondegenerate shapes."),
    Rule("geometry.component.v1", "ensures", ("semantic", "layout"), layout_math,
         "Use math={object,slot_id} to bind rectangle/square to rect, triangle to polygon or circle to circle."),
    Rule(INDEPENDENT_ANSWER_RULE, "ensures", ("semantic",), independent_answer,
         "Check arithmetic, square/rectangle area or perimeter, triangle area (base,height), "
         "circle area (radius,pi='3.14') or word_problem expressions using prompt number indices."),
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
    Rule("preset.inputs.v1", "requires", ("slots",), _preset_inputs,
         "Validate math_expr, tape_diagram, math_flow, dialogue, and arrow preset inputs."),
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
    Rule("prompt.stem_canvas_split.v1", "ensures", ("semantic", "layout"),
         stem_canvas_split, "Keep question stem in slot.question without duplicating the full prompt in diagram text slots."),
    Rule("prompt.math_diagram.v1", "ensures", ("semantic", "layout"),
         math_diagram_required, "Place math expressions containing □ in diagram slots instead of prompt-only text."),
    Rule("answer.canvas_blank_binding.v1", "ensures", ("semantic", "layout", "renderer"),
         canvas_blank_binding, "Bind positioned non-decorative blank slots to answer input interactions and answer keys."),
    Rule("storage.roundtrip.v1", "invariants", ("before", "semantic", "solvable", "layout", "renderer"),
         _roundtrip, "Preserve all four JSON artifacts across save and reopen."),
    Rule("render.clipped.v1", "render", ("render_snapshot",),
         _render_clipped, "Keep all rendered elements within root bounds without clipping."),
    Rule("render.overflow.v1", "render", ("render_snapshot",),
         _render_overflow, "Prevent horizontal or vertical text/container overflow in rendered output."),
    Rule("render.overlap.v1", "render", ("render_snapshot",),
         _render_overlap, "Prevent unintended bounding-box overlaps between rendered elements."),
    Rule("render.broken_image.v1", "render", ("render_snapshot",),
         _render_broken_image, "Ensure all rendered images load without broken links (REN-005)."),
)


def registry(rules):
    registered = {}
    for rule in rules:
        if rule.id in registered or rule.phase not in ("requires", "ensures", "invariants", "render"):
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
