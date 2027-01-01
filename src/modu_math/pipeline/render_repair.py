"""Deterministic, bounded rule-based repair proposals for failed render snapshots.

Follows Contract First & Minimal Patch:
- Never rewrites problem.dsl.py or modifies answers/semantics.
- Produces allow-listed layout override operations (move / expand_width / expand_height)
  targeting stable `source_ref` (or element `id`) for dry-run preview or draft application.
- Escalates ambiguous or large-overlap cases to `manual_review` instead of guessing.
"""
from __future__ import annotations

from copy import deepcopy
import math
from typing import Any

from . import author_contracts as contracts

ALLOWED_OPS = frozenset({"move", "expand_width", "expand_height"})
MOVABLE_KINDS = frozenset({"text_box", "flow_block", "canvas_choice", "input_control", "choice_control", "figure_svg"})
MAX_SHIFT_PX = 120
MAX_EXPAND_PX = 60


def _target_id(node: dict[str, Any]) -> str:
    return str(node.get("source_ref") or node.get("id") or "").strip()


def _bbox(node: dict[str, Any]) -> tuple[float, float, float, float]:
    b = node.get("bbox") or {}
    return (
        float(b.get("x") or 0.0),
        float(b.get("y") or 0.0),
        float(b.get("w") or 0.0),
        float(b.get("h") or 0.0),
    )


