"""Component registry backed by the existing authored layout and DSL types."""

from dataclasses import MISSING, fields
import json
from pathlib import Path
import re

from modu_math.dsl.models import base

from .editor_core import patch_fields

SLOTS = {
    "text": base.TextSlot,
    "text_box": base.TextBoxSlot,
    "choice": base.ChoiceSlot,
    "blank": base.BlankSlot,
    "label": base.LabelSlot,
    "rect": base.RectSlot,
    "line": base.LineSlot,
    "circle": base.CircleSlot,
    "polygon": base.PolygonSlot,
    "image": base.ImageSlot,
    "avatar": base.AvatarSlot,
    "icon": base.IconSlot,
    "path": base.PathSlot,
}
EDITOR_COMPONENTS = {
    "table": "src/modu_math_web/editor_next/src/konva_editor/tableUtils.ts",
    "base_ten_block": "src/modu_math_web/editor_next/src/types/editorShape.ts",
    "vertical_arithmetic": "src/modu_math_web/editor_next/src/konva_editor/verticalArithmetic.ts",
    "number_cards": "src/modu_math_web/editor_next/src/konva_editor/numberCardsTool.ts",
    "multiplication": "src/modu_math_web/editor_next/src/konva_editor/multiplicationTool.ts",
    "division": "src/modu_math_web/editor_next/src/konva_editor/divisionTool.ts",
    "interactive_widget": "packages/student-renderer/src/widgets/types.ts",
}
WIDGETS = {
    "protractor_2d": "packages/student-renderer/src/widgets/protractor/Protractor2DWidget.tsx",
    "graph_2d": "packages/student-renderer/src/widgets/graph/Graph2DWidget.tsx",
    "voxel_3d": "packages/student-renderer/src/widgets/three/Voxel3DWidget.tsx",
    "solid_3d": "packages/student-renderer/src/widgets/three/Solid3DWidget.tsx",
}
SHAPES = "src/modu_math_web/editor_next/src/types/editorShape.ts"
WIDGET_TYPES = "packages/student-renderer/src/widgets/types.ts"
CONTRACTS = {
    "table": (SHAPES, "TableCellData", "TableShape"),
    "base_ten_block": (SHAPES, "BaseTenBlockKind", "BaseTenBlockShape"),
    "vertical_arithmetic": (
        EDITOR_COMPONENTS["vertical_arithmetic"],
        "VerticalArithmeticConfig",
    ),
    "number_cards": (EDITOR_COMPONENTS["number_cards"], "NumberCardsConfig"),
    "multiplication": (EDITOR_COMPONENTS["multiplication"], "MultiplicationConfig"),
    "division": (EDITOR_COMPONENTS["division"], "DivisionConfig"),
    "interactive_widget": (
        WIDGET_TYPES,
        "InteractiveWidgetKind",
        "InteractiveWidgetSpec",
    ),
    "protractor_2d": (WIDGET_TYPES, "ProtractorWidgetProps", "defaultProtractorProps"),
    "graph_2d": (WIDGET_TYPES, "GraphWidgetProps", "defaultGraph2DProps"),
    "voxel_3d": (WIDGET_TYPES, "Voxel3DWidgetProps", "defaultVoxel3DProps"),
    "solid_3d": (WIDGET_TYPES, "Solid3DWidgetProps", "defaultSolid3DProps"),
}


def typescript_contract(kind):
    path, *names = CONTRACTS[kind]
    source = (Path(__file__).resolve().parents[3] / path).read_text(
        encoding="utf-8-sig"
    )
    declarations = {}
    for name in names:
        match = re.search(
            rf"^export (?:interface|type|function) {name}\b[^\n]*", source, re.MULTILINE
        )
        if match is None:
            raise ValueError(f"Editor definition unavailable: {name}")
        if match.group().endswith(";"):
            declarations[name] = match.group()
        elif match.group().endswith("="):
            end = source.index(";", match.end()) + 1
            declarations[name] = source[match.start() : end]
        else:
            body_end = re.search(r"^};?$", source[match.end() :], re.MULTILINE)
            if body_end is None:
                raise ValueError(f"Editor definition incomplete: {name}")
            declarations[name] = source[match.start() : match.end() + body_end.end()]
    return {"path": path, "declarations": declarations}


def describe(kind):
    slot = SLOTS.get(kind)
    if not slot and kind not in EDITOR_COMPONENTS and kind not in WIDGETS:
        raise FileNotFoundError("Component not found")
    result = {
        "id": kind,
        "trial_fields": sorted(patch_fields(kind)),
        "source": EDITOR_COMPONENTS.get(kind)
        or WIDGETS.get(kind)
        or "src/modu_math/dsl/models/base.py",
    }
    if slot:
        result["dsl_type"] = slot.__name__
        result["properties"] = {}
        for field in fields(slot):
            required = field.default is MISSING and field.default_factory is MISSING
            spec = {"type": str(field.type), "required": required}
            default = field.default if field.default is not MISSING else None
            if not required and isinstance(
                default, (type(None), str, int, float, bool, tuple)
            ):
                spec["default"] = default
            result["properties"][field.name] = spec
    if kind in CONTRACTS:
        result["typescript"] = typescript_contract(kind)
    return result


def list_components():
    return [describe(kind) for kind in (*SLOTS, *EDITOR_COMPONENTS, *WIDGETS)]


def examples(repository, kind, limit=5):
    describe(kind)
    with repository.connection() as db:
        rows = db.execute(
            """
            SELECT p.editor_id,slot.value AS example
            FROM problems p JOIN revisions r ON p.editor_id=r.editor_id AND r.revision=p.current_revision
            JOIN json_each(r.artifacts,'$.layout.slots') AS slot
            WHERE json_extract(slot.value,'$.kind')=?
               OR (json_extract(slot.value,'$.kind')='interactive_widget'
                  AND json_extract(slot.value,'$.content.widget.kind')=?)
            ORDER BY p.editor_id LIMIT ?
        """,
            (kind, kind, limit),
        )
        return [
            {"editor_id": row["editor_id"], "slot": json.loads(row["example"])}
            for row in rows
        ]
