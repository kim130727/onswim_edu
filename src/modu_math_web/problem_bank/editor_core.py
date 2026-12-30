"""Apply the existing layout override and renderer pipeline to a trial revision."""

from copy import deepcopy
from dataclasses import replace
from math import cos, hypot, isfinite, pi, sin, sqrt
import re
from typing import Any

from modu_math.layout.editor_overrides import (
    _expand_fraction_override_slots,
    _normalize_slot_patch,
    apply_editor_overrides,
)
from modu_math.layout.validate import validate_layout_json
from modu_math.pipeline.author_contracts import evaluate, prepare_slots
from modu_math.renderer.compiler import compile_renderer_json
from modu_math.renderer.svg.render import render_svg
from modu_math_web.editor.services.build import _schema_validator

from .repository import Conflict, digest, encode

GEOMETRY = {"x", "y", "width", "height", "font_size"}
NUMERIC_STYLE_FIELDS = {
    "stroke_width",
    "border_width",
    "border_radius",
    "padding",
    "line_height",
    "opacity",
    "rx",
    "ry",
}
STRING_STYLE_FIELDS = {
    "font_family",
    "font_weight",
    "font_style",
    "align",
    "text_align",
    "color",
    "fill",
    "stroke",
    "background",
    "border_color",
}
BOOL_STYLE_FIELDS = {"visible"}
TEXT_STYLE_FIELDS = {
    "font_family",
    "font_weight",
    "font_style",
    "align",
    "text_align",
    "color",
    "line_height",
    "background",
    "border_color",
    "border_width",
    "border_radius",
    "padding",
    "opacity",
    "visible",
}
SHAPE_STYLE_FIELDS = {
    "fill",
    "stroke",
    "stroke_width",
    "opacity",
    "rx",
    "ry",
    "visible",
}
TEXT_KINDS = {"text", "text_box", "label"}
POSITION_KINDS = TEXT_KINDS | {
    "rect",
    "circle",
    "image",
    "table",
    "interactive_widget",
    "math",
    "blank",
}
SIZE_KINDS = POSITION_KINDS - {"text", "label", "circle"}


def patch_fields(kind):
    result = set()
    if kind in POSITION_KINDS:
        result.update({"x", "y"})
    if kind in SIZE_KINDS:
        result.update({"width", "height"})
    if kind in TEXT_KINDS or kind == "math":
        result.add("font_size")
        result.update(TEXT_STYLE_FIELDS)
    if kind in TEXT_KINDS:
        result.add("text")
    if kind in {"rect", "circle", "line", "polygon", "path", "blank"}:
        result.update(SHAPE_STYLE_FIELDS)
    return result


def candidate(repository, editor_id, revision, expected_digest, patches):
    current = repository.get(editor_id)
    if current["revision"] != revision or current["digest"] != expected_digest:
        raise Conflict(
            "Trial revision has changed. Reopen the problem and review the diff."
        )
    baseline = current["artifacts"]
    if not isinstance(patches, list) or len(patches) > 80:
        raise ValueError("Expected up to 80 layout patches")
    if not patches:
        return current, baseline, [], digest(encode([expected_digest, []]).encode())

    existing = {slot["id"]: slot for slot in baseline["layout"]["slots"]}
    overrides = {}
    for patch in patches:
        if not isinstance(patch, dict) or patch.get("op") != "update":
            raise ValueError("The trial supports updating existing components")
        target, value = patch.get("target"), patch.get("value")
        if (
            not isinstance(target, str)
            or target not in existing
            or not isinstance(value, dict)
            or not value
        ):
            raise ValueError("An existing layout slot and update values are required")
        slot = existing[target]
        content = slot["content"]
        fields = patch_fields(slot["kind"])
        # The browser sometimes includes unchanged fields in an update.
        value = {
            key: item
            for key, item in value.items()
            if key not in content or content[key] != item
        }
        if not set(value) <= fields:
            raise ValueError(
                f"Unsupported trial fields on {target}: {sorted(set(value) - fields)}"
            )
        for key, item in value.items():
            if key in GEOMETRY:
                if (
                    type(item) not in (int, float)
                    or not -10000 <= item <= 10000
                    or not isfinite(item)
                ):
                    raise ValueError(f"Expected a finite geometry value for {key}")
                if key in {"width", "height", "font_size"} and item <= 0:
                    raise ValueError(f"{key} must be positive")
            elif key in NUMERIC_STYLE_FIELDS:
                if (
                    type(item) not in (int, float)
                    or not 0 <= item <= 10000
                    or not isfinite(item)
                ):
                    raise ValueError(f"Expected a non-negative finite number for {key}")
            elif key in BOOL_STYLE_FIELDS:
                if not isinstance(item, bool):
                    raise ValueError(f"Expected a boolean for {key}")
            elif key in STRING_STYLE_FIELDS:
                if isinstance(item, int) and key == "font_weight" and 100 <= item <= 900:
                    continue
                if not isinstance(item, str) or len(item) > 200:
                    raise ValueError(f"Expected a valid style string for {key}")
            elif (
                not isinstance(item, str)
                or len(item) > 2000
                or "".join(item.split())
                != "".join(str(content.get("text", "")).split())
            ):
                raise ValueError(
                    "Trial text updates may change spacing while preserving the original characters"
                )
        if value:
            overrides.setdefault(target, {}).update(value)

    if not overrides:
        return (
            current,
            baseline,
            [],
            digest(encode([expected_digest, patches]).encode()),
        )
    layout = apply_editor_overrides(deepcopy(baseline["layout"]), {"slots": overrides})
    renderer = compile_renderer_json(layout)
    if "tutor_flow" in baseline["renderer"]:
        renderer["tutor_flow"] = baseline["renderer"]["tutor_flow"]
    if interactions(layout) != interactions(baseline["layout"]):
        raise ValueError("Edit changes the interaction contract")
    if interactions(renderer, "elements") != interactions(
        baseline["renderer"], "elements"
    ):
        raise ValueError("Edit changes the rendered interaction contract")
    compiled = {
        **baseline,
        "layout": layout,
        "renderer": renderer,
        "svg": "",
    }
    validate(compiled)
    evaluate({**compiled, "previous_layout": baseline["layout"]}, "invariants",
             operation="edit", enforce=True)
    before = {slot["id"]: slot for slot in baseline["layout"]["slots"]}
    diff = [
        {"target": slot["id"], "before": before.get(slot["id"]), "after": slot}
        for slot in layout["slots"]
        if before.get(slot["id"]) != slot
    ]
    if {entry["target"] for entry in diff} - overrides.keys() or set(before) != {
        slot["id"] for slot in layout["slots"]
    }:
        raise ValueError("The edit changes other layout slots")
    return (
        current,
        compiled,
        diff,
        digest(encode([expected_digest, patches, compiled]).encode()),
    )


def interactions(document, collection="slots"):
    return {
        slot["id"]: data["interaction"]
        for slot in document.get(collection, [])
        if (data := slot.get("content", slot)).get("interaction") is not None
    }


def validate_schemas(artifacts):
    semantic, solvable, layout, renderer = (
        artifacts[key] for key in ("semantic", "solvable", "layout", "renderer")
    )
    try:
        validate_layout_json(layout)
        _schema_validator("schema/semantic/semantic.v1.json").validate(semantic)
        _schema_validator("schema/renderer/renderer.v1.json").validate(renderer)
        version = solvable.get("schema", "").removeprefix("modu.solvable.")
        if version not in ("v1", "v1.1", "v1.2", "v1.3"):
            raise ValueError("Unsupported solvable schema")
        _schema_validator(f"schema/solvable/solvable.{version}.json").validate(solvable)
    except Exception as exc:
        raise ValueError(getattr(exc, "message", str(exc))) from exc


def validate(artifacts):
    validate_schemas(artifacts)
    evaluate(artifacts, "ensures", enforce=True)
    return {
        "schema": "passed",
        "answer_contract": "passed",
        "interaction_bindings": "passed",
    }


def _slot_kind_from_patch(value: dict) -> str:
    raw = str(value.get("kind") or value.get("type") or "text").strip()
    return raw or "text"


def _default_region_id(layout: dict) -> str:
    regions = layout.get("regions")
    if isinstance(regions, list) and regions:
        for preferred in ("region.diagram", "region.body", "region.canvas"):
            if any(isinstance(r, dict) and r.get("id") == preferred for r in regions):
                return preferred
        first = regions[0]
        if isinstance(first, dict) and isinstance(first.get("id"), str):
            return first["id"]
    return "region.body"


_CLEARABLE_OPTIONAL_FIELDS = {
    "interaction",
    "input_style",
    "flow_block",
    "opacity",
    "stroke_dasharray",
    "max_width",
    "semantic_role",
    "semantic_role_source",
}

_RENDERABLE_SLOT_KINDS = {
    "text",
    "text_box",
    "label",
    "rect",
    "line",
    "circle",
    "polygon",
    "path",
    "image",
    "icon",
    "avatar",
    "blank",
    "choice",
    "interactive_widget",
}


def _shift_slot_geometry(slot: dict, dx: float, dy: float) -> list[str]:
    """Shift a slot's absolute geometry by (dx, dy) in place."""
    content = slot.get("content")
    if not isinstance(content, dict):
        return []
    changed: list[str] = []
    for key, delta in (("x", dx), ("y", dy), ("cx", dx), ("cy", dy), ("x1", dx), ("y1", dy), ("x2", dx), ("y2", dy)):
        val = content.get(key)
        if delta and isinstance(val, (int, float)) and isfinite(val):
            content[key] = round(val + delta, 3)
            changed.append(key)
    points = content.get("points")
    if isinstance(points, list) and (dx or dy):
        shifted = []
        valid = True
        for pt in points:
            if isinstance(pt, (list, tuple)) and len(pt) == 2 and all(isinstance(v, (int, float)) for v in pt):
                shifted.append([round(pt[0] + dx, 3), round(pt[1] + dy, 3)])
            else:
                valid = False
                break
        if valid and shifted:
            content["points"] = shifted
            changed.append("points")
    return changed


def verify_compiled_artifacts(compiled: dict, *, require_answer_sync: bool = False) -> None:
    """Fail-fast integrity guard before persisting edited problem bank artifacts."""
    layout = compiled.get("layout")
    renderer = compiled.get("renderer")
    if not isinstance(layout, dict) or not isinstance(renderer, dict):
        raise ValueError("Compiled artifacts must include layout and renderer objects")

    slots = layout.get("slots")
    if not isinstance(slots, list):
        raise ValueError("Compiled layout.slots must be a list")

    elements = renderer.get("elements")
    if not isinstance(elements, list):
        raise ValueError("Compiled renderer.elements must be a list")

    rendered_refs: set[str] = set()
    for el in elements:
        if not isinstance(el, dict):
            continue
        for ref_key in ("source_ref", "slot_id", "id"):
            ref_val = el.get(ref_key)
            if isinstance(ref_val, str) and ref_val:
                rendered_refs.add(ref_val)
        refs = el.get("refs")
        if isinstance(refs, dict):
            slot_ref = refs.get("layout_slot_id")
            if isinstance(slot_ref, str) and slot_ref:
                rendered_refs.add(slot_ref)

    for slot in slots:
        if not isinstance(slot, dict):
            raise ValueError("Layout slot must be an object")
        slot_id = slot.get("id")
        kind = slot.get("kind")
        content = slot.get("content")
        if not isinstance(slot_id, str) or not slot_id or not isinstance(kind, str) or not kind:
            raise ValueError("Layout slot requires non-empty id and kind")
        if not isinstance(content, dict):
            raise ValueError(f"Layout slot {slot_id} requires a content object")
        if isinstance(content.get("content"), dict):
            raise ValueError(
                f"Layout slot {slot_id} has invalid nested content.content structure"
            )
        if kind not in _RENDERABLE_SLOT_KINDS or content.get("visible") is False:
            continue
        if kind in {"text", "text_box", "label"} and not str(content.get("text", "")).strip():
            continue
        if slot_id not in rendered_refs:
            raise ValueError(
                f"Layout slot {slot_id} ({kind}) did not produce any renderer element; save aborted to prevent data loss"
            )

    if require_answer_sync:
        layout_review = layout.get("answer_review")
        expected_mode = layout_review.get("mode") if isinstance(layout_review, dict) else None
        for artifact_name in ("semantic", "solvable"):
            artifact = compiled.get(artifact_name)
            if not isinstance(artifact, dict) or not isinstance(artifact.get("answer"), dict):
                raise ValueError(
                    f"Compiled {artifact_name}.answer must be an object after answer_review update"
                )
            presentation = artifact["answer"].get("presentation")
            review_meta = presentation.get("review") if isinstance(presentation, dict) else None
            if expected_mode and (not isinstance(review_meta, dict) or review_meta.get("mode") != expected_mode):
                raise ValueError(
                    f"Compiled {artifact_name}.answer.presentation.review.mode does not match saved review mode ({expected_mode})"
                )


def apply_editor_patches(repository, editor_id, revision, expected_digest, patches):
    """Apply full web-editor layout patches (add, update, delete, canvas) to SQLite."""
    current = repository.get(editor_id)
    if revision is not None and expected_digest is not None:
        if current["revision"] != revision or current["digest"] != expected_digest:
            raise Conflict(
                "Revision has changed. Reopen the problem and review the diff."
            )
    compiled, applied = compile_layout_patches(current["artifacts"], patches)
    return current, compiled, applied


_FRACTION_SUB_SUFFIXES = (".whole", ".num", ".bar", ".den")


def _fraction_sub_slots(slots: list[dict], target: str) -> list[dict]:
    """Return composite fraction sub-slots for `target` when `.num`, `.den`, and `.bar` exist."""
    expected = {f"{target}{suffix}" for suffix in _FRACTION_SUB_SUFFIXES}
    matched = [slot for slot in slots if slot.get("id") in expected]
    matched_ids = {slot.get("id") for slot in matched}
    if {f"{target}.num", f"{target}.den", f"{target}.bar"}.issubset(matched_ids):
        return matched
    return []


def _fraction_sub_slots_box(frac_sub: list[dict]) -> dict[str, float]:
    """Estimate the editor bounding box of composite fraction sub-slots."""
    by_id = {slot.get("id", ""): slot for slot in frac_sub}
    bar = next((s for sid, s in by_id.items() if sid.endswith(".bar")), None)
    num = next((s for sid, s in by_id.items() if sid.endswith(".num")), None)
    whole = next((s for sid, s in by_id.items() if sid.endswith(".whole")), None)
    bar_c = (bar or {}).get("content") or {}
    num_c = (num or {}).get("content") or {}
    whole_c = (whole or {}).get("content") or {}
    font_size = float(num_c.get("font_size") or 28)
    bar_x1 = float(bar_c.get("x1") or 0)
    bar_x2 = float(bar_c.get("x2") or (bar_x1 + 30))
    bar_y = float(bar_c.get("y1") or 0)
    min_x = min(bar_x1, bar_x2)
    max_x = max(bar_x1, bar_x2)
    if whole:
        whole_x = float(whole_c.get("x") or (min_x - font_size))
        min_x = min(min_x, whole_x - font_size * 0.5)
    height = max(50.0, round(font_size * 2.2, 2))
    width = max(36.0, round(max_x - min_x + 6.0, 2))
    return {
        "x": round(min_x - 3.0, 2),
        "y": round(bar_y - height / 2.0, 2),
        "width": width,
        "height": height,
    }


def _replace_slots_in_layout(
    layout: dict,
    slots: list[dict],
    remove_ids: set[str],
    replacement_slots: list[dict],
    region_id: str | None,
) -> list[dict]:
    """Replace `remove_ids` with `replacement_slots` in `slots`, regions, and reading_order."""
    insert_at: int | None = None
    for idx, slot in enumerate(slots):
        if slot.get("id") in remove_ids:
            insert_at = idx
            break
    kept = [slot for slot in slots if slot.get("id") not in remove_ids]
    if insert_at is None:
        next_slots = [*kept, *replacement_slots]
    else:
        next_slots = [*kept[:insert_at], *replacement_slots, *kept[insert_at:]]

    replacement_ids = [slot["id"] for slot in replacement_slots if isinstance(slot.get("id"), str)]
    for region in layout.get("regions") or []:
        if not isinstance(region, dict) or not isinstance(region.get("slot_ids"), list):
            continue
        r_ids = region["slot_ids"]
        r_insert: int | None = None
        for idx, sid in enumerate(r_ids):
            if sid in remove_ids:
                r_insert = idx
                break
        filtered = [sid for sid in r_ids if sid not in remove_ids]
        if region.get("id") == region_id and replacement_ids:
            if r_insert is not None:
                filtered = [*filtered[:r_insert], *replacement_ids, *filtered[r_insert:]]
            else:
                for sid in replacement_ids:
                    if sid not in filtered:
                        filtered.append(sid)
        region["slot_ids"] = filtered

    reading_order = layout.get("reading_order")
    if isinstance(reading_order, list):
        ro_insert: int | None = None
        for idx, sid in enumerate(reading_order):
            if sid in remove_ids:
                ro_insert = idx
                break
        filtered_ro = [sid for sid in reading_order if sid not in remove_ids]
        if ro_insert is not None and replacement_ids:
            filtered_ro = [*filtered_ro[:ro_insert], *replacement_ids, *filtered_ro[ro_insert:]]
        layout["reading_order"] = filtered_ro

    return next_slots


