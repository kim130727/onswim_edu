"""Apply the existing layout override and renderer pipeline to a trial revision."""

from copy import deepcopy
from math import isfinite

from modu_math.layout.editor_overrides import apply_editor_overrides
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
    if kind in TEXT_KINDS:
        result.add("text")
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
        "svg": render_svg(renderer),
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
