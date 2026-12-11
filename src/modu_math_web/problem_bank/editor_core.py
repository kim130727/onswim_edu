"""Apply the existing layout override and renderer pipeline to a trial revision."""

from copy import deepcopy
from math import isfinite

from modu_math.layout.editor_overrides import (
    _normalize_slot_patch,
    apply_editor_overrides,
)
from modu_math.layout.validate import validate_layout_json
from modu_math.pipeline.answer_contracts import validate_answer_slot_contract
from modu_math.pipeline.validate_contracts import (
    validate_contract_bundle,
    validate_semantic_solvable_answer_match,
)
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


def validate(artifacts):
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
        validate_contract_bundle(semantic, layout, renderer)
        validate_semantic_solvable_answer_match(semantic, solvable)
        validate_answer_slot_contract(
            layout=layout, semantic=semantic, solvable=solvable
        )
    except Exception as exc:
        raise ValueError(getattr(exc, "message", str(exc))) from exc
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
            slots = [slot for slot in slots if slot.get("id") != target]
            if len(slots) != before_len:
                applied.append({"target": target, "op": "delete", "fields": []})
            continue

        if op == "add":
            if not isinstance(value, dict):
                raise ValueError(f"Add patch for {target} requires a value dict")
            kind = _slot_kind_from_patch(value)
            region_id = value.get("region_id") or fallback_region
            normalized_value, _ = _normalize_slot_patch(kind, value)
            if kind == "polygon" and "d" in normalized_value and "points" not in normalized_value:
                kind = "path"
            content = {
                k: v
                for k, v in normalized_value.items()
                if k not in {"id", "kind", "type", "region_id"}
            }
            new_slot = {
                "id": target,
                "kind": kind,
                "region_id": region_id,
                "content": content,
            }
            slots = [slot for slot in slots if slot.get("id") != target]
            slots.append(new_slot)
            applied.append({"target": target, "op": "add", "fields": sorted(content.keys())})
            continue

        if op == "update":
            if not isinstance(value, dict):
                raise ValueError(f"Update patch for {target} requires a value dict")
            found = next((slot for slot in slots if slot.get("id") == target), None)
            if found is None:
                raise ValueError(f"Layout slot not found: {target}")
            slot_kind = found.get("kind")
            normalized_value, _ = _normalize_slot_patch(slot_kind, value)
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
    return compiled, applied


def apply_answer_review(repository, editor_id, review: dict):
    """Persist answer review settings into the SQLite problem revision."""
    current = repository.get(editor_id)
    compiled = compile_answer_review(current["artifacts"], review)
    return repository.save(
        current["editor_id"],
        current["revision"],
        current["digest"],
        compiled,
        [{"op": "answer_review", "review": review}],
        "editor",
        "Answer review update",
    )


def compile_answer_review(baseline, review):
    if not isinstance(review, dict):
        raise ValueError("Expected review settings object")
    layout = deepcopy(baseline["layout"])
    solvable = deepcopy(baseline["solvable"])
    layout["answer_review"] = deepcopy(review)

    mode = review.get("mode")
    if mode in ("choice", "canvas_select"):
        choices = review.get("choices") or []
        correct_indices = [
            idx for idx, item in enumerate(choices) if isinstance(item, dict) and item.get("correct")
        ]
        solvable["answer_type"] = "choice"
        if len(correct_indices) == 1:
            solvable["answer"] = correct_indices[0]
        elif correct_indices:
            solvable["answer"] = correct_indices
    elif mode in ("short_answer", "canvas_slots", "ox"):
        answers = review.get("answers") or []
        values = [
            str(item.get("value", "")).strip()
            for item in answers
            if isinstance(item, dict)
        ]
        if len(values) == 1:
            solvable["answer"] = values[0]
        elif values:
            solvable["answer"] = values
        if review.get("accept_any_order") is True:
            solvable["accept_any_order"] = True
        elif "accept_any_order" in solvable:
            solvable["accept_any_order"] = False
    elif mode == "grouped_choice":
        groups = review.get("groups") or []
        solvable["answer"] = [
            int(g.get("correct_index", -1))
            for g in groups
            if isinstance(g, dict)
        ]

    renderer = compile_renderer_json(layout)
    if "tutor_flow" in baseline.get("renderer", {}):
        renderer["tutor_flow"] = baseline["renderer"]["tutor_flow"]
    return {
        **baseline,
        "solvable": solvable,
        "layout": layout,
        "renderer": renderer,
        "svg": "",
    }


def apply_tutor_flow(repository, editor_id, tutor_flow: list):
    """Persist tutor flow steps into the SQLite problem revision."""
    current = repository.get(editor_id)
    compiled = compile_tutor_flow(current["artifacts"], tutor_flow)
    return repository.save(
        current["editor_id"],
        current["revision"],
        current["digest"],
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
    semantic = {
        "schema": "modu.semantic.v1",
        "problem_id": problem_id,
        "problem_type": "authored",
        "prompt": clean_title,
        "answer": "",
    }
    solvable = {
        "schema": "modu.solvable.v1.2",
        "problem_id": problem_id,
        "answer_type": "short_answer",
        "answer": "",
    }
    layout = {
        "schema": "modu.layout.v1",
        "problem_id": problem_id,
        "canvas": {"width": 720, "height": 540},
        "regions": [
            {"id": "region.header", "x": 24, "y": 16, "width": 672, "height": 84},
            {"id": "region.body", "x": 24, "y": 112, "width": 672, "height": 404},
        ],
        "slots": [
            {
                "id": "slot.title",
                "kind": "text",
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