def propose_rule_repair(
    render_snapshot: dict[str, Any],
    *,
    verification: dict[str, Any] | None = None,
    max_operations: int = 5,
) -> dict[str, Any]:
    """Generate a dry-run rule-based layout patch proposal from a render snapshot."""
    report = verification or contracts.evaluate({"render_snapshot": render_snapshot}, "render")
    failed_checks = [c for c in report.get("checks", []) if c.get("status") == "FAIL"]
    failed_ids = [str(c["id"]) for c in failed_checks]

    meta = render_snapshot.get("problem_meta") or {}
    viewport = render_snapshot.get("viewport") or {}
    root = render_snapshot.get("root_bounds") or {}
    root_w = float(root.get("width") or viewport.get("container_width") or 390.0)
    root_h = float(root.get("height") or viewport.get("viewport_height") or 600.0)

    nodes = [n for n in (render_snapshot.get("nodes") or []) if isinstance(n, dict)]
    by_id = {str(n.get("id")): n for n in nodes if n.get("id")}

    if not failed_ids:
        return {
            "problem_id": str(meta.get("problem_key") or ""),
            "viewport": str(viewport.get("layout_type") or "unknown"),
            "failed_contracts": [],
            "strategy": "none",
            "operations": [],
            "manual_reasons": [],
            "preserve_semantics": True,
            "preserve_answer": True,
            "requires_review": False,
            "dry_run": True,
        }

    operations: list[dict[str, Any]] = []
    manual_reasons: list[str] = []
    touched_targets: set[str] = set()

    def add_op(op: dict[str, Any]) -> bool:
        if len(operations) >= max_operations:
            manual_reasons.append(f"max_operations({max_operations}) reached")
            return False
        if op.get("op") not in ALLOWED_OPS:
            return False
        operations.append(op)
        touched_targets.add(str(op["target"]))
        return True

    # 1. Clipped elements -> bounded shift inside root_bounds
    if "render.clipped.v1" in failed_ids:
        for node in nodes:
            if not node.get("clipped"):
                continue
            target = _target_id(node)
            kind = str(node.get("kind") or "")
            if not target or kind not in MOVABLE_KINDS:
                manual_reasons.append(f"clipped non-movable target: {target or kind}")
                continue
            x, y, w, h = _bbox(node)
            dx = 0
            dy = 0
            if x < 0:
                dx = math.ceil(-x) + 4
            elif x + w > root_w:
                shift = math.ceil((x + w) - root_w) + 4
                if x - shift >= 0:
                    dx = -shift
                else:
                    tag = "mobile_scroll_fallback" if node.get("scrollable_x") else "hard_clip_wider_than_root"
                    manual_reasons.append(f"{tag}: {target} (w={round(w, 1)} > root_w={round(root_w, 1)})")
                    continue
            if y < 0:
                dy = math.ceil(-y) + 4
            if abs(dx) > MAX_SHIFT_PX or abs(dy) > MAX_SHIFT_PX:
                manual_reasons.append(f"clipped shift exceeds bound ({dx},{dy}): {target}")
                continue
            if dx != 0 or dy != 0:
                add_op({
                    "op": "move",
                    "target": target,
                    "element_id": str(node.get("id") or ""),
                    "delta_x": dx,
                    "delta_y": dy,
                    "reason": "render.clipped.v1: keep element inside root bounds",
                })

    # 2. Overflow elements -> bounded width/height expansion when space allows
    if "render.overflow.v1" in failed_ids:
        for node in nodes:
            if not (node.get("overflow_x") or node.get("overflow_y")):
                continue
            target = _target_id(node)
            kind = str(node.get("kind") or "")
            if not target or kind not in ("text_box", "input_control", "choice_control"):
                manual_reasons.append(f"overflow non-expandable target: {target or kind}")
                continue
            x, y, w, h = _bbox(node)
            if node.get("overflow_x"):
                avail_right = max(0.0, root_w - (x + w) - 4.0)
                delta_w = min(MAX_EXPAND_PX, int(avail_right))
                if delta_w >= 8:
                    add_op({
                        "op": "expand_width",
                        "target": target,
                        "element_id": str(node.get("id") or ""),
                        "delta_w": delta_w,
                        "reason": "render.overflow.v1: relieve horizontal overflow",
                    })
                else:
                    manual_reasons.append(f"insufficient right margin for overflow_x: {target}")
            if node.get("overflow_y"):
                avail_bottom = max(0.0, root_h - (y + h) - 4.0)
                delta_h = min(MAX_EXPAND_PX, max(16, int(min(24, avail_bottom)))) if avail_bottom >= 12 else 0
                if delta_h >= 12:
                    add_op({
                        "op": "expand_height",
                        "target": target,
                        "element_id": str(node.get("id") or ""),
                        "delta_h": delta_h,
                        "reason": "render.overflow.v1: relieve vertical overflow",
                    })
                else:
                    manual_reasons.append(f"insufficient bottom margin for overflow_y: {target}")

    # 3. Overlap pairs -> minimal vertical separation on the lower movable node
    if "render.overlap.v1" in failed_ids:
        pairs = (render_snapshot.get("metrics") or {}).get("overlap_pairs") or []
        for pair in pairs:
            if not isinstance(pair, dict):
                continue
            node_a = by_id.get(str(pair.get("a") or ""))
            node_b = by_id.get(str(pair.get("b") or ""))
            if not node_a or not node_b:
                manual_reasons.append(f"overlap node missing: {pair.get('a')}<->{pair.get('b')}")
                continue

            ax, ay, aw, ah = _bbox(node_a)
            bx, by, bw, bh = _bbox(node_b)
            min_area = max(1.0, min(aw * ah, bw * bh))
            overlap_area = float(pair.get("area_px") or 0.0)
            if overlap_area / min_area > 0.55:
                manual_reasons.append(
                    f"large overlap ({round(overlap_area / min_area * 100)}%): {node_a.get('id')}<->{node_b.get('id')}"
                )
                continue

            # Pick the lower node to nudge downward; if non-movable, try the other node
            lower, upper = (node_b, node_a) if by >= ay else (node_a, node_b)
            mover = lower if str(lower.get("kind") or "") in MOVABLE_KINDS else upper
            if str(mover.get("kind") or "") not in MOVABLE_KINDS:
                manual_reasons.append(f"overlap pair non-movable: {node_a.get('id')}<->{node_b.get('id')}")
                continue

            target = _target_id(mover)
            if target in touched_targets:
                continue

            _, uy, _, uh = _bbox(upper)
            _, ly, _, _ = _bbox(lower)
            y_overlap = (uy + uh) - ly
            shift_y = math.ceil(max(4.0, y_overlap)) + 6
            if shift_y > MAX_SHIFT_PX:
                manual_reasons.append(f"overlap shift exceeds bound ({shift_y}px): {target}")
                continue
            delta_y = shift_y if mover is lower else -shift_y
            add_op({
                "op": "move",
                "target": target,
                "element_id": str(mover.get("id") or ""),
                "delta_x": 0,
                "delta_y": delta_y,
                "reason": f"render.overlap.v1: separate {node_a.get('id')} and {node_b.get('id')}",
            })

    strategy = "rule" if operations and not manual_reasons else ("hybrid" if operations else "manual_review")
    return {
        "problem_id": str(meta.get("problem_key") or ""),
        "viewport": str(viewport.get("layout_type") or "unknown"),
        "failed_contracts": failed_ids,
        "strategy": strategy,
        "operations": operations,
        "manual_reasons": manual_reasons,
        "preserve_semantics": True,
        "preserve_answer": True,
        "requires_review": True,
        "dry_run": True,
    }