def _propagate_fraction_metadata(
    expanded_slots: list[dict],
    region_id: str | None,
    semantic_role: Any = None,
    semantic_role_source: Any = None,
) -> list[dict]:
    for slot in expanded_slots:
        if region_id:
            slot["region_id"] = region_id
        content = slot.setdefault("content", {})
        if isinstance(semantic_role, str) and semantic_role.strip():
            content["semantic_role"] = semantic_role
            if semantic_role_source in ("explicit", "inferred"):
                content["semantic_role_source"] = semantic_role_source
    return expanded_slots


def compile_layout_patches(baseline, patches):
    if not isinstance(patches, list):
        raise ValueError("Expected a list of layout patches")
    if not patches:
        return baseline, []

    layout = deepcopy(baseline["layout"])
    slots: list[dict] = list(layout.get("slots") or [])
    applied: list[dict] = []
    fallback_region = _default_region_id(layout)

    for patch in patches:
        if not isinstance(patch, dict):
            raise ValueError("Invalid patch object")
        op = patch.get("op")
        target = patch.get("target")
        value = patch.get("value")
        if not isinstance(target, str) or not target:
            raise ValueError("Patch target is required")

        if target == "__canvas__" and op == "update" and isinstance(value, dict):
            canvas = layout.setdefault("canvas", {})
            changed_fields = []
            for key in ("width", "height"):
                if key in value and isinstance(value[key], (int, float)) and isfinite(value[key]) and value[key] > 0:
                    canvas[key] = value[key]
                    changed_fields.append(key)
            if changed_fields:
                applied.append({"target": target, "op": "update", "fields": changed_fields})
            continue

        if op == "delete":
            before_len = len(slots)
            remove_ids = {target} if any(slot.get("id") == target for slot in slots) else set()
            if not remove_ids:
                frac_sub = _fraction_sub_slots(slots, target)
                remove_ids = {slot["id"] for slot in frac_sub if isinstance(slot.get("id"), str)}
            if remove_ids:
                slots = _replace_slots_in_layout(layout, slots, remove_ids, [], None)
            if len(slots) != before_len:
                applied.append({"target": target, "op": "delete", "fields": []})
            continue

        if op == "layer":
            if not isinstance(value, dict):
                raise ValueError(f"Layer patch for {target} requires a value dict")
            region_id = value.get("region_id")
            slot_ids = value.get("slot_ids")
            if not isinstance(region_id, str) or not isinstance(slot_ids, list):
                raise ValueError("Layer patch requires region_id and slot_ids")
            order_index = {sid: idx for idx, sid in enumerate(slot_ids) if isinstance(sid, str)}
            target_region = next(
                (r for r in (layout.get("regions") or []) if isinstance(r, dict) and r.get("id") == region_id),
                None,
            )
            region_member_ids = set(
                target_region.get("slot_ids") or []
                if isinstance(target_region, dict) and isinstance(target_region.get("slot_ids"), list)
                else []
            )
            def _in_region(slot: dict) -> bool:
                return slot.get("region_id") == region_id or slot.get("id") in region_member_ids
            region_slots = [slot for slot in slots if _in_region(slot)]
            region_slots.sort(key=lambda slot: order_index.get(slot.get("id", ""), len(order_index)))
            reordered = iter(region_slots)
            slots = [
                next(reordered) if _in_region(slot) else slot
                for slot in slots
            ]
            if isinstance(target_region, dict) and isinstance(target_region.get("slot_ids"), list):
                existing_region_ids = [sid for sid in target_region["slot_ids"] if isinstance(sid, str)]
                existing_region_ids.sort(key=lambda sid: order_index.get(sid, len(order_index)))
                target_region["slot_ids"] = existing_region_ids
            applied.append({"target": target, "op": "layer", "fields": ["region_id", "slot_ids"]})
            continue

        if op == "group":
            if not isinstance(value, dict):
                raise ValueError(f"Group patch for {target} requires a value dict")
            groups = list(layout.get("groups") or [])
            groups = [g for g in groups if isinstance(g, dict) and g.get("id") != target]
            groups.append({"id": target, **deepcopy(value)})
            layout["groups"] = groups
            applied.append({"target": target, "op": "group", "fields": sorted(value.keys())})
            continue

        if op == "ungroup":
            groups = list(layout.get("groups") or [])
            before_len = len(groups)
            groups = [g for g in groups if not (isinstance(g, dict) and g.get("id") == target)]
            if len(groups) != before_len:
                layout["groups"] = groups
                applied.append({"target": target, "op": "ungroup", "fields": []})
            continue

        if op == "add":
            if not isinstance(value, dict):
                raise ValueError(f"Add patch for {target} requires a value dict")
            kind = _slot_kind_from_patch(value)
            region_id = value.get("region_id") or fallback_region
            raw_fields: dict = {}
            nested_content = value.get("content")
            if isinstance(nested_content, dict):
                for k, v in nested_content.items():
                    if v is not None:
                        raw_fields[k] = v
            for k, v in value.items():
                if k in {"id", "kind", "type", "region_id", "content"}:
                    continue
                if v is not None:
                    raw_fields[k] = v
            normalized_value, _ = _normalize_slot_patch(kind, raw_fields)
            if kind == "polygon" and "d" in normalized_value and "points" not in normalized_value:
                kind = "path"
            content = {
                k: v
                for k, v in normalized_value.items()
                if k not in {"id", "kind", "type", "region_id"}
            }
            if kind in {"text", "text_box"}:
                expanded = _expand_fraction_override_slots(target, content)
                if expanded:
                    _propagate_fraction_metadata(
                        expanded,
                        region_id,
                        content.get("semantic_role"),
                        content.get("semantic_role_source"),
                    )
                    remove_ids = {target} | {f"{target}{suffix}" for suffix in _FRACTION_SUB_SUFFIXES}
                    slots = _replace_slots_in_layout(layout, slots, remove_ids, expanded, region_id)
                    applied.append({"target": target, "op": "add", "fields": sorted(content.keys())})
                    continue
            new_slot = {
                "id": target,
                "kind": kind,
                "prompt": str(value.get("prompt") or ""),
                "region_id": region_id,
                "content": content,
            }
            slots = [slot for slot in slots if slot.get("id") != target]
            slots.append(new_slot)
            for region in layout.get("regions") or []:
                if isinstance(region, dict) and region.get("id") == region_id:
                    r_slots = region.setdefault("slot_ids", [])
                    if isinstance(r_slots, list) and target not in r_slots:
                        r_slots.append(target)
                    break
            applied.append({"target": target, "op": "add", "fields": sorted(content.keys())})
            continue

        if op == "update":
            if not isinstance(value, dict):
                raise ValueError(f"Update patch for {target} requires a value dict")
            found = next((slot for slot in slots if slot.get("id") == target), None)
            has_move_delta = (
                "move_dx" in value or "move_dy" in value
            ) and set(value).issubset({"move_dx", "move_dy"})
            if has_move_delta:
                dx = float(value.get("move_dx") or 0)
                dy = float(value.get("move_dy") or 0)
                if not (isfinite(dx) and isfinite(dy)):
                    raise ValueError("move_dx and move_dy must be finite numbers")
                move_targets = (
                    [found]
                    if found is not None
                    else [slot for slot in slots if str(slot.get("id", "")).startswith(f"{target}.")]
                )
                if not move_targets:
                    raise ValueError(f"Layout slot not found: {target}")
                for target_slot in move_targets:
                    changed_fields = _shift_slot_geometry(target_slot, dx, dy)
                    if changed_fields:
                        applied.append(
                            {"target": target_slot["id"], "op": "update", "fields": sorted(changed_fields)}
                        )
                continue
            if found is None:
                frac_sub = _fraction_sub_slots(slots, target)
                if not frac_sub:
                    raise ValueError(f"Layout slot not found: {target}")
                raw_update = (
                    {**value["content"], **{k: v for k, v in value.items() if k != "content"}}
                    if isinstance(value.get("content"), dict)
                    else value
                )
                region_id = (
                    raw_update.get("region_id")
                    if isinstance(raw_update.get("region_id"), str) and raw_update.get("region_id")
                    else next(
                        (s.get("region_id") for s in frac_sub if isinstance(s.get("region_id"), str) and s.get("region_id")),
                        fallback_region,
                    )
                )
                num_slot = next((s for s in frac_sub if s.get("id") == f"{target}.num"), {})
                num_content = num_slot.get("content") if isinstance(num_slot.get("content"), dict) else {}
                sem_role = raw_update.get("semantic_role", num_content.get("semantic_role"))
                sem_role_source = raw_update.get("semantic_role_source", num_content.get("semantic_role_source"))

                effective_update = dict(raw_update)
                if any(k in effective_update for k in ("x", "y", "width", "height")):
                    box = _fraction_sub_slots_box(frac_sub)
                    for k, default_val in box.items():
                        effective_update.setdefault(k, default_val)

                remove_ids = {s["id"] for s in frac_sub if isinstance(s.get("id"), str)}
                expanded = _expand_fraction_override_slots(
                    target, effective_update, layout={**layout, "slots": slots}
                )
                if expanded:
                    _propagate_fraction_metadata(expanded, region_id, sem_role, sem_role_source)
                    slots = _replace_slots_in_layout(layout, slots, remove_ids, expanded, region_id)
                else:
                    normalized_value, _ = _normalize_slot_patch("text_box", effective_update)
                    new_content = {
                        k: v
                        for k, v in normalized_value.items()
                        if k not in {"id", "kind", "type", "region_id"}
                    }
                    new_slot = {
                        "id": target,
                        "kind": "text_box",
                        "prompt": "",
                        "region_id": region_id,
                        "content": new_content,
                    }
                    slots = _replace_slots_in_layout(layout, slots, remove_ids, [new_slot], region_id)
                applied.append({"target": target, "op": "update", "fields": sorted(raw_update.keys())})
                continue
            slot_kind = found.get("kind")
            raw_update = (
                {**value["content"], **{k: v for k, v in value.items() if k != "content"}}
                if isinstance(value.get("content"), dict)
                else value
            )
            normalized_value, _ = _normalize_slot_patch(slot_kind, raw_update)
            content = found.setdefault("content", {})
            if slot_kind == "polygon":
                if "points" in normalized_value:
                    content.pop("d", None)
                elif "d" in normalized_value:
                    found["kind"] = "path"
                    content.pop("points", None)
            changed = []
            for key, item in normalized_value.items():
                if key == "region_id" and isinstance(item, str):
                    if found.get("region_id") != item:
                        found["region_id"] = item
                        changed.append(key)
                    continue
                if key in {"id", "kind", "type"}:
                    continue
                if item is None and key in _CLEARABLE_OPTIONAL_FIELDS:
                    if key in content:
                        content.pop(key, None)
                        changed.append(key)
                    continue
                if content.get(key) != item:
                    content[key] = item
                    changed.append(key)
            if changed:
                applied.append({"target": target, "op": "update", "fields": sorted(changed)})
            continue

        raise ValueError(f"Unsupported patch operation: {op}")

    layout["slots"] = slots
    renderer = compile_renderer_json(layout)
    if "tutor_flow" in baseline.get("renderer", {}):
        renderer["tutor_flow"] = baseline["renderer"]["tutor_flow"]
    compiled = {
        **baseline,
        "layout": layout,
        "renderer": renderer,
        "svg": "",
    }
    verify_compiled_artifacts(compiled)
    if isinstance(compiled.get("semantic"), dict):
        evaluate({**compiled, "previous_layout": baseline["layout"]}, "invariants",
                 operation="edit", enforce=True)
    return compiled, applied


def apply_answer_review(
    repository,
    editor_id,
    review: dict,
    *,
    expected_revision: int | None = None,
    expected_digest: str | None = None,
):
    """Persist answer review settings into the problem bank revision."""
    current = repository.get(editor_id)
    if expected_revision is not None and expected_digest is not None:
        if current["revision"] != expected_revision or current["digest"] != expected_digest:
            raise Conflict("Revision has changed. Reopen the problem and review the diff.")
    compiled = compile_answer_review(current["artifacts"], review)
    return repository.save(
        current["editor_id"],
        expected_revision if expected_revision is not None else current["revision"],
        expected_digest if expected_digest is not None else current["digest"],
        compiled,
        [{"op": "answer_review", "review": review}],
        "editor",
        "Answer review update",
    )


def compile_answer_review(baseline, review):
    if not isinstance(review, dict):
        raise ValueError("Expected review settings object")
    from modu_math_web.editor.services.answer_review import (
        apply_answer_review as apply_canonical_answer_review,
        normalize_review,
    )

    normalized_review = normalize_review(review)
    layout = deepcopy(baseline["layout"])
    semantic = deepcopy(baseline["semantic"])
    solvable = deepcopy(baseline["solvable"])

    if isinstance(semantic, dict) and not isinstance(semantic.get("answer"), dict):
        semantic["answer"] = {}
    if isinstance(solvable, dict) and not isinstance(solvable.get("answer"), dict):
        solvable["answer"] = (
            deepcopy(semantic["answer"])
            if isinstance(semantic, dict) and isinstance(semantic.get("answer"), dict)
            else {}
        )

    semantic, solvable = apply_canonical_answer_review(
        semantic, solvable, normalized_review
    )
    layout["answer_review"] = deepcopy(normalized_review)

    renderer = compile_renderer_json(layout)
    if "tutor_flow" in baseline.get("renderer", {}):
        renderer["tutor_flow"] = baseline["renderer"]["tutor_flow"]
    compiled = {
        **baseline,
        "semantic": semantic,
        "solvable": solvable,
        "layout": layout,
        "renderer": renderer,
        "svg": "",
    }
    verify_compiled_artifacts(compiled, require_answer_sync=True)
    from modu_math.pipeline.math_contracts import independent_answer
    independent_answer(semantic)
    return compiled


def apply_tutor_flow(
    repository,
    editor_id,
    tutor_flow: list,
    *,
    expected_revision: int | None = None,
    expected_digest: str | None = None,
):
    """Persist tutor flow steps into the problem bank revision."""
    current = repository.get(editor_id)
    if expected_revision is not None and expected_digest is not None:
        if current["revision"] != expected_revision or current["digest"] != expected_digest:
            raise Conflict("Revision has changed. Reopen the problem and review the diff.")
    compiled = compile_tutor_flow(current["artifacts"], tutor_flow)
    return repository.save(
        current["editor_id"],
        expected_revision if expected_revision is not None else current["revision"],
        expected_digest if expected_digest is not None else current["digest"],
        compiled,
        [{"op": "tutor_flow", "steps": len(tutor_flow)}],
        "editor",
        "Tutor flow update",
    )


def compile_tutor_flow(baseline, tutor_flow):
    if not isinstance(tutor_flow, list):
        raise ValueError("Expected tutor_flow list")
    renderer = deepcopy(baseline["renderer"])
    renderer["tutor_flow"] = deepcopy(tutor_flow)
    return {**baseline, "renderer": renderer}


def build_new_problem_artifacts(problem_id: str, title: str):
    """Build initial artifacts and minimal DSL source for a newly created SQLite problem."""
    clean_title = (title or problem_id).strip() or problem_id
    default_answer = {
        "value": "",
        "answer_key": [],
        "choices": [],
        "blanks": [],
        "unit": "",
    }
    semantic = {
        "schema": "modu.semantic.v1",
        "problem_id": problem_id,
        "problem_type": "authored",
        "prompt": clean_title,
        "answer": deepcopy(default_answer),
    }
    solvable = {
        "schema": "modu.solvable.v1.2",
        "problem_id": problem_id,
        "answer_type": "short_answer",
        "answer": deepcopy(default_answer),
    }
    layout = {
        "schema": "modu.layout.v1",
        "problem_id": problem_id,
        "canvas": {"width": 720, "height": 540},
        "regions": [
            {
                "id": "region.header",
                "role": "stem",
                "flow": "vertical",
                "slot_ids": ["slot.title"],
                "x": 24,
                "y": 16,
                "width": 672,
                "height": 84,
            },
            {
                "id": "region.body",
                "role": "diagram",
                "flow": "free",
                "slot_ids": [],
                "x": 24,
                "y": 112,
                "width": 672,
                "height": 404,
            },
        ],
        "slots": [
            {
                "id": "slot.title",
                "kind": "text",
                "prompt": "",
                "region_id": "region.header",
                "content": {
                    "text": clean_title,
                    "x": 32,
                    "y": 32,
                    "font_size": 22,
                    "font_family": "Noto Sans KR",
                    "semantic_role": "question",
                    "semantic_role_source": "explicit",
                },
            }
        ],
    }
    renderer = compile_renderer_json(layout)
    dsl_source = (
        f'# Authored in SQLite Problem Bank\n'
        f'PROBLEM_ID = {problem_id!r}\n'
        f'TITLE = {clean_title!r}\n'
    )
    return {
        "semantic": semantic,
        "solvable": solvable,
        "layout": layout,
        "renderer": renderer,
        "svg": "",
    }, dsl_source


def _num(raw: Any, default: float = 0.0) -> float:
    try:
        val = float(raw)
        return val if val == val else default
    except (TypeError, ValueError):
        return default


def _opt_num(raw: Any) -> float | None:
    if raw is None or raw == "":
        return None
    try:
        val = float(raw)
        return val if val == val else None
    except (TypeError, ValueError):
        return None


def _opt_int(raw: Any) -> int | None:
    val = _opt_num(raw)
    return int(round(val)) if val is not None else None


def _opt_str(raw: Any) -> str | None:
    if raw is None:
        return None
    text = str(raw).strip()
    return text if text else None


_PATTERN_BLOCK_DEFAULTS: dict[str, tuple[str, str]] = {
    "hexagon": ("#FDE047", "#A16207"),
    "trapezoid": ("#F87171", "#991B1B"),
    "rhombus": ("#60A5FA", "#1E40AF"),
    "thin_rhombus": ("#FDBA74", "#9A3412"),
    "square": ("#FB923C", "#9A3412"),
    "triangle": ("#4ADE80", "#166534"),
}


def _rotate_points(
    points: list[tuple[float, float]], cx: float, cy: float, rotation_deg: float
) -> tuple[tuple[float, float], ...]:
    rad = rotation_deg * pi / 180.0
    c, s = cos(rad), sin(rad)
    return tuple(
        (round(cx + px * c - py * s, 2), round(cy + px * s + py * c, 2))
        for px, py in points
    )


def _expand_fraction_preset(
    slot_id: str,
    entry: dict[str, Any],
    *,
    default_x: float = 0.0,
    default_y: float = 0.0,
    default_font_size: int = 32,
    default_fill: str = "#1E293B",
    default_stroke: str = "#1E293B",
    default_semantic_role: str | None = None,
) -> list[Any]:
    from modu_math.dsl import fraction_slots

    num = str(
        entry.get("num") if entry.get("num") is not None else entry.get("numerator") or ""
    ).strip()
    den = str(
        entry.get("den") if entry.get("den") is not None else entry.get("denominator") or ""
    ).strip()
    if not num or not den:
        raise ValueError(f"fraction slot {slot_id!r} requires non-empty num and den")

    x = _num(entry.get("x"), default_x)
    y = _num(entry.get("y"), default_y)
    font_size = max(12, _opt_int(entry.get("font_size")) or default_font_size)
    max_chars = max(len(num), len(den), 1)
    bar_width = _opt_num(entry.get("bar_width")) or round(
        max(32.0, max_chars * font_size * 0.68 + 14.0), 1
    )
    gap = _opt_num(entry.get("gap"))
    if gap is not None:
        num_y = round(y - gap, 1)
        den_y = round(y + gap, 1)
    else:
        num_y = round(y - font_size * 0.35, 1)
        den_y = round(y + font_size * 0.95, 1)

    fill = _opt_str(entry.get("fill")) or default_fill
    stroke = _opt_str(entry.get("stroke")) or default_stroke
    stroke_width = _opt_num(entry.get("stroke_width")) or 2.2
    sem_role = _opt_str(entry.get("semantic_role")) or default_semantic_role

    return list(
        fraction_slots(
            id_prefix=slot_id,
            numerator=num,
            denominator=den,
            x=x,
            numerator_y=num_y,
            denominator_y=den_y,
            bar_y=y,
            bar_width=bar_width,
            font_size=font_size,
            fill=fill,
            stroke=stroke,
            stroke_width=stroke_width,
            semantic_role=sem_role,
        )
    )


def _expand_mixed_fraction_preset(
    slot_id: str,
    entry: dict[str, Any],
    *,
    default_x: float = 0.0,
    default_y: float = 0.0,
    default_font_size: int = 32,
    default_fill: str = "#1E293B",
    default_stroke: str = "#1E293B",
    default_semantic_role: str | None = None,
) -> list[Any]:
    from modu_math.dsl import TextSlot

    whole = str(entry.get("whole") if entry.get("whole") is not None else "").strip()
    num = str(
        entry.get("num") if entry.get("num") is not None else entry.get("numerator") or ""
    ).strip()
    den = str(
        entry.get("den") if entry.get("den") is not None else entry.get("denominator") or ""
    ).strip()
    if not whole or not num or not den:
        raise ValueError(
            f"mixed_fraction slot {slot_id!r} requires non-empty whole, num, and den"
        )

    x = _num(entry.get("x"), default_x)
    y = _num(entry.get("y"), default_y)
    font_size = max(12, _opt_int(entry.get("font_size")) or default_font_size)
    whole_font_size = max(
        12, _opt_int(entry.get("whole_font_size")) or int(round(font_size * 1.15))
    )
    whole_w = max(float(whole_font_size), len(whole) * whole_font_size * 0.62)
    max_chars = max(len(num), len(den), 1)
    bar_width = _opt_num(entry.get("bar_width")) or round(
        max(32.0, max_chars * font_size * 0.68 + 14.0), 1
    )
    whole_gap = _opt_num(entry.get("whole_gap"))
    if whole_gap is None:
        whole_gap = round(max(10.0, font_size * 0.42), 1)

    total_w = whole_w + whole_gap + bar_width
    if entry.get("align") == "left":
        left = x
    else:
        left = x - total_w * 0.5
    whole_x = round(left + whole_w * 0.5, 1)
    frac_x = round(left + whole_w + whole_gap + bar_width * 0.5, 1)
    whole_y = round(y + whole_font_size * 0.34, 1)

    fill = _opt_str(entry.get("fill")) or default_fill
    stroke = _opt_str(entry.get("stroke")) or default_stroke
    sem_role = _opt_str(entry.get("semantic_role")) or default_semantic_role

    whole_slot = TextSlot(
        id=f"{slot_id}.whole",
        text=whole,
        x=whole_x,
        y=whole_y,
        anchor="middle",
        font_size=whole_font_size,
        fill=fill,
        semantic_role=sem_role,
    )
    frac_entry = {
        **entry,
        "x": frac_x,
        "y": y,
        "font_size": font_size,
        "bar_width": bar_width,
        "fill": fill,
        "stroke": stroke,
        "semantic_role": sem_role,
    }
    return [whole_slot, *_expand_fraction_preset(slot_id, frac_entry)]


def _expand_choice_card_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    from modu_math.dsl import RectSlot, TextSlot

    x = _num(entry.get("x"))
    y = _num(entry.get("y"))
    has_frac = isinstance(entry.get("fraction"), dict) or isinstance(entry.get("mixed_fraction"), dict)
    font_size = max(14, _opt_int(entry.get("font_size")) or 38)
    default_h = max(112.0, round(font_size * 2.95)) if has_frac else max(76.0, round(font_size * 2.15))
    width = max(40.0, _num(entry.get("width"), 180.0))
    height = max(40.0, _num(entry.get("height"), default_h))
    rx = _opt_num(entry.get("rx"))
    ry = _opt_num(entry.get("ry"))
    radius = 12.0 if rx is None and ry is None else (rx if rx is not None else ry)
    fill = _opt_str(entry.get("fill")) or "#FFFFFF"
    stroke = _opt_str(entry.get("stroke")) or "#CBD5E1"
    stroke_width = _opt_num(entry.get("stroke_width")) or 2.0
    sem_role = _opt_str(entry.get("semantic_role"))
    text_fill = _opt_str(entry.get("text_fill")) or "#1E293B"

    expanded: list[Any] = [
        RectSlot(
            id=f"{slot_id}.box",
            x=x,
            y=y,
            width=width,
            height=height,
            rx=rx if rx is not None else radius,
            ry=ry if ry is not None else radius,
            fill=fill,
            stroke=stroke,
            stroke_width=stroke_width,
            stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
            semantic_role=sem_role,
        )
    ]

    label = _opt_str(entry.get("label"))
    if label:
        label_fs = max(14, _opt_int(entry.get("label_font_size")) or 30)
        label_fill = _opt_str(entry.get("label_fill")) or "#475569"
        label_y = (
            round(y + height * 0.5 + label_fs * 0.35, 1)
            if not has_frac and height <= 96.0
            else round(y + label_fs + 8.0, 1)
        )
        expanded.append(
            TextSlot(
                id=f"{slot_id}.label",
                text=label,
                x=round(x + 14.0, 1),
                y=label_y,
                anchor="start",
                font_size=label_fs,
                fill=label_fill,
                semantic_role=sem_role,
            )
        )

    content_cx = round(x + width * 0.5 + (8.0 if label and width < 160 else 0.0), 1)
    content_cy = round(y + height * 0.5 + (4.0 if label else 0.0), 1)

    if isinstance(entry.get("mixed_fraction"), dict):
        expanded.extend(
            _expand_mixed_fraction_preset(
                f"{slot_id}.mf",
                entry["mixed_fraction"],
                default_x=content_cx,
                default_y=content_cy,
                default_font_size=font_size,
                default_fill=text_fill,
                default_stroke=text_fill,
                default_semantic_role=sem_role,
            )
        )
    elif isinstance(entry.get("fraction"), dict):
        expanded.extend(
            _expand_fraction_preset(
                f"{slot_id}.frac",
                entry["fraction"],
                default_x=content_cx,
                default_y=content_cy,
                default_font_size=font_size,
                default_fill=text_fill,
                default_stroke=text_fill,
                default_semantic_role=sem_role,
            )
        )
    else:
        text = _opt_str(entry.get("text"))
        if text:
            expanded.append(
                TextSlot(
                    id=f"{slot_id}.text",
                    text=text,
                    x=content_cx,
                    y=round(content_cy + font_size * 0.35, 1),
                    anchor="middle",
                    align="center",
                    font_size=font_size,
                    fill=text_fill,
                    semantic_role=sem_role,
                )
            )

    return expanded


def _make_blank_slot(
    slot_id: str,
    entry: dict[str, Any],
    *,
    default_x: float | None = None,
    default_y: float | None = None,
    default_width: float = 58.0,
    default_height: float = 44.0,
) -> Any:
    from modu_math.dsl import BlankSlot

    bx = _opt_num(entry.get("x"))
    if bx is None:
        bx = default_x
    by = _opt_num(entry.get("y"))
    if by is None:
        by = default_y
    bw = _opt_num(entry.get("width"))
    if bw is None and bx is not None:
        bw = default_width
    bh = _opt_num(entry.get("height"))
    if bh is None and by is not None:
        bh = default_height
    decorative = bool(entry.get("decorative", False))
    raw_interaction = entry.get("interaction")
    interaction: dict[str, Any] | None
    if bx is not None and by is not None and not decorative:
        interaction = {"role": "answer", "type": "input", "include_in_submission": True}
        if isinstance(raw_interaction, dict):
            interaction.update(deepcopy(raw_interaction))
    elif isinstance(raw_interaction, dict):
        interaction = deepcopy(raw_interaction)
    else:
        interaction = None
    raw_input_style = entry.get("input_style")
    return BlankSlot(
        id=slot_id,
        answer_key=_opt_str(entry.get("answer_key")),
        placeholder=str(entry.get("placeholder") or ""),
        x=bx,
        y=by,
        width=bw,
        height=bh,
        fill=_opt_str(entry.get("fill")) or "#FFFFFF",
        stroke=_opt_str(entry.get("stroke")) or ("#38BDF8" if bx is not None else None),
        stroke_width=_opt_num(entry.get("stroke_width")) or (2.0 if bx is not None else None),
        decorative=decorative,
        interaction=interaction,
        input_style=deepcopy(raw_input_style) if isinstance(raw_input_style, dict) else None,
    )