def _to_finite_float(value: Any) -> float | None:
    if isinstance(value, bool):
        return None
    try:
        num = float(value)
        return num if math.isfinite(num) else None
    except (TypeError, ValueError):
        return None


def apply_layout_patch_to_renderer(
    renderer_data: dict[str, Any],
    operations: list[dict[str, Any]],
    *,
    scale_hint: float = 1.0,
) -> dict[str, Any]:
    """Apply allow-listed layout repair operations onto a deep copy of renderer_data.

    Guarantees:
    - Original `renderer_data` is never mutated.
    - Only positional/size attributes (x, y, cx, cy, x1, y1, x2, y2, width, height) are adjusted.
    - `interaction`, `text`, `source_ref`, and answer bindings remain untouched.
    - Rejects unknown operations or out-of-bound deltas.
    """
    if not isinstance(renderer_data, dict):
        raise ValueError("renderer_data must be a dict")
    if not math.isfinite(scale_hint) or scale_hint <= 0:
        raise ValueError("scale_hint must be a positive finite number")

    patched = deepcopy(renderer_data)
    elements = patched.get("elements")
    if not isinstance(elements, list):
        return {"renderer": patched, "applied": [], "skipped": [str(op.get("target")) for op in operations]}

    inv_scale = 1.0 / scale_hint
    applied: list[dict[str, Any]] = []
    skipped: list[str] = []

    for op in operations:
        kind = str(op.get("op") or "")
        target = str(op.get("target") or "").strip()
        element_id = str(op.get("element_id") or "").strip()
        if kind not in ALLOWED_OPS or not target:
            skipped.append(target or kind)
            continue

        matched = [
            el for el in elements
            if isinstance(el, dict)
            and (
                str(el.get("source_ref") or "").strip() == target
                or str(el.get("id") or "").strip() == target
                or (element_id and str(el.get("id") or "").strip() == element_id)
            )
        ]
        if not matched:
            skipped.append(target)
            continue

        if kind == "move":
            raw_dx = _to_finite_float(op.get("delta_x", 0))
            raw_dy = _to_finite_float(op.get("delta_y", 0))
            if raw_dx is None or raw_dy is None or abs(raw_dx) > MAX_SHIFT_PX or abs(raw_dy) > MAX_SHIFT_PX:
                skipped.append(target)
                continue
            dx = round(raw_dx * inv_scale, 2)
            dy = round(raw_dy * inv_scale, 2)
            for el in matched:
                attrs = el.setdefault("attributes", {})
                if not isinstance(attrs, dict):
                    continue
                for kx, ky in (("x", "y"), ("cx", "cy"), ("x1", "y1"), ("x2", "y2")):
                    vx = _to_finite_float(attrs.get(kx))
                    vy = _to_finite_float(attrs.get(ky))
                    if vx is not None:
                        attrs[kx] = round(vx + dx, 2)
                    if vy is not None:
                        attrs[ky] = round(vy + dy, 2)
            applied.append({"op": "move", "target": target, "matched_count": len(matched), "dx": dx, "dy": dy})

        elif kind == "expand_width":
            raw_dw = _to_finite_float(op.get("delta_w", 0))
            if raw_dw is None or raw_dw <= 0 or raw_dw > MAX_EXPAND_PX:
                skipped.append(target)
                continue
            dw = round(raw_dw * inv_scale, 2)
            for el in matched:
                attrs = el.setdefault("attributes", {})
                if not isinstance(attrs, dict):
                    continue
                vw = _to_finite_float(attrs.get("width"))
                if vw is not None and vw > 0:
                    attrs["width"] = round(vw + dw, 2)
            applied.append({"op": "expand_width", "target": target, "matched_count": len(matched), "dw": dw})

        elif kind == "expand_height":
            raw_dh = _to_finite_float(op.get("delta_h", 0))
            if raw_dh is None or raw_dh <= 0 or raw_dh > MAX_EXPAND_PX:
                skipped.append(target)
                continue
            dh = round(raw_dh * inv_scale, 2)
            for el in matched:
                attrs = el.setdefault("attributes", {})
                if not isinstance(attrs, dict):
                    continue
                vh = _to_finite_float(attrs.get("height"))
                if vh is not None and vh > 0:
                    attrs["height"] = round(vh + dh, 2)
            applied.append({"op": "expand_height", "target": target, "matched_count": len(matched), "dh": dh})

    return {"renderer": patched, "applied": applied, "skipped": skipped}