def _expand_math_expr_preset(slot_id: str, entry: dict[str, Any]) -> tuple[list[Any], dict[str, float]]:
    """Expand a unified horizontal math expression (numbers, ops, fractions, mixed fractions, inline blanks)."""
    from modu_math.dsl import LineSlot, RectSlot, TextSlot

    raw_items = entry.get("items")
    if not isinstance(raw_items, list) or not raw_items:
        raise ValueError(f"math_expr slot {slot_id!r} requires non-empty items")

    x = _num(entry.get("x"), 120.0)
    y = _num(entry.get("y"), 200.0)
    font_size = max(14, _opt_int(entry.get("font_size")) or 32)
    gap = _num(entry.get("gap"), round(font_size * 0.44, 1))
    fill = _opt_str(entry.get("fill")) or "#1E293B"
    stroke = _opt_str(entry.get("stroke")) or "#1E293B"
    sem_role = _opt_str(entry.get("semantic_role"))

    cursor = x
    body_slots: list[Any] = []
    max_above = font_size * 0.65
    max_below = font_size * 0.55

    for idx, raw_tok in enumerate(raw_items):
        tok = {"kind": "text", "text": str(raw_tok)} if not isinstance(raw_tok, dict) else raw_tok
        tkind = str(tok.get("kind") or "text").strip().lower()
        tid = str(tok.get("id") or f"{slot_id}.t{idx}")

        if tkind in {"text", "op", "operator", "number"}:
            text = str(tok.get("text") or tok.get("value") or "")
            tfs = max(12, _opt_int(tok.get("font_size")) or font_size)
            tw = max(float(tfs) * 0.72, len(text) * tfs * 0.68)
            body_slots.append(
                TextSlot(
                    id=tid,
                    text=text,
                    x=round(cursor + tw * 0.5, 1),
                    y=round(y + tfs * 0.34, 1),
                    anchor="middle",
                    font_size=tfs,
                    fill=_opt_str(tok.get("fill")) or fill,
                    semantic_role=sem_role,
                )
            )
            cursor += tw + gap
        elif tkind == "blank":
            bw = max(32.0, _num(tok.get("width"), round(font_size * 1.85, 1)))
            bh = max(28.0, _num(tok.get("height"), round(font_size * 1.4, 1)))
            body_slots.append(
                _make_blank_slot(
                    tid,
                    tok,
                    default_x=round(cursor, 1),
                    default_y=round(y - bh * 0.5, 1),
                    default_width=bw,
                    default_height=bh,
                )
            )
            max_above = max(max_above, bh * 0.5 + 4.0)
            max_below = max(max_below, bh * 0.5 + 4.0)
            cursor += bw + gap
        elif tkind == "fraction":
            ffs = max(12, _opt_int(tok.get("font_size")) or max(14, int(round(font_size * 0.84))))
            has_num_blank = isinstance(tok.get("num_blank"), dict)
            has_den_blank = isinstance(tok.get("den_blank"), dict)
            if has_num_blank or has_den_blank:
                nb = tok.get("num_blank") if has_num_blank else {}
                db = tok.get("den_blank") if has_den_blank else {}
                bw = max(
                    _num(nb.get("width"), round(ffs * 1.75, 1)) if has_num_blank else 0.0,
                    _num(db.get("width"), round(ffs * 1.75, 1)) if has_den_blank else 0.0,
                    len(str(tok.get("num", tok.get("numerator", "")))) * ffs * 0.65 + 12.0,
                    len(str(tok.get("den", tok.get("denominator", "")))) * ffs * 0.65 + 12.0,
                    44.0,
                )
                bar_w = round(bw + 10.0, 1)
                cx = round(cursor + bar_w * 0.5, 1)
                body_slots.append(
                    LineSlot(
                        id=f"{tid}.bar",
                        x1=round(cx - bar_w * 0.5, 1),
                        y1=round(y, 1),
                        x2=round(cx + bar_w * 0.5, 1),
                        y2=round(y, 1),
                        stroke=_opt_str(tok.get("stroke")) or stroke,
                        stroke_width=2.2,
                        semantic_role=sem_role,
                    )
                )
                if has_num_blank:
                    nb_w = max(32.0, _num(nb.get("width"), round(ffs * 1.7, 1)))
                    nb_h = max(26.0, _num(nb.get("height"), round(ffs * 1.35, 1)))
                    nb_id = str(nb.get("id") or f"{tid}.num_blank")
                    body_slots.append(
                        _make_blank_slot(
                            nb_id,
                            nb,
                            default_x=round(cx - nb_w * 0.5, 1),
                            default_y=round(y - nb_h - 8.0, 1),
                            default_width=nb_w,
                            default_height=nb_h,
                        )
                    )
                    max_above = max(max_above, nb_h + 12.0)
                else:
                    num_txt = str(tok.get("num", tok.get("numerator", "")))
                    body_slots.append(
                        TextSlot(
                            id=f"{tid}.num",
                            text=num_txt,
                            x=cx,
                            y=round(y - 10.0, 1),
                            anchor="middle",
                            font_size=ffs,
                            fill=fill,
                            semantic_role=sem_role,
                        )
                    )
                    max_above = max(max_above, ffs + 14.0)
                if has_den_blank:
                    db_w = max(32.0, _num(db.get("width"), round(ffs * 1.7, 1)))
                    db_h = max(26.0, _num(db.get("height"), round(ffs * 1.35, 1)))
                    db_id = str(db.get("id") or f"{tid}.den_blank")
                    body_slots.append(
                        _make_blank_slot(
                            db_id,
                            db,
                            default_x=round(cx - db_w * 0.5, 1),
                            default_y=round(y + 8.0, 1),
                            default_width=db_w,
                            default_height=db_h,
                        )
                    )
                    max_below = max(max_below, db_h + 12.0)
                else:
                    den_txt = str(tok.get("den", tok.get("denominator", "")))
                    body_slots.append(
                        TextSlot(
                            id=f"{tid}.den",
                            text=den_txt,
                            x=cx,
                            y=round(y + ffs + 6.0, 1),
                            anchor="middle",
                            font_size=ffs,
                            fill=fill,
                            semantic_role=sem_role,
                        )
                    )
                    max_below = max(max_below, ffs + 12.0)
                cursor += bar_w + gap
            else:
                num_s = str(tok.get("num", tok.get("numerator", "")))
                den_s = str(tok.get("den", tok.get("denominator", "")))
                bar_w = _opt_num(tok.get("bar_width")) or round(max(32.0, max(len(num_s), len(den_s), 1) * ffs * 0.68 + 14.0), 1)
                cx = round(cursor + bar_w * 0.5, 1)
                body_slots.extend(
                    _expand_fraction_preset(
                        tid,
                        {**tok, "x": cx, "y": y, "font_size": ffs, "bar_width": bar_w},
                        default_fill=fill,
                        default_stroke=stroke,
                        default_semantic_role=sem_role,
                    )
                )
                max_above = max(max_above, ffs + 14.0)
                max_below = max(max_below, ffs + 12.0)
                cursor += bar_w + gap
        elif tkind == "mixed_fraction":
            ffs = max(12, _opt_int(tok.get("font_size")) or max(14, int(round(font_size * 0.84))))
            whole_s = str(tok.get("whole", ""))
            num_s = str(tok.get("num", tok.get("numerator", "")))
            den_s = str(tok.get("den", tok.get("denominator", "")))
            wfs = int(round(ffs * 1.15))
            whole_w = max(float(wfs), len(whole_s) * wfs * 0.62)
            bar_w = _opt_num(tok.get("bar_width")) or round(max(32.0, max(len(num_s), len(den_s), 1) * ffs * 0.68 + 14.0), 1)
            wgap = round(max(10.0, ffs * 0.42), 1)
            total_w = whole_w + wgap + bar_w
            body_slots.extend(
                _expand_mixed_fraction_preset(
                    tid,
                    {**tok, "x": cursor, "y": y, "align": "left", "font_size": ffs, "bar_width": bar_w},
                    default_fill=fill,
                    default_stroke=stroke,
                    default_semantic_role=sem_role,
                )
            )
            max_above = max(max_above, ffs + 14.0)
            max_below = max(max_below, ffs + 12.0)
            cursor += total_w + gap
        else:
            raise ValueError(f"unsupported math_expr item kind: {tkind!r}")

    expr_w = max(40.0, cursor - x - gap)
    bounds = {
        "x": round(x, 1),
        "y": round(y - max_above, 1),
        "width": round(expr_w, 1),
        "height": round(max_above + max_below, 1),
        "cx": round(x + expr_w * 0.5, 1),
        "cy": round(y, 1),
    }
    expanded: list[Any] = []
    if isinstance(entry.get("box"), dict):
        bcfg = entry["box"]
        px = _num(bcfg.get("padding_x"), 18.0)
        py = _num(bcfg.get("padding_y"), 12.0)
        rx = _num(bcfg.get("rx"), 10.0)
        bx = round(bounds["x"] - px, 1)
        by = round(bounds["y"] - py, 1)
        bw = round(bounds["width"] + 2.0 * px, 1)
        bh = round(bounds["height"] + 2.0 * py, 1)
        bounds.update(x=bx, y=by, width=bw, height=bh)
        expanded.append(
            RectSlot(
                id=f"{slot_id}.box",
                x=bx,
                y=by,
                width=bw,
                height=bh,
                rx=rx,
                ry=_num(bcfg.get("ry"), rx),
                fill=_opt_str(bcfg.get("fill")) or "#FDE2D8",
                stroke=_opt_str(bcfg.get("stroke")) or "none",
                stroke_width=_opt_num(bcfg.get("stroke_width")),
                semantic_role=sem_role,
            )
        )
    expanded.extend(body_slots)
    return expanded, bounds


def _expand_tape_diagram_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand a segmented tape/bar model with dividers and sky-blue dimension arcs."""
    from modu_math.dsl import LineSlot, RectSlot

    segments = entry.get("segments")
    if not isinstance(segments, list) or not segments:
        raise ValueError(f"tape_diagram slot {slot_id!r} requires non-empty segments")
    x = _num(entry.get("x"), 80.0)
    y = _num(entry.get("y"), 140.0)
    total_w = max(40.0, _num(entry.get("width"), 720.0))
    height = max(20.0, _num(entry.get("height"), 44.0))
    stroke = _opt_str(entry.get("stroke")) or "#334155"
    stroke_width = _opt_num(entry.get("stroke_width")) or 1.8
    sem_role = _opt_str(entry.get("semantic_role"))
    weights = [float(seg.get("weight", 1.0)) for seg in segments]
    total_weight = sum(weights)
    if total_weight <= 0:
        raise ValueError(f"tape_diagram slot {slot_id!r} requires positive segment weights")

    default_fills = ("#FBC8BD", "#A8D5A2", "#BFDBFE", "#FDE68A")
    expanded: list[Any] = []
    cur_x = x
    for idx, seg in enumerate(segments):
        seg_w = total_w * (weights[idx] / total_weight)
        fill = _opt_str(seg.get("fill")) or default_fills[idx % len(default_fills)]
        expanded.append(
            RectSlot(
                id=f"{slot_id}.seg{idx}",
                x=round(cur_x, 1),
                y=round(y, 1),
                width=round(seg_w, 1),
                height=round(height, 1),
                fill=fill,
                stroke=stroke,
                stroke_width=stroke_width,
                semantic_role=sem_role,
            )
        )
        parts = int(seg.get("parts", 1))
        div_style = str(seg.get("divider") or "solid").strip().lower()
        dash = "4 3" if div_style == "dashed" else None
        for p in range(1, parts):
            dx = round(cur_x + seg_w * (p / parts), 1)
            expanded.append(
                LineSlot(
                    id=f"{slot_id}.seg{idx}.div{p}",
                    x1=dx,
                    y1=round(y, 1),
                    x2=dx,
                    y2=round(y + height, 1),
                    stroke=stroke,
                    stroke_width=1.4,
                    stroke_dasharray=dash,
                    semantic_role=sem_role,
                )
            )
        top_label = _opt_str(seg.get("top_label"))
        if top_label:
            expanded.extend(
                _expand_dimension_arc_preset(
                    f"{slot_id}.seg{idx}.top_arc",
                    {
                        "x1": round(cur_x, 1),
                        "y1": round(y - 2.0, 1),
                        "x2": round(cur_x + seg_w, 1),
                        "y2": round(y - 2.0, 1),
                        "bulge": -min(36.0, max(18.0, seg_w * 0.08)),
                        "label": top_label,
                        "font_size": max(14, _opt_int(entry.get("font_size")) or 22),
                        "semantic_role": sem_role,
                    },
                )
            )
        bottom_groups = int(seg.get("bottom_groups") or 0)
        if bottom_groups >= 1:
            gw = seg_w / bottom_groups
            for g in range(bottom_groups):
                gx1 = round(cur_x + g * gw, 1)
                gx2 = round(cur_x + (g + 1) * gw, 1)
                expanded.extend(
                    _expand_dimension_arc_preset(
                        f"{slot_id}.seg{idx}.bot_arc{g}",
                        {
                            "x1": gx1,
                            "y1": round(y + height + 2.0, 1),
                            "x2": gx2,
                            "y2": round(y + height + 2.0, 1),
                            "bulge": min(28.0, max(14.0, gw * 0.12)),
                            "semantic_role": sem_role,
                        },
                    )
                )
        cur_x += seg_w
    return expanded


def _expand_math_flow_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand a math relation flowchart (math_expr nodes + curved labeled arrows + optional blanks)."""
    from modu_math.dsl import PathSlot, PolygonSlot, RectSlot, TextSlot

    nodes = entry.get("nodes")
    edges = entry.get("edges") or []
    if not isinstance(nodes, list) or not nodes:
        raise ValueError(f"math_flow slot {slot_id!r} requires non-empty nodes")

    sem_role = _opt_str(entry.get("semantic_role"))
    expanded: list[Any] = []
    if isinstance(entry.get("box"), dict):
        bcfg = entry["box"]
        rx = _num(bcfg.get("rx"), 16.0)
        expanded.append(
            RectSlot(
                id=f"{slot_id}.bg",
                x=_num(bcfg.get("x"), 60.0),
                y=_num(bcfg.get("y"), 80.0),
                width=max(80.0, _num(bcfg.get("width"), 780.0)),
                height=max(80.0, _num(bcfg.get("height"), 320.0)),
                rx=rx,
                ry=_num(bcfg.get("ry"), rx),
                fill=_opt_str(bcfg.get("fill")) or "#E8F5EC",
                stroke=_opt_str(bcfg.get("stroke")) or "none",
                stroke_width=_opt_num(bcfg.get("stroke_width")),
                semantic_role=sem_role,
            )
        )

    node_bounds: dict[str, dict[str, float]] = {}
    for n_idx, node in enumerate(nodes):
        nid = str(node.get("id") or f"n{n_idx}")
        nslots, nbounds = _expand_math_expr_preset(f"{slot_id}.{nid}", node)
        expanded.extend(nslots)
        node_bounds[nid] = nbounds

    for e_idx, edge in enumerate(edges):
        src = node_bounds.get(str(edge.get("from") or ""))
        dst = node_bounds.get(str(edge.get("to") or ""))
        if src is None or dst is None:
            raise ValueError(f"math_flow edge[{e_idx}] references unknown node")
        side = str(edge.get("side") or "bottom").strip().lower()
        if side == "left":
            x1, y1 = src["x"] - 10.0, src["cy"]
            x2, y2 = dst["x"] - 10.0, dst["cy"]
            default_bulge = -55.0
        elif side == "right":
            x1, y1 = src["x"] + src["width"] + 10.0, src["cy"]
            x2, y2 = dst["x"] + dst["width"] + 10.0, dst["cy"]
            default_bulge = 55.0
        else:
            x1, y1 = src["cx"], src["y"] + src["height"] + 6.0
            x2, y2 = dst["cx"], dst["y"] - 6.0
            default_bulge = 0.0

        dx, dy = x2 - x1, y2 - y1
        length = max(1.0, hypot(dx, dy))
        nx, ny = -dy / length, dx / length
        bulge = _num(edge.get("bulge"), default_bulge)
        mx, my = (x1 + x2) * 0.5, (y1 + y2) * 0.5
        cpx, cpy = mx + 2.0 * bulge * nx, my + 2.0 * bulge * ny
        stroke = _opt_str(edge.get("stroke")) or "#EF4444"
        stroke_width = _opt_num(edge.get("stroke_width")) or 2.2
        eid = f"{slot_id}.e{e_idx}"

        expanded.append(
            PathSlot(
                id=f"{eid}.curve",
                d=f"M {x1:.1f} {y1:.1f} Q {cpx:.1f} {cpy:.1f} {x2:.1f} {y2:.1f}",
                fill="none",
                stroke=stroke,
                stroke_width=stroke_width,
                semantic_role=sem_role,
            )
        )
        # Arrowhead tangent at t=1 is (x2 - cpx, y2 - cpy)
        tx, ty = x2 - cpx, y2 - cpy
        tlen = max(1e-6, hypot(tx, ty))
        ux, uy = tx / tlen, ty / tlen
        pnx, pny = -uy, ux
        hl, hw = 9.0, 3.5
        bx, by = x2 - ux * hl, y2 - uy * hl
        expanded.append(
            PolygonSlot(
                id=f"{eid}.head",
                points=(
                    (round(x2, 1), round(y2, 1)),
                    (round(bx + pnx * hw, 1), round(by + pny * hw, 1)),
                    (round(bx - pnx * hw, 1), round(by - pny * hw, 1)),
                ),
                fill=stroke,
                stroke="none",
                semantic_role=sem_role,
            )
        )

        # Midpoint label / fraction / blank
        lx = 0.25 * x1 + 0.5 * cpx + 0.25 * x2
        ly = 0.25 * y1 + 0.5 * cpy + 0.25 * y2
        unit_text = _opt_str(edge.get("unit"))
        efs = max(14, _opt_int(edge.get("font_size")) or 22)
        if isinstance(edge.get("blank"), dict):
            bcfg = edge["blank"]
            bw = max(36.0, _num(bcfg.get("width"), 62.0))
            bh = max(32.0, _num(bcfg.get("height"), 48.0))
            bid = str(bcfg.get("id") or f"{eid}.blank")
            expanded.append(
                _make_blank_slot(
                    bid,
                    bcfg,
                    default_x=round(lx - bw * 0.5, 1),
                    default_y=round(ly - bh * 0.5, 1),
                    default_width=bw,
                    default_height=bh,
                )
            )
            if unit_text:
                expanded.append(
                    TextSlot(
                        id=f"{eid}.unit",
                        text=unit_text,
                        x=round(lx + bw * 0.5 + 8.0, 1),
                        y=round(ly + efs * 0.34, 1),
                        anchor="start",
                        font_size=efs,
                        fill="#1E293B",
                        semantic_role=sem_role,
                    )
                )
        elif isinstance(edge.get("fraction"), dict):
            fcfg = edge["fraction"]
            f_num_s = str(fcfg.get("num", fcfg.get("numerator", "")))
            f_den_s = str(fcfg.get("den", fcfg.get("denominator", "")))
            f_bar_w = _opt_num(fcfg.get("bar_width")) or round(max(32.0, max(len(f_num_s), len(f_den_s), 1) * efs * 0.68 + 14.0), 1)
            expanded.extend(
                _expand_fraction_preset(
                    f"{eid}.frac",
                    {**fcfg, "x": round(lx, 1), "y": round(ly, 1), "font_size": efs, "bar_width": f_bar_w},
                    default_semantic_role=sem_role,
                )
            )
            if unit_text:
                expanded.append(
                    TextSlot(
                        id=f"{eid}.unit",
                        text=unit_text,
                        x=round(lx + f_bar_w * 0.5 + 10.0, 1),
                        y=round(ly + efs * 0.34, 1),
                        anchor="start",
                        font_size=efs,
                        fill="#1E293B",
                        semantic_role=sem_role,
                    )
                )
        elif _opt_str(edge.get("label")):
            lbl = f"{_opt_str(edge.get('label'))} {unit_text}".strip() if unit_text else str(edge["label"])
            expanded.append(
                TextSlot(
                    id=f"{eid}.label",
                    text=lbl,
                    x=round(lx, 1),
                    y=round(ly + efs * 0.34, 1),
                    anchor="middle",
                    font_size=efs,
                    fill="#1E293B",
                    semantic_role=sem_role,
                )
            )
    return expanded


def _render_watercolor_avatar_data_url(config: dict[str, Any]) -> str:
    """Render an editor_next watercolor avatar via Node Canvas with on-disk hash caching."""
    import hashlib
    import json
    import subprocess
    from pathlib import Path

    editor_dir = Path(__file__).resolve().parents[1] / "editor_next"
    script = editor_dir / "scripts" / "render-watercolor-avatar.mjs"
    payload = json.dumps(config, sort_keys=True, ensure_ascii=False)
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    cache_dir = Path(__file__).resolve().parents[3] / ".modu-cache" / "watercolor-avatars"
    cache_file = cache_dir / f"{digest}.txt"
    if cache_file.is_file():
        cached = cache_file.read_text(encoding="ascii").strip()
        if cached.startswith("data:image/"):
            return cached
    proc = subprocess.run(
        ["node", str(script)],
        input=payload.encode("utf-8"),
        cwd=editor_dir,
        capture_output=True,
        timeout=25,
        check=True,
    )
    data_url = proc.stdout.decode("ascii").strip()
    if not data_url.startswith("data:image/"):
        raise ValueError("watercolor avatar renderer returned invalid data URL")
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
        cache_file.write_text(data_url, encoding="ascii")
    except OSError:
        pass
    return data_url


def _rounded_speech_bubble_path(x: float, y: float, w: float, h: float, *, tail_side: str = "left") -> str:
    """Single closed rounded speech-bubble SVG path with an integrated pointer tail (no seam)."""
    r = min(28.0, w * 0.16, h * 0.35)
    x2, y2 = x + w, y + h
    if tail_side == "left":
        ty = y + h * 0.52
        return (
            f"M {x + r:.1f} {y:.1f} "
            f"L {x2 - r:.1f} {y:.1f} Q {x2:.1f} {y:.1f} {x2:.1f} {y + r:.1f} "
            f"L {x2:.1f} {y2 - r:.1f} Q {x2:.1f} {y2:.1f} {x2 - r:.1f} {y2:.1f} "
            f"L {x + r:.1f} {y2:.1f} Q {x:.1f} {y2:.1f} {x:.1f} {y2 - r:.1f} "
            f"L {x:.1f} {ty + 12:.1f} L {x - 22:.1f} {ty:.1f} L {x:.1f} {ty - 12:.1f} "
            f"L {x:.1f} {y + r:.1f} Q {x:.1f} {y:.1f} {x + r:.1f} {y:.1f} Z"
        )
    if tail_side == "right":
        ty = y + h * 0.52
        return (
            f"M {x + r:.1f} {y:.1f} "
            f"L {x2 - r:.1f} {y:.1f} Q {x2:.1f} {y:.1f} {x2:.1f} {y + r:.1f} "
            f"L {x2:.1f} {ty - 12:.1f} L {x2 + 22:.1f} {ty:.1f} L {x2:.1f} {ty + 12:.1f} "
            f"L {x2:.1f} {y2 - r:.1f} Q {x2:.1f} {y2:.1f} {x2 - r:.1f} {y2:.1f} "
            f"L {x + r:.1f} {y2:.1f} Q {x:.1f} {y2:.1f} {x:.1f} {y2 - r:.1f} "
            f"L {x:.1f} {y + r:.1f} Q {x:.1f} {y:.1f} {x + r:.1f} {y:.1f} Z"
        )
    # bottom pointer (for multi-speaker stacked above avatars)
    tx = x + w * 0.5
    return (
        f"M {x + r:.1f} {y:.1f} "
        f"L {x2 - r:.1f} {y:.1f} Q {x2:.1f} {y:.1f} {x2:.1f} {y + r:.1f} "
        f"L {x2:.1f} {y2 - r:.1f} Q {x2:.1f} {y2:.1f} {x2 - r:.1f} {y2:.1f} "
        f"L {tx + 12:.1f} {y2:.1f} L {tx:.1f} {y2 + 20:.1f} L {tx - 12:.1f} {y2:.1f} "
        f"L {x + r:.1f} {y2:.1f} Q {x:.1f} {y2:.1f} {x:.1f} {y2 - r:.1f} "
        f"L {x:.1f} {y + r:.1f} Q {x:.1f} {y:.1f} {x + r:.1f} {y:.1f} Z"
    )


def _expand_dialogue_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand character dialogue using Open Peeps semantic URIs (avatar://peeps?...) and rounded speech bubbles."""
    from modu_math.avatar import BOY_DEFAULT_HEADS, GIRL_DEFAULT_HEADS, encode_peeps_uri
    from modu_math.dsl import ImageSlot, PathSlot, TextBoxSlot, TextSlot

    speakers = entry.get("speakers")
    if not isinstance(speakers, list) or not speakers:
        raise ValueError(f"dialogue slot {slot_id!r} requires non-empty speakers")

    seed = int(entry.get("seed") or 0)
    count = len(speakers)
    expanded: list[Any] = []

    for idx, sp in enumerate(speakers):
        name = str(sp.get("name") or "").strip()
        text = str(sp.get("text") or "").strip()
        if not text:
            raise ValueError(f"dialogue speaker[{idx}] requires non-empty text")
        raw_gender = str(sp.get("gender") or "random").strip().lower()
        h_val = sum(ord(ch) for ch in f"{slot_id}:{name}:{idx}:{seed}")
        gender = ("girl" if h_val % 2 else "boy") if raw_gender not in {"boy", "girl"} else raw_gender

        default_heads = GIRL_DEFAULT_HEADS if gender == "girl" else BOY_DEFAULT_HEADS
        peeps_cfg: dict[str, Any] = {
            "seed": str(sp.get("seed") or name or f"{slot_id}_{idx}_{seed}"),
            "head": sp.get("head") or default_heads[h_val % len(default_heads)],
            "face": sp.get("face") or "smile",
            "accessories": sp.get("accessories") or "none",
            "clothingColor": sp.get("clothingColor") or "ffffff",
            "skinColor": sp.get("skinColor") or "ffffff",
        }
        avatar_href = encode_peeps_uri(peeps_cfg)

        if count == 1:
            avatar_w, avatar_h = 154.0, 224.0
            char_cx = _num(sp.get("cx"), 185.0)
            char_y = _num(sp.get("cy"), 118.0)
            bubble_w = _num(sp.get("bubble_width"), 450.0)
            bubble_h = _num(sp.get("bubble_height"), 136.0)
            bubble_cx = _num(sp.get("bubble_cx"), 520.0)
            bubble_cy = _num(sp.get("bubble_cy"), 215.0)
            tail_side = "left" if char_cx < bubble_cx else "right"
        else:
            step = 800.0 / count
            avatar_w, avatar_h = 128.0, 186.0
            char_cx = _num(sp.get("cx"), round(50.0 + step * (idx + 0.5), 1))
            char_y = _num(sp.get("cy"), 245.0)
            bubble_w = _num(sp.get("bubble_width"), min(340.0, round(step - 28.0, 1)))
            bubble_h = _num(sp.get("bubble_height"), 118.0)
            bubble_cx = _num(sp.get("bubble_cx"), char_cx)
            bubble_cy = _num(sp.get("bubble_cy"), 155.0)
            tail_side = "bottom"

        bx = round(bubble_cx - bubble_w / 2.0, 1)
        by = round(bubble_cy - bubble_h / 2.0, 1)
        prefix = f"{slot_id}.sp{idx}"

        expanded.append(
            ImageSlot(
                id=f"{prefix}.avatar",
                href=avatar_href,
                x=round(char_cx - avatar_w / 2.0, 1),
                y=round(char_y, 1),
                width=avatar_w,
                height=avatar_h,
                preserve_aspect_ratio="xMidYMid meet",
                semantic_role="diagram",
            )
        )
        expanded.append(
            PathSlot(
                id=f"{prefix}.balloon.body",
                d=_rounded_speech_bubble_path(bx, by, bubble_w, bubble_h, tail_side=tail_side),
                fill="#FFFFFF",
                stroke=_opt_str(sp.get("bubble_stroke")) or "#9C8468",
                stroke_width=2.0,
                semantic_role="diagram",
            )
        )
        expanded.append(
            TextBoxSlot(
                id=f"{prefix}.balloon.text",
                text=text,
                x=round(bx + 22.0, 1),
                y=round(by + 16.0, 1),
                width=round(bubble_w - 44.0, 1),
                height=round(bubble_h - 32.0, 1),
                align="center",
                valign="middle",
                font_size=max(16, _opt_int(sp.get("font_size")) or 21),
                fill="#1E293B",
                semantic_role="diagram_label",
            )
        )
        if name:
            expanded.append(
                TextSlot(
                    id=f"{prefix}.name",
                    text=name,
                    x=round(char_cx, 1),
                    y=round(char_y + avatar_h + 24.0, 1),
                    anchor="middle",
                    font_size=19,
                    fill="#1E293B",
                )
            )
    return expanded


def _expand_illustration_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand an illustration preset (asset/tags) into a clean ImageSlot using illus:// semantic URI."""
    from modu_math.avatar import resolve_illustration
    from modu_math.dsl import ImageSlot

    query = str(entry.get("asset") or entry.get("tags") or entry.get("scene") or "").strip()
    resolved = resolve_illustration(query)
    if not resolved:
        raise ValueError(f"illustration slot {slot_id!r}: unknown asset/tags {query!r}")
    nat_w = float(resolved.get("width") or 240.0)
    nat_h = float(resolved.get("height") or 200.0)
    w = _num(entry.get("width"), min(320.0, nat_w))
    h = _num(entry.get("height"), round(w * nat_h / max(1.0, nat_w), 1))
    x = _num(entry.get("x"), round((860.0 - w) / 2.0, 1))
    y = _num(entry.get("y"), 140.0)
    return [
        ImageSlot(
            id=f"{slot_id}.img",
            href=str(resolved["uri"]),
            x=x,
            y=y,
            width=w,
            height=h,
            preserve_aspect_ratio="xMidYMid meet",
            semantic_role="diagram",
        )
    ]


def _expand_arrow_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand a callout arrow into a shortened shaft LineSlot plus filled arrowhead PolygonSlot(s)."""
    from modu_math.dsl import LineSlot, PolygonSlot

    x1 = _num(entry.get("x1"), 0.0)
    y1 = _num(entry.get("y1"), 0.0)
    x2 = _num(entry.get("x2"), 80.0)
    y2 = _num(entry.get("y2"), 0.0)
    dx, dy = x2 - x1, y2 - y1
    length = hypot(dx, dy)
    if length < 1e-6:
        raise ValueError(f"arrow slot {slot_id!r} requires distinct endpoints")
    ux, uy = dx / length, dy / length
    nx, ny = -uy, ux

    stroke = _opt_str(entry.get("stroke")) or "#DB2777"
    stroke_width = _opt_num(entry.get("stroke_width")) or 2.0
    stroke_dasharray = _opt_str(entry.get("stroke_dasharray"))
    sem_role = _opt_str(entry.get("semantic_role"))
    head_len = min(length * 0.45, max(5.0, _num(entry.get("head_length"), 9.5)))
    head_w = max(3.0, _num(entry.get("head_width"), 7.0))
    arrow_end = bool(entry.get("arrow_end", True))
    arrow_start = bool(entry.get("arrow_start", False))

    sx1 = x1 + ux * (head_len * 0.65) if arrow_start else x1
    sy1 = y1 + uy * (head_len * 0.65) if arrow_start else y1
    sx2 = x2 - ux * (head_len * 0.65) if arrow_end else x2
    sy2 = y2 - uy * (head_len * 0.65) if arrow_end else y2

    expanded: list[Any] = [
        LineSlot(
            id=f"{slot_id}.shaft",
            x1=round(sx1, 1),
            y1=round(sy1, 1),
            x2=round(sx2, 1),
            y2=round(sy2, 1),
            stroke=stroke,
            stroke_width=stroke_width,
            stroke_dasharray=stroke_dasharray,
            semantic_role=sem_role,
        )
    ]
    if arrow_end:
        bx, by = x2 - ux * head_len, y2 - uy * head_len
        hw = head_w * 0.5
        expanded.append(
            PolygonSlot(
                id=f"{slot_id}.head",
                points=(
                    (round(x2, 1), round(y2, 1)),
                    (round(bx + nx * hw, 1), round(by + ny * hw, 1)),
                    (round(bx - nx * hw, 1), round(by - ny * hw, 1)),
                ),
                fill=stroke,
                stroke="none",
                semantic_role=sem_role,
            )
        )
    if arrow_start:
        bx, by = x1 + ux * head_len, y1 + uy * head_len
        hw = head_w * 0.5
        expanded.append(
            PolygonSlot(
                id=f"{slot_id}.head_start",
                points=(
                    (round(x1, 1), round(y1, 1)),
                    (round(bx + nx * hw, 1), round(by + ny * hw, 1)),
                    (round(bx - nx * hw, 1), round(by - ny * hw, 1)),
                ),
                fill=stroke,
                stroke="none",
                semantic_role=sem_role,
            )
        )
    return expanded


def _expand_right_angle_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand a right-angle square marker at vertex (x, y) into a PathSlot."""
    from modu_math.dsl import PathSlot

    vx = _num(entry.get("x"), _num(entry.get("vx"), 0.0))
    vy = _num(entry.get("y"), _num(entry.get("vy"), 0.0))
    size = max(4.0, _num(entry.get("size"), 10.0))
    quadrant = str(entry.get("quadrant") or "bl").strip().lower()
    dirs = {
        "tr": ((1.0, 0.0), (0.0, -1.0)),
        "tl": ((-1.0, 0.0), (0.0, -1.0)),
        "br": ((1.0, 0.0), (0.0, 1.0)),
        "bl": ((-1.0, 0.0), (0.0, 1.0)),
    }
    (u1x, u1y), (u2x, u2y) = dirs.get(quadrant, dirs["bl"])
    p1x, p1y = vx + u1x * size, vy + u1y * size
    cx, cy = vx + (u1x + u2x) * size, vy + (u1y + u2y) * size
    p2x, p2y = vx + u2x * size, vy + u2y * size
    stroke = _opt_str(entry.get("stroke")) or "#EC4899"
    stroke_width = _opt_num(entry.get("stroke_width")) or 1.6
    sem_role = _opt_str(entry.get("semantic_role"))
    return [
        PathSlot(
            id=f"{slot_id}.mark",
            d=f"M {p1x:.1f} {p1y:.1f} L {cx:.1f} {cy:.1f} L {p2x:.1f} {p2y:.1f}",
            fill="none",
            stroke=stroke,
            stroke_width=stroke_width,
            semantic_role=sem_role,
        )
    ]


def _expand_dimension_arc_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    """Expand a textbook sky-blue dashed dimension arc with a centered label or fraction."""
    from modu_math.dsl import PathSlot, TextSlot

    x1 = _num(entry.get("x1"), 0.0)
    y1 = _num(entry.get("y1"), 0.0)
    x2 = _num(entry.get("x2"), 120.0)
    y2 = _num(entry.get("y2"), 0.0)
    dx = x2 - x1
    dy = y2 - y1
    length = hypot(dx, dy)
    if length < 1e-6:
        raise ValueError(f"dimension_arc slot {slot_id!r} requires distinct endpoints")

    bulge = _opt_num(entry.get("bulge"))
    if bulge is None:
        bulge = round(min(48.0, max(18.0, length * 0.14)), 1)
    nx, ny = -dy / length, dx / length
    mx, my = (x1 + x2) * 0.5, (y1 + y2) * 0.5
    # Control point so B(0.5) = M + bulge * N
    cpx = mx + 2.0 * bulge * nx
    cpy = my + 2.0 * bulge * ny

    def bezier(t: float) -> tuple[float, float]:
        u = 1.0 - t
        return (
            u * u * x1 + 2.0 * u * t * cpx + t * t * x2,
            u * u * y1 + 2.0 * u * t * cpy + t * t * y2,
        )

    stroke = _opt_str(entry.get("stroke")) or "#38BDF8"
    stroke_width = _opt_num(entry.get("stroke_width")) or 2.2
    stroke_dasharray = _opt_str(entry.get("stroke_dasharray")) or "5 4"
    text_fill = _opt_str(entry.get("text_fill")) or "#1E293B"
    sem_role = _opt_str(entry.get("semantic_role"))
    font_size = max(14, _opt_int(entry.get("font_size")) or 28)
    label_pos = min(0.82, max(0.18, _num(entry.get("label_pos"), 0.5)))
    label_text = _opt_str(entry.get("label")) or _opt_str(entry.get("text"))
    unit_text = _opt_str(entry.get("unit"))

    expanded: list[Any] = [
        PathSlot(
            id=f"{slot_id}.arc",
            d=f"M {x1:.1f} {y1:.1f} Q {cpx:.1f} {cpy:.1f} {x2:.1f} {y2:.1f}",
            fill="none",
            stroke=stroke,
            stroke_width=stroke_width,
            stroke_dasharray=stroke_dasharray,
            semantic_role=sem_role,
        )
    ]

    lx, ly = bezier(label_pos)
    if isinstance(entry.get("mixed_fraction"), dict):
        fx = lx - (font_size * 0.45 if unit_text else 0.0)
        expanded.extend(
            _expand_mixed_fraction_preset(
                f"{slot_id}.mf",
                entry["mixed_fraction"],
                default_x=fx,
                default_y=ly,
                default_font_size=font_size,
                default_fill=text_fill,
                default_stroke=text_fill,
                default_semantic_role=sem_role,
            )
        )
        if unit_text:
            expanded.append(
                TextSlot(
                    id=f"{slot_id}.unit",
                    text=unit_text,
                    x=round(fx + font_size * 1.45, 1),
                    y=round(ly + font_size * 0.32, 1),
                    anchor="start",
                    font_size=font_size,
                    fill=text_fill,
                    semantic_role=sem_role,
                )
            )
    elif isinstance(entry.get("fraction"), dict):
        fx = lx - (font_size * 0.35 if unit_text else 0.0)
        expanded.extend(
            _expand_fraction_preset(
                f"{slot_id}.frac",
                entry["fraction"],
                default_x=fx,
                default_y=ly,
                default_font_size=font_size,
                default_fill=text_fill,
                default_stroke=text_fill,
                default_semantic_role=sem_role,
            )
        )
        if unit_text:
            expanded.append(
                TextSlot(
                    id=f"{slot_id}.unit",
                    text=unit_text,
                    x=round(fx + font_size * 0.95, 1),
                    y=round(ly + font_size * 0.32, 1),
                    anchor="start",
                    font_size=font_size,
                    fill=text_fill,
                    semantic_role=sem_role,
                )
            )
    elif label_text:
        full_label = f"{label_text} {unit_text}".strip() if unit_text else label_text
        offset_x = _num(entry.get("label_offset_x"), 0.0)
        offset_y = _num(entry.get("label_offset_y"), 0.0)
        expanded.append(
            TextSlot(
                id=f"{slot_id}.label",
                text=full_label,
                x=round(lx + offset_x, 1),
                y=round(ly + font_size * 0.35 + offset_y, 1),
                anchor="middle",
                font_size=font_size,
                fill=text_fill,
                semantic_role=sem_role,
            )
        )

    return expanded


def _expand_pattern_block_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    from modu_math.dsl import PolygonSlot, TextSlot

    shape = str(entry.get("shape") or "hexagon").strip().lower()
    if shape not in _PATTERN_BLOCK_DEFAULTS:
        raise ValueError(
            f"pattern_block slot {slot_id!r} unsupported shape: {shape!r} "
            f"(choose from {sorted(_PATTERN_BLOCK_DEFAULTS)})"
        )
    cx = _num(entry.get("cx") if entry.get("cx") is not None else entry.get("x"), 150.0)
    cy = _num(entry.get("cy") if entry.get("cy") is not None else entry.get("y"), 150.0)
    s = max(10.0, _num(entry.get("size"), 64.0))
    rotation = _num(entry.get("rotation"), 0.0)
    h_tri = s * sqrt(3.0) * 0.5

    if shape == "hexagon":
        local = [
            (-s, 0.0),
            (-s * 0.5, -h_tri),
            (s * 0.5, -h_tri),
            (s, 0.0),
            (s * 0.5, h_tri),
            (-s * 0.5, h_tri),
        ]
    elif shape == "trapezoid":
        local = [
            (-s, h_tri * 0.5),
            (-s * 0.5, -h_tri * 0.5),
            (s * 0.5, -h_tri * 0.5),
            (s, h_tri * 0.5),
        ]
    elif shape == "rhombus":
        # 60-degree / 120-degree blue pattern block rhombus
        local = [
            (-s * 0.75, h_tri * 0.5),
            (-s * 0.25, -h_tri * 0.5),
            (s * 0.75, -h_tri * 0.5),
            (s * 0.25, h_tri * 0.5),
        ]
    elif shape == "thin_rhombus":
        # 30-degree / 150-degree tan pattern block rhombus
        dx = s * cos(pi / 12.0)
        dy = s * sin(pi / 12.0)
        local = [(-dx, 0.0), (0.0, -dy), (dx, 0.0), (0.0, dy)]
    elif shape == "square":
        half = s * 0.5
        local = [(-half, -half), (half, -half), (half, half), (-half, half)]
    else:  # triangle
        local = [
            (0.0, -h_tri * (2.0 / 3.0)),
            (s * 0.5, h_tri / 3.0),
            (-s * 0.5, h_tri / 3.0),
        ]

    default_fill, default_stroke = _PATTERN_BLOCK_DEFAULTS[shape]
    sem_role = _opt_str(entry.get("semantic_role"))
    pts = _rotate_points(local, cx, cy, rotation)
    expanded: list[Any] = [
        PolygonSlot(
            id=f"{slot_id}.shape",
            points=pts,
            fill=_opt_str(entry.get("fill")) or default_fill,
            stroke=_opt_str(entry.get("stroke")) or default_stroke,
            stroke_width=_opt_num(entry.get("stroke_width")) or 1.8,
            stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
            semantic_role=sem_role,
        )
    ]
    label = _opt_str(entry.get("label"))
    if label:
        label_fs = max(16, _opt_int(entry.get("font_size")) or 28)
        raw_pos = str(entry.get("label_position") or "auto").strip().lower()
        if raw_pos == "auto":
            label_pos = "below" if shape in {"triangle", "thin_rhombus"} else "inside"
        else:
            label_pos = raw_pos
        if label_pos == "below":
            max_y = max(pt[1] for pt in pts)
            label_y = round(max_y + label_fs + 6.0, 1)
        elif label_pos == "above":
            min_y = min(pt[1] for pt in pts)
            label_y = round(min_y - 8.0, 1)
        else:
            label_y = round(cy + label_fs * 0.35, 1)
        expanded.append(
            TextSlot(
                id=f"{slot_id}.label",
                text=label,
                x=round(cx, 1),
                y=label_y,
                anchor="middle",
                align="center",
                font_size=label_fs,
                fill=_opt_str(entry.get("label_fill")) or "#1E293B",
                semantic_role=sem_role,
            )
        )
    return expanded


def _expand_number_line_preset(slot_id: str, entry: dict[str, Any]) -> list[Any]:
    from modu_math.dsl import LineSlot, TextSlot

    x1 = _num(entry.get("x1"), 80.0)
    x2 = _num(entry.get("x2"), 820.0)
    if x2 <= x1:
        raise ValueError(f"number_line slot {slot_id!r} requires x2 > x1")
    y = _num(entry.get("y"), 300.0)
    divisions = max(1, min(40, _opt_int(entry.get("divisions")) or 10))
    tick_height = max(4.0, _num(entry.get("tick_height"), 14.0))
    major_every = max(0, _opt_int(entry.get("major_every")) or 0)
    stroke = _opt_str(entry.get("stroke")) or "#1E293B"
    stroke_width = _opt_num(entry.get("stroke_width")) or 2.4
    font_size = max(14, _opt_int(entry.get("font_size")) or 26)
    label_fill = _opt_str(entry.get("label_fill")) or "#1E293B"
    sem_role = _opt_str(entry.get("semantic_role"))

    raw_labels = entry.get("labels")
    label_map: dict[int, str] = {}
    if isinstance(raw_labels, list):
        for i, val in enumerate(raw_labels):
            txt = str(val or "").strip()
            if txt:
                label_map[i] = txt
    elif isinstance(raw_labels, dict):
        for k, val in raw_labels.items():
            try:
                idx = int(k)
            except (TypeError, ValueError):
                continue
            txt = str(val or "").strip()
            if txt:
                label_map[idx] = txt

    expanded: list[Any] = [
        LineSlot(
            id=f"{slot_id}.axis",
            x1=round(x1, 1),
            y1=round(y, 1),
            x2=round(x2, 1),
            y2=round(y, 1),
            stroke=stroke,
            stroke_width=stroke_width,
            semantic_role=sem_role,
        )
    ]
    step = (x2 - x1) / divisions
    for i in range(divisions + 1):
        tx = round(x1 + step * i, 1)
        is_major = (i == 0 or i == divisions) or (major_every > 0 and i % major_every == 0)
        half_h = tick_height * (0.75 if is_major else 0.5)
        expanded.append(
            LineSlot(
                id=f"{slot_id}.tick_{i}",
                x1=tx,
                y1=round(y - half_h, 1),
                x2=tx,
                y2=round(y + half_h, 1),
                stroke=stroke,
                stroke_width=stroke_width if is_major else max(1.2, stroke_width * 0.75),
                semantic_role=sem_role,
            )
        )
        if i in label_map:
            expanded.append(
                TextSlot(
                    id=f"{slot_id}.label_{i}",
                    text=label_map[i],
                    x=tx,
                    y=round(y + half_h + font_size + 4.0, 1),
                    anchor="middle",
                    align="center",
                    font_size=font_size,
                    fill=label_fill,
                    semantic_role=sem_role,
                )
            )
    return expanded


_CARD_TONES: dict[str, tuple[str, str]] = {
    "warm": ("#FFFBEB", "#F59E0B"),
    "neutral": ("#F8FAFC", "#CBD5E1"),
    "accent": ("#EFF6FF", "#3B82F6"),
    "white": ("#FFFFFF", "#CBD5E1"),
}


def _slot_visual_bounds(slot: dict[str, Any]) -> tuple[float, float, float, float] | None:
    """Compute approximate visual bounding box (min_x, min_y, max_x, max_y) for a compiled layout slot."""
    kind = slot.get("kind")
    content = slot.get("content")
    if not isinstance(content, dict) or content.get("visible") is False:
        return None
    pad = float(content.get("stroke_width") or 0.0) * 0.5
    if kind in {"rect", "text_box", "blank", "image", "table", "interactive_widget"}:
        x = _opt_num(content.get("x"))
        y = _opt_num(content.get("y"))
        w = _opt_num(content.get("width"))
        h = _opt_num(content.get("height"))
        if x is None or y is None or w is None or h is None:
            return None
        return (x - pad, y - pad, x + w + pad, y + h + pad)
    if kind == "circle":
        cx = _opt_num(content.get("cx"))
        cy = _opt_num(content.get("cy"))
        r = _opt_num(content.get("r"))
        if cx is None or cy is None or r is None:
            return None
        return (cx - r - pad, cy - r - pad, cx + r + pad, cy + r + pad)
    if kind == "line":
        x1 = _opt_num(content.get("x1"))
        y1 = _opt_num(content.get("y1"))
        x2 = _opt_num(content.get("x2"))
        y2 = _opt_num(content.get("y2"))
        if None in (x1, y1, x2, y2):
            return None
        return (min(x1, x2) - pad, min(y1, y2) - pad, max(x1, x2) + pad, max(y1, y2) + pad)
    if kind == "polygon":
        pts = content.get("points")
        if not isinstance(pts, list) or not pts:
            return None
        xs = [float(p[0]) for p in pts if isinstance(p, (list, tuple)) and len(p) >= 2]
        ys = [float(p[1]) for p in pts if isinstance(p, (list, tuple)) and len(p) >= 2]
        if not xs or not ys:
            return None
        return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)
    if kind == "path":
        d_str = str(content.get("d") or "")
        nums = [float(n) for n in re.findall(r"-?\d+(?:\.\d+)?", d_str)]
        if len(nums) >= 2:
            xs = nums[0::2]
            ys = nums[1::2]
            return (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)
        return None
    if kind in {"text", "label"}:
        x = _opt_num(content.get("x"))
        y = _opt_num(content.get("y"))
        if x is None or y is None:
            return None
        text = str(content.get("text") or "")
        if not text.strip():
            return None
        fs = float(_opt_num(content.get("font_size")) or 20.0)
        w = max(fs, len(text) * fs * 0.58)
        anchor = str(content.get("anchor") or "").lower()
        align = str(content.get("align") or "").lower()
        if anchor == "middle" or align == "center":
            x1, x2 = x - w * 0.5, x + w * 0.5
        elif anchor == "end" or align == "right":
            x1, x2 = x - w, x
        else:
            x1, x2 = x, x + w
        return (x1, y - fs * 0.95, x2, y + fs * 0.35)
    return None


def _auto_fit_layout(
    layout: dict[str, Any],
    *,
    padding_x: float = 24.0,
    padding_y: float = 18.0,
    max_scale: float = 1.65,
    min_font_size: int = 34,
    max_height: int = 760,
) -> dict[str, Any]:
    """Tight-crop dead whitespace, scale visual diagram slots to fill canvas width, and tighten canvas height."""
    slots = layout.get("slots")
    if not isinstance(slots, list) or not slots:
        return layout
    canvas = layout.setdefault("canvas", {})
    canvas_w = float(_num(canvas.get("width"), 900.0))

    stem_slots: list[dict[str, Any]] = []
    visual_slots: list[dict[str, Any]] = []
    for slot in slots:
        if not isinstance(slot, dict) or slot.get("kind") == "choice":
            continue
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        if content.get("semantic_role") in {"question", "instruction", "stem"}:
            stem_slots.append(slot)
        else:
            visual_slots.append(slot)

    if not visual_slots:
        return layout

    boxes = [b for s in visual_slots if (b := _slot_visual_bounds(s)) is not None]
    if not boxes:
        return layout

    min_x = min(b[0] for b in boxes)
    min_y = min(b[1] for b in boxes)
    max_x = max(b[2] for b in boxes)
    max_y = max(b[3] for b in boxes)
    content_w = max(1.0, max_x - min_x)
    content_h = max(1.0, max_y - min_y)

    top_origin = padding_y
    if stem_slots:
        stem_boxes = [b for s in stem_slots if (b := _slot_visual_bounds(s)) is not None]
        if stem_boxes:
            top_origin = max(padding_y, max(b[3] for b in stem_boxes) + 18.0)

    avail_w = max(120.0, canvas_w - 2.0 * padding_x)
    avail_h = max(120.0, float(max_height) - top_origin - padding_y)
    scale = min(avail_w / content_w, avail_h / content_h, max_scale)
    scale = max(0.35, scale)

    scaled_w = content_w * scale
    target_x0 = padding_x + (avail_w - scaled_w) * 0.5
    target_y0 = top_origin

    def tx(v: float) -> float:
        return round(target_x0 + (v - min_x) * scale, 2)

    def ty(v: float) -> float:
        return round(target_y0 + (v - min_y) * scale, 2)

    stroke_scale = min(1.35, max(0.85, scale ** 0.5))

    for slot in visual_slots:
        content = slot.get("content")
        if not isinstance(content, dict):
            continue
        is_path = slot.get("kind") == "path" and isinstance(content.get("d"), str)
        if is_path:
            ox = _opt_num(content.get("x")) or 0.0
            oy = _opt_num(content.get("y")) or 0.0

            def _scale_pair(m: re.Match[str]) -> str:
                return f"{tx(float(m.group(1)) + ox):.1f} {ty(float(m.group(2)) + oy):.1f}"

            content["d"] = re.sub(r"(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)", _scale_pair, content["d"])
            content["x"] = 0.0
            content["y"] = 0.0
        else:
            for kx in ("x", "cx", "x1", "x2"):
                val = _opt_num(content.get(kx))
                if val is not None:
                    content[kx] = tx(val)
            for ky in ("y", "cy", "y1", "y2"):
                val = _opt_num(content.get(ky))
                if val is not None:
                    content[ky] = ty(val)
        for ks in ("width", "height", "r", "rx", "ry"):
            val = _opt_num(content.get(ks))
            if val is not None and val > 0:
                content[ks] = round(val * scale, 2)
        pts = content.get("points")
        if isinstance(pts, list):
            content["points"] = [
                [tx(float(p[0])), ty(float(p[1]))]
                for p in pts
                if isinstance(p, (list, tuple)) and len(p) >= 2
            ]
        sw = _opt_num(content.get("stroke_width"))
        if sw is not None and sw > 0:
            content["stroke_width"] = round(sw * stroke_scale, 2)
        fs = _opt_num(content.get("font_size"))
        if fs is not None and fs > 0:
            effective_min_fs = max(min_font_size, int(round(canvas_w * 0.04)))
            content["font_size"] = max(effective_min_fs, min(52, int(round(fs * scale))))

    post_max_y = target_y0 + content_h * scale
    for slot in visual_slots:
        b = _slot_visual_bounds(slot)
        if b is not None:
            post_max_y = max(post_max_y, b[3])
        if slot.get("kind") in {"text", "label"} and isinstance(slot.get("content"), dict):
            cy = _opt_num(slot["content"].get("y"))
            cfs = _opt_num(slot["content"].get("font_size")) or 20.0
            if cy is not None:
                post_max_y = max(post_max_y, cy + cfs * 1.2)
    canvas["height"] = max(240, int(round(post_max_y + padding_y)))
    return layout


def _normalize_target_points(
    points: list[Any],
    box_x: float,
    box_y: float,
    box_w: float,
    box_h: float,
    padding: float = 28.0,
) -> list[list[float]]:
    pts = [(float(p[0]), float(p[1])) for p in points if isinstance(p, (list, tuple)) and len(p) >= 2]
    if len(pts) < 3:
        return points
    min_x = min(p[0] for p in pts)
    max_x = max(p[0] for p in pts)
    min_y = min(p[1] for p in pts)
    max_y = max(p[1] for p in pts)
    pw = max(1.0, max_x - min_x)
    ph = max(1.0, max_y - min_y)
    avail_w = max(40.0, box_w - 2.0 * padding)
    avail_h = max(40.0, box_h - 2.0 * padding)
    scale = min(avail_w / pw, avail_h / ph)
    ox = box_x + padding + (avail_w - pw * scale) * 0.5
    oy = box_y + padding + (avail_h - ph * scale) * 0.5
    return [[round(ox + (x - min_x) * scale, 2), round(oy + (y - min_y) * scale, 2)] for x, y in pts]


def _expand_layout_preset(spec: dict[str, Any], canvas_w: int) -> list[dict[str, Any]]:
    """Stage 2: Expand high-level educational app layout presets into clean, full-bleed slots."""
    preset = str(spec.get("layout_preset") or "").strip().lower()
    margin_x = 28.0
    inner_w = float(canvas_w) - 2.0 * margin_x
    generated: list[dict[str, Any]] = []

    if preset == "pattern_block_showcase":
        pieces = spec.get("pieces")
        if not isinstance(pieces, list) or not pieces:
            raise ValueError("layout_preset 'pattern_block_showcase' requires a non-empty 'pieces' list")
        n = len(pieces)
        # Wrap into 2 rows when > 4 pieces so each pattern block renders ~1.5x larger without cramping.
        rows = 2 if n > 4 else 1
        cols = (n + rows - 1) // rows
        box_y = 20.0
        row_h = 132.0 if rows == 2 else 176.0
        box_h = round(row_h * rows + 16.0, 1)
        fill, stroke = _CARD_TONES[str(spec.get("pieces_tone") or "warm")]
        generated.append({
            "id": "slot.pieces_card",
            "kind": "rect",
            "x": margin_x,
            "y": box_y,
            "width": inner_w,
            "height": box_h,
            "rx": 16,
            "ry": 16,
            "fill": fill,
            "stroke": stroke,
            "stroke_width": 2.4,
        })
        cell_w = (inner_w - 32.0) / max(1, cols)
        piece_size = round(min(66.0, max(48.0, cell_w * 0.25 if rows == 2 else cell_w * 0.34)), 1)
        for idx, piece in enumerate(pieces):
            if not isinstance(piece, dict):
                continue
            r_idx = idx // cols
            c_idx = idx % cols
            row_count = min(cols, n - r_idx * cols)
            row_cell_w = (inner_w - 32.0) / max(1, row_count)
            cx = round(margin_x + 16.0 + row_cell_w * (c_idx + 0.5), 1)
            shape = str(piece.get("shape") or "hexagon").strip().lower()
            row_top = box_y + 8.0 + r_idx * row_h
            cy = round(row_top + (row_h * 0.38 if shape in {"triangle", "thin_rhombus"} else row_h * 0.5), 1)
            generated.append({
                "id": str(piece.get("id") or f"slot.piece_{idx + 1}"),
                "kind": "pattern_block",
                "shape": shape,
                "cx": cx,
                "cy": cy,
                "size": _opt_num(piece.get("size")) or piece_size,
                "rotation": _num(piece.get("rotation"), 0.0),
                "label": piece.get("label"),
                "label_position": piece.get("label_position") or "auto",
                "font_size": _opt_int(piece.get("font_size")) or 28,
                **({"fill": piece["fill"]} if piece.get("fill") else {}),
                **({"stroke": piece["stroke"]} if piece.get("stroke") else {}),
            })

        target_slots = spec.get("target_slots")
        if isinstance(target_slots, list) and target_slots:
            t_y = box_y + box_h + 18.0
            t_h = float(_num(spec.get("target_height"), 340.0))
            t_fill, t_stroke = _CARD_TONES[str(spec.get("target_tone") or "neutral")]
            generated.append({
                "id": "slot.target_card",
                "kind": "rect",
                "x": margin_x,
                "y": t_y,
                "width": inner_w,
                "height": t_h,
                "rx": 16,
                "ry": 16,
                "fill": t_fill,
                "stroke": t_stroke,
                "stroke_width": 2.2,
            })
            for t_idx, ts in enumerate(target_slots):
                if not isinstance(ts, dict):
                    continue
                entry = deepcopy(ts)
                entry.setdefault("id", f"slot.target_{t_idx + 1}")
                if entry.get("kind") == "polygon" and isinstance(entry.get("points"), list):
                    entry["points"] = _normalize_target_points(
                        entry["points"], margin_x, t_y, inner_w, t_h, padding=22.0
                    )
                    entry.setdefault("fill", "#FFFFFF")
                    entry.setdefault("stroke", "#1E293B")
                    entry.setdefault("stroke_width", 2.8)
                generated.append(entry)
        return generated

    if preset == "choice_grid_2x2":
        cards = spec.get("cards")
        if not isinstance(cards, list) or not cards:
            raise ValueError("layout_preset 'choice_grid_2x2' requires a non-empty 'cards' list")
        cols = 2 if len(cards) >= 4 else len(cards)
        gap = 16.0
        card_w = round((inner_w - gap * (cols - 1)) / cols, 1)
        has_any_frac = any(
            isinstance(c, dict) and (isinstance(c.get("fraction"), dict) or isinstance(c.get("mixed_fraction"), dict))
            for c in cards
        )
        default_card_h = 124.0 if has_any_frac else 88.0
        card_h = float(_num(spec.get("card_height"), default_card_h))
        start_y = 20.0
        for idx, card in enumerate(cards):
            if not isinstance(card, dict):
                continue
            row = idx // cols
            col = idx % cols
            cx = round(margin_x + col * (card_w + gap), 1)
            cy = round(start_y + row * (card_h + gap), 1)
            generated.append({
                "id": str(card.get("id") or f"slot.card_{idx + 1}"),
                "kind": "choice_card",
                "x": cx,
                "y": cy,
                "width": card_w,
                "height": card_h,
                "rx": 14,
                "ry": 14,
                "fill": card.get("fill") or "#FFFFFF",
                "stroke": card.get("stroke") or "#CBD5E1",
                "stroke_width": _opt_num(card.get("stroke_width")) or 2.2,
                "font_size": _opt_int(card.get("font_size")) or 38,
                "label_font_size": _opt_int(card.get("label_font_size")) or 30,
                **{k: v for k, v in card.items() if k in {"label", "text", "fraction", "mixed_fraction", "text_fill", "label_fill"}},
            })
        if isinstance(spec.get("number_line"), dict):
            rows = (len(cards) + cols - 1) // cols
            nl_y = round(start_y + rows * (card_h + gap) + 34.0, 1)
            nl = deepcopy(spec["number_line"])
            nl.setdefault("id", "slot.number_line")
            nl["kind"] = "number_line"
            nl.setdefault("x1", margin_x + 32.0)
            nl.setdefault("x2", float(canvas_w) - margin_x - 32.0)
            nl.setdefault("y", nl_y)
            generated.append(nl)
        return generated

    if preset == "diagram_stack":
        sections = spec.get("sections")
        if not isinstance(sections, list) or not sections:
            raise ValueError("layout_preset 'diagram_stack' requires a non-empty 'sections' list")
        cursor_y = 24.0
        for s_idx, sec in enumerate(sections):
            if not isinstance(sec, dict):
                continue
            sec_h = float(_num(sec.get("height"), 180.0))
            fill, stroke = _CARD_TONES[str(sec.get("tone") or "neutral")]
            generated.append({
                "id": str(sec.get("id") or f"slot.section_{s_idx + 1}_card"),
                "kind": "rect",
                "x": margin_x,
                "y": cursor_y,
                "width": inner_w,
                "height": sec_h,
                "rx": 16,
                "ry": 16,
                "fill": fill,
                "stroke": stroke,
                "stroke_width": 2.0,
            })
            sec_title = _opt_str(sec.get("title"))
            if sec_title:
                generated.append({
                    "id": f"slot.section_{s_idx + 1}_title",
                    "kind": "text",
                    "text": sec_title,
                    "x": round(margin_x + 20.0, 1),
                    "y": round(cursor_y + 32.0, 1),
                    "font_size": 22,
                    "anchor": "start",
                    "fill": "#334155",
                })
            for item_idx, item in enumerate(sec.get("slots") or []):
                if not isinstance(item, dict):
                    continue
                entry = deepcopy(item)
                entry.setdefault("id", f"slot.section_{s_idx + 1}_item_{item_idx + 1}")
                if entry.get("kind") == "polygon" and isinstance(entry.get("points"), list):
                    entry["points"] = _normalize_target_points(
                        entry["points"],
                        margin_x,
                        cursor_y + (36.0 if sec_title else 0.0),
                        inner_w,
                        sec_h - (36.0 if sec_title else 0.0),
                        padding=24.0,
                    )
                generated.append(entry)
            cursor_y += sec_h + 20.0
        return generated

    raise ValueError(
        f"unsupported layout_preset: {preset!r} "
        "(choose from ['choice_grid_2x2', 'diagram_stack', 'pattern_block_showcase'])"
    )


def author_inputs(spec):
    """Expand the same presets for authoring and read-only contract audits."""
    prompt_text = str(spec.get("prompt") or "").strip()
    canvas_raw = spec.get("canvas") if isinstance(spec.get("canvas"), dict) else {}
    canvas_w = max(200, min(2000, int(round(_num(canvas_raw.get("width"), 900)))))
    canvas_h = max(200, min(2000, int(round(_num(canvas_raw.get("height"), 600)))))

    if spec.get("layout_preset"):
        preset_generated = _expand_layout_preset(spec, canvas_w)
        extra_slots = spec.get("slots") if isinstance(spec.get("slots"), list) else []
        raw_slots = [*preset_generated, *extra_slots]
    else:
        raw_slots = spec.get("slots", [])
    if not isinstance(raw_slots, list) or (not raw_slots and not prompt_text):
        raise ValueError("slots must be a non-empty list")
    if len(raw_slots) > 200:
        raise ValueError("slots cannot exceed 200 items")

    for idx, entry in enumerate(raw_slots):
        if not isinstance(entry, dict):
            raise ValueError(f"slot[{idx}] must be an object")
    return canvas_w, canvas_h, raw_slots


def compile_author_spec(problem_id: str, spec: dict[str, Any], *, input_report=None) -> dict[str, Any]:
    """Compile a declarative JSON ProblemAuthorSpec into validated Studio artifacts.

    Safely builds a modu_math.dsl.ProblemTemplate without executing arbitrary Python,
    compiles layout/renderer/semantic/solvable/svg, and runs contract validation.
    """
    from modu_math.dsl import (
        BlankSlot,
        Canvas,
        ChoiceSlot,
        CircleSlot,
        InteractiveWidgetSlot,
        LineSlot,
        PolygonSlot,
        ProblemTemplate,
        RectSlot,
        Region,
        TextBoxSlot,
        TextSlot,
        compile_problem_template_to_layout,
        compile_problem_template_to_semantic,
    )
    from modu_math.layout.sanitizer import sanitize_layout

    if not isinstance(spec, dict):
        raise ValueError("author spec must be a JSON object")

    clean_title = str(spec.get("title") or problem_id).strip()[:255] or problem_id
    prompt_text = str(spec.get("prompt") or "").strip()
    problem_type = str(spec.get("problem_type") or "authored").strip()[:100] or "authored"

    canvas_w, canvas_h, raw_slots = author_inputs(spec)
    raw_slots, report = prepare_slots(raw_slots)
    if input_report is not None:
        input_report.update(report)

    raw_answer = spec.get("answer") if isinstance(spec.get("answer"), dict) else {}
    has_external_choices = bool(
        (isinstance(raw_answer.get("choices"), list) and len(raw_answer["choices"]) > 0)
        or problem_type in {"ox_choice", "multiple_choice"}
    )
    render_choices_on_canvas = bool(spec.get("render_choices_on_canvas", not has_external_choices))
    extracted_choice_meta: dict[str, Any] | None = None

    slots = []
    stem_ids: list[str] = []
    diagram_ids: list[str] = []
    answer_ids: list[str] = []
    canvas_blank_ids: list[str] = []
    seen_ids: set[str] = set()

    for idx, entry in enumerate(raw_slots):
        kind = str(entry.get("kind") or "").strip().lower()
        slot_id = str(entry.get("id") or f"slot.{kind}_{idx}").strip()[:120]
        if not slot_id or slot_id in seen_ids:
            raise ValueError(f"duplicate or invalid slot id: {slot_id!r}")
        seen_ids.add(slot_id)
        sem_role = _opt_str(entry.get("semantic_role"))

        if kind in {"text", "text_box"}:
            text = str(entry.get("text") or "")
            matches_prompt = prompt_text and text.strip() == prompt_text
            if sem_role == "stem" or (not sem_role and (slot_id == "slot.question" or matches_prompt)):
                sem_role = "question"
            if sem_role in {"question", "instruction"}:
                stem_ids.append(slot_id)
                if not text.strip():
                    text = prompt_text
                if not prompt_text and sem_role == "question":
                    prompt_text = text
            else:
                diagram_ids.append(slot_id)

        if kind == "text_box":
            slot = TextBoxSlot(
                id=slot_id,
                text=text,
                x=_num(entry.get("x"), 40.0),
                y=_num(entry.get("y"), 24.0),
                width=_num(entry.get("width"), max(120.0, canvas_w - 80.0)),
                height=_num(entry.get("height"), 64.0),
                font_size=_opt_int(entry.get("font_size")),
                align=entry.get("align") if entry.get("align") in {"left", "center", "right"} else "left",
                valign=entry.get("valign") if entry.get("valign") in {"top", "middle", "bottom"} else "top",
                line_height=_opt_num(entry.get("line_height")),
                fill=_opt_str(entry.get("fill")),
                semantic_role=sem_role,
            )
        elif kind == "text":
            slot = TextSlot(
                id=slot_id,
                text=text,
                x=_opt_num(entry.get("x")),
                y=_opt_num(entry.get("y")),
                width=_opt_num(entry.get("width")),
                height=_opt_num(entry.get("height")),
                font_size=_opt_int(entry.get("font_size")),
                align=entry.get("align") if entry.get("align") in {"left", "center", "right"} else None,
                valign=entry.get("valign") if entry.get("valign") in {"top", "middle", "bottom"} else None,
                anchor=_opt_str(entry.get("anchor")),
                fill=_opt_str(entry.get("fill")),
                semantic_role=sem_role,
            )
        elif kind == "rect":
            slot = RectSlot(
                id=slot_id,
                x=_num(entry.get("x")),
                y=_num(entry.get("y")),
                width=max(0.0, _num(entry.get("width"))),
                height=max(0.0, _num(entry.get("height"))),
                rx=_opt_num(entry.get("rx")),
                ry=_opt_num(entry.get("ry")),
                fill=_opt_str(entry.get("fill")),
                stroke=_opt_str(entry.get("stroke")),
                stroke_width=_opt_num(entry.get("stroke_width")),
                stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
                semantic_role=sem_role,
            )
            diagram_ids.append(slot_id)
        elif kind == "polygon":
            raw_pts = entry.get("points")
            if not isinstance(raw_pts, list) or len(raw_pts) < 3:
                raise ValueError(f"polygon slot {slot_id!r} requires at least 3 points")
            pts = tuple((round(_num(p[0]), 2), round(_num(p[1]), 2)) for p in raw_pts if isinstance(p, (list, tuple)) and len(p) >= 2)
            if len(pts) < 3:
                raise ValueError(f"polygon slot {slot_id!r} has invalid points")
            slot = PolygonSlot(
                id=slot_id,
                points=pts,
                fill=_opt_str(entry.get("fill")),
                stroke=_opt_str(entry.get("stroke")),
                stroke_width=_opt_num(entry.get("stroke_width")),
                stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
                semantic_role=sem_role,
            )
            diagram_ids.append(slot_id)
        elif kind == "line":
            if entry.get("arrow_end") or entry.get("arrow_start"):
                preset_slots = _expand_arrow_preset(slot_id, entry)
                for ps in preset_slots:
                    if ps.id in seen_ids:
                        raise ValueError(f"duplicate expanded slot id: {ps.id!r}")
                    seen_ids.add(ps.id)
                    slots.append(ps)
                    diagram_ids.append(ps.id)
                continue
            slot = LineSlot(
                id=slot_id,
                x1=_num(entry.get("x1")),
                y1=_num(entry.get("y1")),
                x2=_num(entry.get("x2")),
                y2=_num(entry.get("y2")),
                stroke=_opt_str(entry.get("stroke")),
                stroke_width=_opt_num(entry.get("stroke_width")),
                stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
                semantic_role=sem_role,
            )
            diagram_ids.append(slot_id)
        elif kind == "circle":
            slot = CircleSlot(
                id=slot_id,
                cx=_num(entry.get("cx")),
                cy=_num(entry.get("cy")),
                r=max(0.0, _num(entry.get("r"))),
                fill=_opt_str(entry.get("fill")),
                stroke=_opt_str(entry.get("stroke")),
                stroke_width=_opt_num(entry.get("stroke_width")),
                stroke_dasharray=_opt_str(entry.get("stroke_dasharray")),
                semantic_role=sem_role,
            )
            diagram_ids.append(slot_id)
        elif kind == "choice":
            choices = tuple(str(c) for c in (entry.get("choices") or []) if str(c).strip())
            if len(choices) < 2:
                raise ValueError(f"choice slot {slot_id!r} requires at least 2 choices")
            ans_keys = tuple(str(a) for a in (entry.get("answer_key") or []) if str(a).strip())
            extracted_choice_meta = {
                "slot_id": slot_id,
                "choices": choices,
                "answer_key": ans_keys,
            }
            if not render_choices_on_canvas:
                # Keep answer choices in semantic/solvable answer panel without duplicating radio buttons on canvas.
                continue
            slot = ChoiceSlot(
                id=slot_id,
                choices=choices,
                answer_key=ans_keys,
                multiple_select=bool(entry.get("multiple_select", False)),
            )
            answer_ids.append(slot_id)
        elif kind == "blank":
            bx = _opt_num(entry.get("x"))
            by = _opt_num(entry.get("y"))
            decorative = bool(entry.get("decorative", False))
            raw_interaction = entry.get("interaction")
            interaction: dict[str, Any] | None
            if bx is not None and by is not None and not decorative:
                interaction = {"role": "answer", "type": "input", "include_in_submission": True}
                if isinstance(raw_interaction, dict):
                    interaction.update(deepcopy(raw_interaction))
            elif isinstance(raw_interaction, dict):
                interaction = deepcopy(raw_interaction)
            else:
                interaction = None
            raw_input_style = entry.get("input_style")
            slot = BlankSlot(
                id=slot_id,
                answer_key=_opt_str(entry.get("answer_key")),
                placeholder=str(entry.get("placeholder") or ""),
                x=bx,
                y=by,
                width=_opt_num(entry.get("width")),
                height=_opt_num(entry.get("height")),
                fill=_opt_str(entry.get("fill")),
                stroke=_opt_str(entry.get("stroke")),
                stroke_width=_opt_num(entry.get("stroke_width")),
                decorative=decorative,
                interaction=interaction,
                input_style=deepcopy(raw_input_style) if isinstance(raw_input_style, dict) else None,
            )
            if slot.x is not None and slot.y is not None:
                diagram_ids.append(slot_id)
                if (
                    not decorative
                    and isinstance(interaction, dict)
                    and interaction.get("role") == "answer"
                    and interaction.get("type") == "input"
                    and interaction.get("include_in_submission") is not False
                ):
                    canvas_blank_ids.append(slot_id)
            else:
                answer_ids.append(slot_id)
        elif kind == "image":
            from modu_math.dsl import ImageSlot

            href = _opt_str(entry.get("href")) or ""
            if not href:
                raise ValueError(f"image slot {slot_id!r} requires href")
            slot = ImageSlot(
                id=slot_id,
                href=href,
                x=_num(entry.get("x"), 40.0),
                y=_num(entry.get("y"), 120.0),
                width=max(1.0, _num(entry.get("width"), 160.0)),
                height=max(1.0, _num(entry.get("height"), 160.0)),
                preserve_aspect_ratio=_opt_str(entry.get("preserve_aspect_ratio")) or "xMidYMid meet",
                semantic_role=sem_role,
            )
            diagram_ids.append(slot_id)
        elif kind in {"interactive_widget", "solid_3d", "net_2d"}:
            if isinstance(entry.get("widget"), dict):
                widget_spec = deepcopy(entry["widget"])
            else:
                wkind = "solid_3d" if kind in {"solid_3d", "net_2d"} else str(entry.get("widget_kind") or "solid_3d")
                raw_props = entry.get("props") if isinstance(entry.get("props"), dict) else {}
                if kind in {"solid_3d", "net_2d"} and not raw_props and isinstance(entry.get("solids"), list):
                    raw_props = {
                        k: deepcopy(entry[k])
                        for k in (
                            "solids", "allowOverlayCompare", "allowUnitCubeFill", "allowUnfoldNet",
                            "cameraAngles", "lockCamera", "initialView", "lockView",
                        )
                        if k in entry
                    }
                if kind == "net_2d":
                    raw_props = {
                        **raw_props,
                        "initialView": "net",
                        "lockView": True,
                        "lockCamera": True,
                        "allowOverlayCompare": False,
                        "allowUnitCubeFill": False,
                        "allowUnfoldNet": False,
                    }
                widget_spec = {
                    "kind": wkind,
                    "version": int(entry.get("version") or 1),
                    "mode": str(entry.get("mode") or "sandbox"),
                    "props": deepcopy(raw_props),
                }
            slot = InteractiveWidgetSlot(
                id=slot_id,
                x=float(_opt_num(entry.get("x")) or 40.0),
                y=float(_opt_num(entry.get("y")) or 120.0),
                width=float(_opt_num(entry.get("width")) or 320.0),
                height=float(_opt_num(entry.get("height")) or 240.0),
                widget=widget_spec,
            )
            diagram_ids.append(slot_id)
        elif kind in {"fraction", "mixed_fraction", "choice_card", "pattern_block", "number_line", "dimension_arc", "arrow", "right_angle", "math_expr", "tape_diagram", "math_flow", "dialogue", "illustration"}:
            if kind == "fraction":
                preset_slots = _expand_fraction_preset(slot_id, entry)
            elif kind == "mixed_fraction":
                preset_slots = _expand_mixed_fraction_preset(slot_id, entry)
            elif kind == "choice_card":
                preset_slots = _expand_choice_card_preset(slot_id, entry)
            elif kind == "pattern_block":
                preset_slots = _expand_pattern_block_preset(slot_id, entry)
            elif kind == "dimension_arc":
                preset_slots = _expand_dimension_arc_preset(slot_id, entry)
            elif kind == "arrow":
                preset_slots = _expand_arrow_preset(slot_id, entry)
            elif kind == "right_angle":
                preset_slots = _expand_right_angle_preset(slot_id, entry)
            elif kind == "math_expr":
                preset_slots, _ = _expand_math_expr_preset(slot_id, entry)
            elif kind == "tape_diagram":
                preset_slots = _expand_tape_diagram_preset(slot_id, entry)
            elif kind == "math_flow":
                preset_slots = _expand_math_flow_preset(slot_id, entry)
            elif kind == "dialogue":
                preset_slots = _expand_dialogue_preset(slot_id, entry)
            elif kind == "illustration":
                preset_slots = _expand_illustration_preset(slot_id, entry)
            else:
                preset_slots = _expand_number_line_preset(slot_id, entry)
            for ps in preset_slots:
                if ps.id in seen_ids:
                    raise ValueError(f"duplicate expanded slot id: {ps.id!r}")
                seen_ids.add(ps.id)
                slots.append(ps)
                diagram_ids.append(ps.id)
                if (
                    isinstance(ps, BlankSlot)
                    and ps.x is not None
                    and ps.y is not None
                    and not ps.decorative
                    and isinstance(ps.interaction, dict)
                    and ps.interaction.get("role") == "answer"
                    and ps.interaction.get("type") == "input"
                    and ps.interaction.get("include_in_submission") is not False
                ):
                    canvas_blank_ids.append(ps.id)
            continue
        else:
            raise ValueError(f"unsupported slot kind: {kind!r}")
        slots.append(slot)

    # Generate after parsing so adding a prompt never renumbers anonymous diagram slots.
    if prompt_text and not stem_ids:
        question_id = "slot.question"
        while question_id in seen_ids:
            question_id += "_prompt"
        if spec.get("layout_preset"):
            top = 14
            height = max(52, ((len(prompt_text) + 29) // 30) * 38)
        else:
            top = 8
            chars_per_line = max(1, (canvas_w - 48) // 28)
            lines = sum(max(1, (len(line) + chars_per_line - 1) // chars_per_line)
                        for line in prompt_text.splitlines())
            height = lines * 38 + 4
        slots.insert(0, TextBoxSlot(
            id=question_id, text=prompt_text, semantic_role="question",
            x=24, y=top, width=canvas_w - 48, height=height,
            font_size=28, line_height=1.35,
        ))
        stem_ids.append(question_id)

    raw_regions = spec.get("regions")
    regions = []
    if isinstance(raw_regions, list) and raw_regions:
        for r_idx, reg in enumerate(raw_regions):
            if not isinstance(reg, dict):
                raise ValueError(f"region[{r_idx}] must be an object")
            regions.append(
                Region(
                    id=str(reg.get("id") or f"region.{r_idx}"),
                    role=str(reg.get("role") or "diagram"),
                    flow=str(reg.get("flow") or "absolute"),
                    slot_ids=tuple(str(sid) for sid in (reg.get("slot_ids") or [])),
                )
            )
    else:
        if diagram_ids:
            regions.append(Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=tuple(diagram_ids)))
        if answer_ids:
            regions.append(Region(id="region.answer", role="answer", flow="vertical", slot_ids=tuple(answer_ids)))

    assigned = {sid for region in regions for sid in region.slot_ids}
    missing = tuple(sid for sid in stem_ids if sid not in assigned)
    if missing:
        for index, region in enumerate(regions):
            if region.role == "stem":
                regions[index] = replace(region, slot_ids=missing + region.slot_ids)
                break
        else:
            region_id = "region.stem"
            while any(region.id == region_id for region in regions):
                region_id += "_prompt"
            regions.insert(0, Region(id=region_id, role="stem", flow="vertical", slot_ids=missing))

    template = ProblemTemplate(
        id=problem_id,
        title=clean_title,
        canvas=Canvas(width=canvas_w, height=canvas_h, coordinate_mode="logical"),
        regions=tuple(regions),
        slots=tuple(slots),
    )

    layout = sanitize_layout(compile_problem_template_to_layout(template))
    auto_fit_opt = spec.get("auto_fit", True)
    if auto_fit_opt:
        fit_cfg = auto_fit_opt if isinstance(auto_fit_opt, dict) else {}
        layout = _auto_fit_layout(
            layout,
            padding_x=_num(fit_cfg.get("padding_x"), 24.0),
            padding_y=_num(fit_cfg.get("padding_y"), 18.0),
            max_scale=_num(fit_cfg.get("max_scale"), 1.65),
            min_font_size=max(12, _opt_int(fit_cfg.get("min_font_size")) or 24),
            max_height=max(300, _opt_int(fit_cfg.get("max_height")) or 760),
        )
    renderer = compile_renderer_json(layout)
    svg = render_svg(renderer)
    semantic = compile_problem_template_to_semantic(template)
    semantic["problem_type"] = problem_type
    if "math" in spec:
        semantic.setdefault("metadata", {})["author_math"] = deepcopy(spec["math"])
    if isinstance(spec.get("contract_exemptions"), dict):
        semantic.setdefault("metadata", {})["contract_exemptions"] = deepcopy(spec["contract_exemptions"])
    if prompt_text:
        semantic["prompt"] = prompt_text
        meta = semantic.setdefault("metadata", {})
        if isinstance(meta, dict):
            meta.setdefault("question", prompt_text)
            if not meta.get("question"):
                meta["question"] = prompt_text
            if not meta.get("presentation_prompt"):
                meta["presentation_prompt"] = prompt_text

    choices_list = raw_answer.get("choices") if isinstance(raw_answer.get("choices"), list) else []
    if not choices_list and extracted_choice_meta is not None:
        choices_list = [
            {"id": f"choice.{idx + 1}", "label": label, "text": label}
            for idx, label in enumerate(extracted_choice_meta["choices"])
        ]
    answer_val = raw_answer.get("value", "")
    if answer_val == "" and extracted_choice_meta and extracted_choice_meta["answer_key"]:
        answer_val = extracted_choice_meta["answer_key"][0]
    suppressed_choice_ids: set[str] = set()
    if extracted_choice_meta is not None and not render_choices_on_canvas:
        suppressed_choice_ids.add(extracted_choice_meta["slot_id"])

    def _keep_answer_entry(item: Any) -> bool:
        if not suppressed_choice_ids or not isinstance(item, dict):
            return True
        ref = item.get("blank_id") or item.get("slot_id") or item.get("id")
        return ref not in suppressed_choice_ids

    answer_obj = {
        "value": answer_val,
        "unit": str(raw_answer.get("unit") or ""),
        "choices": choices_list,
        "blanks": [b for b in (raw_answer.get("blanks") if isinstance(raw_answer.get("blanks"), list) else []) if _keep_answer_entry(b)],
        "answer_key": [k for k in (raw_answer.get("answer_key") if isinstance(raw_answer.get("answer_key"), list) else []) if _keep_answer_entry(k)],
    }
    if isinstance(raw_answer.get("presentation"), dict):
        answer_obj["presentation"] = deepcopy(raw_answer["presentation"])
    if canvas_blank_ids:
        if not answer_obj["blanks"] and not answer_obj["answer_key"]:
            if len(canvas_blank_ids) == 1 and isinstance(answer_val, (str, int, float)) and not isinstance(answer_val, bool) and str(answer_val).strip():
                val_str = str(answer_val).strip()
                sid = canvas_blank_ids[0]
                answer_obj["blanks"] = [{"slot_id": sid, "value": val_str, "expected": val_str}]
                answer_obj["answer_key"] = [{"slot_id": sid, "value": val_str}]
            elif isinstance(answer_val, dict):
                blanks_gen = []
                key_gen = []
                for sid in canvas_blank_ids:
                    if sid in answer_val:
                        val_str = str(answer_val[sid])
                        blanks_gen.append({"slot_id": sid, "value": val_str, "expected": val_str})
                        key_gen.append({"slot_id": sid, "value": val_str})
                if blanks_gen:
                    answer_obj["blanks"] = blanks_gen
                    answer_obj["answer_key"] = key_gen
        elif answer_obj["blanks"] and not answer_obj["answer_key"]:
            key_gen = []
            for item in answer_obj["blanks"]:
                if not isinstance(item, dict):
                    continue
                sid = item.get("slot_id") or item.get("blank_id") or item.get("id")
                if not isinstance(sid, str) or not sid.strip():
                    continue
                val = item["expected"] if "expected" in item else item.get("value", "")
                entry_key: dict[str, Any] = {"slot_id": sid, "value": val}
                if isinstance(item.get("unit"), str) and item["unit"]:
                    entry_key["unit"] = item["unit"]
                key_gen.append(entry_key)
            answer_obj["answer_key"] = key_gen
        elif answer_obj["answer_key"] and not answer_obj["blanks"]:
            blanks_gen = []
            for item in answer_obj["answer_key"]:
                if not isinstance(item, dict):
                    continue
                sid = item.get("slot_id") or item.get("blank_id") or item.get("id")
                if not isinstance(sid, str) or not sid.strip():
                    continue
                val = item.get("value", "")
                entry_blank: dict[str, Any] = {"slot_id": sid, "value": val, "expected": val}
                if isinstance(item.get("unit"), str) and item["unit"]:
                    entry_blank["unit"] = item["unit"]
                blanks_gen.append(entry_blank)
            answer_obj["blanks"] = blanks_gen

        bound_ids = [
            str(item.get("slot_id") or item.get("blank_id") or item.get("id"))
            for item in answer_obj["answer_key"]
            if isinstance(item, dict)
            and (item.get("slot_id") or item.get("blank_id") or item.get("id")) in canvas_blank_ids
        ]
        if bound_ids and set(canvas_blank_ids).issubset(set(bound_ids)):
            canvas_bindings = {f"{sid}.blank": idx for idx, sid in enumerate(bound_ids)}
            pres = answer_obj.get("presentation")
            if not isinstance(pres, dict):
                answer_obj["presentation"] = {"mode": "canvas_slots", "canvas_bindings": canvas_bindings}
                renderer["field_bindings"] = dict(canvas_bindings)
            elif pres.get("mode") == "canvas_slots":
                pres.setdefault("canvas_bindings", canvas_bindings)
                renderer.setdefault("field_bindings", dict(pres["canvas_bindings"]))
    if isinstance(raw_answer.get("explanation"), str) and raw_answer["explanation"].strip():
        answer_obj["explanation"] = raw_answer["explanation"].strip()

    semantic["answer"] = deepcopy(answer_obj)
    solvable = {
        "schema": "modu.solvable.v1.2",
        "problem_id": problem_id,
        "problem_type": problem_type,
        "inputs": {
            "target_label": clean_title,
            "unit": answer_obj["unit"],
        },
        "given": [],
        "target": {
            "ref": answer_ids[0] if answer_ids else (extracted_choice_meta["slot_id"] if extracted_choice_meta else "answer"),
            "type": "multiple_choice" if answer_obj["choices"] else "short_answer",
        },
        "method": "authored",
        "plan": [],
        "steps": [],
        "checks": [],
        "answer": deepcopy(answer_obj),
    }

    artifacts = {
        "semantic": semantic,
        "solvable": solvable,
        "layout": layout,
        "renderer": renderer,
        "svg": svg,
    }
    validate(artifacts)
    return artifacts
