from __future__ import annotations

import math
import re
import json
import ast
import pprint
from dataclasses import dataclass
from typing import Any

import libcst as cst

from modu_math.pipeline.tutor_renderer_flow import normalize_tutor_renderer_flow

from .dsl_format import format_dsl_source
from .problems import resolve_problem_paths

SLOT_METADATA_FIELDS = {"interaction", "input_style", "opacity"}
BASE_SLOT_FIELDS = {"id", "prompt", "semantic_role"}
SUPPORTED_SLOTS = {
    "TextSlot": {
        "text",
        "x",
        "y",
        "width",
        "height",
        "font_size",
        "max_width",
        "font_family",
        "align",
        "valign",
        "line_height",
        "anchor",
        "fill",
        "style_role",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "TextBoxSlot": {
        "text",
        "x",
        "y",
        "width",
        "height",
        "font_size",
        "font_family",
        "align",
        "valign",
        "line_height",
        "fill",
        "style_role",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "BlankSlot": {
        "answer_key",
        "placeholder",
        "x",
        "y",
        "width",
        "height",
        "fill",
        "stroke",
        "stroke_width",
    }
    | SLOT_METADATA_FIELDS,
    "CircleSlot": {
        "cx",
        "cy",
        "r",
        "stroke",
        "stroke_width",
        "stroke_dasharray",
        "fill",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "LineSlot": {
        "x1",
        "y1",
        "x2",
        "y2",
        "stroke",
        "stroke_width",
        "stroke_dasharray",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "RectSlot": {
        "x",
        "y",
        "width",
        "height",
        "stroke",
        "stroke_width",
        "stroke_dasharray",
        "rx",
        "ry",
        "fill",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "PolygonSlot": {
        "points",
        "stroke",
        "stroke_width",
        "stroke_dasharray",
        "fill",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "ImageSlot": {
        "href",
        "x",
        "y",
        "width",
        "height",
        "preserve_aspect_ratio",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "AvatarSlot": {
        "framing",
        "skin",
        "hair",
        "hair_color",
        "eyes",
        "eyebrows",
        "nose",
        "mouth",
        "glasses",
        "accessory",
        "pose",
        "cloth_color",
        "backdrop",
        "x",
        "y",
        "width",
        "height",
        "preserve_aspect_ratio",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "IconSlot": {
        "name",
        "color",
        "label",
        "fill_level",
        "tilt",
        "x",
        "y",
        "width",
        "height",
        "preserve_aspect_ratio",
        "transform",
    }
    | SLOT_METADATA_FIELDS,
    "PathSlot": {"d", "stroke", "stroke_width", "stroke_dasharray", "fill", "transform"}
    | SLOT_METADATA_FIELDS,
}
SLOT_KIND_TO_CTOR = {
    "text": "TextSlot",
    "text_box": "TextBoxSlot",
    "circle": "CircleSlot",
    "line": "LineSlot",
    "rect": "RectSlot",
    "polygon": "PolygonSlot",
    "image": "ImageSlot",
    "avatar": "AvatarSlot",
    "icon": "IconSlot",
    "path": "PathSlot",
}
FRACTION_SLOT_PARTS = {"whole", "num", "bar", "den"}
FRACTION_MOVE_FIELDS = {"move_dx", "move_dy"}
PERSON_SLOT_PARTS = {"body", "head", "eye1", "eye2", "mouth"}
CHARACTER_MOVE_FIELDS = {"move_dx", "move_dy"}
FIGURE_MOVE_FIELDS = {"move_dx", "move_dy"}
SLOT_MOVE_FIELDS = {"move_dx", "move_dy"}
BASE_TEN_HELPERS = {"_base_ten_model", "_partition_box"}
PLACE_HELPERS = {"school_slots", "house_slots", "playground_slots"}
PAPER_FOLD_SEQUENCE_HELPERS = {"circle_fold_sequence_slots"}
PAPER_FOLD_SINGLE_HELPERS = {
    "folded_half_circle_slots",
    "opened_circle_with_fold_slots",
}
GRID_HELPERS = {"_grid_slots"}
CANDIDATE_POINT_HELPERS = {"_candidate_slots"}
MEASUREMENT_TOOL_HELPERS = {"compass_on_ruler_slots"}
CANVAS_TARGETS = {"__canvas__", "canvas"}
CANVAS_FIELDS = {"width", "height"}
EDITOR_OVERRIDE_FIELDS = (
    set().union(*SUPPORTED_SLOTS.values())
    | BASE_SLOT_FIELDS
    | {"kind", "semantic_role_source", "widget", "flow_block"}
) - {"move_dx", "move_dy"}
FAST_ADD_OVERRIDE_KINDS = {
    "text",
    "text_box",
    "circle",
    "line",
    "rect",
    "image",
    "avatar",
    "icon",
    "path",
    "interactive_widget",
}
TEXT_SLOT_COMPAT_FIELDS = {
    "TextSlot": {"kind"},
    "TextBoxSlot": {"max_width", "anchor", "kind"},
}
SLOT_COMPAT_FIELDS = {
    **TEXT_SLOT_COMPAT_FIELDS,
    "PolygonSlot": {"d"},
}


@dataclass
class AppliedPatch:
    target: str
    op: str
    fields: list[str]


class DslPatchError(ValueError):
    pass


class TutorRendererFlowUpdater(cst.CSTTransformer):
    def __init__(self, flow: list[dict[str, Any]], variable_name: str = "TUTOR_RENDERER_FLOW"):
        self.flow = flow
        self.variable_name = variable_name
        self.updated = False

    def _assignment(self) -> cst.SimpleStatementLine:
        literal = pprint.pformat(self.flow, width=100, sort_dicts=False)
        return cst.parse_statement(f"{self.variable_name} = {literal}\n")

    def leave_SimpleStatementLine(
        self,
        original_node: cst.SimpleStatementLine,
        updated_node: cst.SimpleStatementLine,
    ) -> cst.SimpleStatementLine:
        if len(original_node.body) != 1:
            return updated_node
        statement = original_node.body[0]
        if not isinstance(statement, cst.Assign) or len(statement.targets) != 1:
            return updated_node
        target = statement.targets[0].target
        if not isinstance(target, cst.Name) or target.value != self.variable_name:
            return updated_node
        self.updated = True
        return self._assignment()

    def leave_Module(
        self, original_node: cst.Module, updated_node: cst.Module
    ) -> cst.Module:
        if self.updated:
            return updated_node
        body = list(updated_node.body)
        body.append(self._assignment())
        self.updated = True
        return updated_node.with_changes(body=tuple(body))


def _normalize_slot_id(value: str) -> str:
    return "".join(ch for ch in value.lower() if ch.isalnum())


def _renderer_element_slot_target(value: str) -> str:
    return re.sub(r"\.(?:text|line|rect|path|polygon|circle|image|blank)$", "", value)


def _measurement_tool_base_from_slot_id(slot_id: str) -> str | None:
    match = re.match(r"^(slot\..+)\.(?:ruler|compass)(?:\.|$)", slot_id)
    return match.group(1) if match else None


class SlotIdCollector(cst.CSTVisitor):
    def __init__(self) -> None:
        self.slot_ids: set[str] = set()

    def visit_Call(self, node: cst.Call) -> None:
        slot_type = _call_name(node)
        if slot_type not in SUPPORTED_SLOTS:
            return
        id_arg = _keyword_arg(node, "id")
        if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
            return
        try:
            slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
        except Exception:
            return
        if isinstance(slot_id, str) and slot_id:
            self.slot_ids.add(slot_id)


def _resolve_target_slot_id(module: cst.Module, target: str) -> str:
    collector = SlotIdCollector()
    module.visit(collector)
    if target in collector.slot_ids:
        return target
    norm_target = _normalize_slot_id(target)
    candidates = [
        sid for sid in collector.slot_ids if _normalize_slot_id(sid) == norm_target
    ]
    if len(candidates) == 1:
        return candidates[0]
    # Allow unique prefix matching for shorthand ids like "slot.q".
    prefix_candidates = [sid for sid in collector.slot_ids if sid.startswith(target)]
    if len(prefix_candidates) == 1:
        return prefix_candidates[0]
    norm_prefix_candidates = [
        sid
        for sid in collector.slot_ids
        if _normalize_slot_id(sid).startswith(norm_target)
    ]
    if len(norm_prefix_candidates) == 1:
        return norm_prefix_candidates[0]
    return target


def _arg_value_to_cst(value: Any) -> cst.BaseExpression:
    if isinstance(value, str):
        return cst.SimpleString(repr(value))
    if isinstance(value, bool):
        return cst.Name("True" if value else "False")
    if isinstance(value, int):
        return cst.Integer(str(value))
    if isinstance(value, float):
        return cst.Float(repr(value))
    if value is None:
        return cst.Name("None")
    if isinstance(value, list):
        return cst.List([cst.Element(_arg_value_to_cst(v)) for v in value])
    if isinstance(value, tuple):
        return cst.Tuple([cst.Element(_arg_value_to_cst(v)) for v in value])
    if isinstance(value, dict):
        return cst.Dict(
            [
                cst.DictElement(
                    key=_arg_value_to_cst(k),
                    value=_arg_value_to_cst(v),
                )
                for k, v in value.items()
            ]
        )
    raise DslPatchError(f"unsupported value type: {type(value).__name__}")


def _call_name(node: cst.Call) -> str | None:
    if isinstance(node.func, cst.Name):
        return node.func.value
    return None


def _qualified_name(node: cst.BaseExpression | None) -> str:
    if isinstance(node, cst.Name):
        return node.value
    if isinstance(node, cst.Attribute):
        prefix = _qualified_name(node.value)
        return f"{prefix}.{node.attr.value}" if prefix else node.attr.value
    return ""


class DslImportEnsurer(cst.CSTTransformer):
    def __init__(self, name: str):
        self.name = name
        self.saw_dsl_import = False
        self.changed = False

    def leave_ImportFrom(
        self, original_node: cst.ImportFrom, updated_node: cst.ImportFrom
    ) -> cst.ImportFrom:
        if _qualified_name(original_node.module) != "modu_math.dsl":
            return updated_node
        self.saw_dsl_import = True
        if isinstance(updated_node.names, cst.ImportStar):
            return updated_node

        names = list(updated_node.names)
        for alias in names:
            if isinstance(alias.name, cst.Name) and alias.name.value == self.name:
                return updated_node

        names.append(cst.ImportAlias(name=cst.Name(self.name)))
        self.changed = True
        return updated_node.with_changes(names=tuple(names))

    def leave_Module(
        self, original_node: cst.Module, updated_node: cst.Module
    ) -> cst.Module:
        if self.saw_dsl_import:
            return updated_node

        import_stmt = cst.parse_statement(f"from modu_math.dsl import {self.name}\n")
        body = list(updated_node.body)
        insert_at = 0
        while insert_at < len(body):
            stmt = body[insert_at]
            if (
                isinstance(stmt, cst.SimpleStatementLine)
                and stmt.body
                and isinstance(stmt.body[0], cst.ImportFrom)
                and _qualified_name(stmt.body[0].module) == "__future__"
            ):
                insert_at += 1
                continue
            break
        body.insert(insert_at, import_stmt)
        self.changed = True
        return updated_node.with_changes(body=tuple(body))


def _ensure_dsl_import(module: cst.Module, name: str) -> cst.Module:
    ensurer = DslImportEnsurer(name)
    return module.visit(ensurer)


def _keyword_arg(call: cst.Call, name: str) -> cst.Arg | None:
    for arg in call.args:
        if arg.keyword and arg.keyword.value == name:
            return arg
    return None


def _keyword_index(args: list[cst.Arg], name: str) -> int | None:
    for idx, arg in enumerate(args):
        if arg.keyword and arg.keyword.value == name:
            return idx
    return None


def _shift_numeric_expr(expr: cst.BaseExpression, delta: float) -> cst.BaseExpression:
    if delta == 0:
        return expr
    code = cst.Module([]).code_for_node(expr)
    return cst.parse_expression(f"({code}) + ({repr(delta)})")


class SlotUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = dict(fields)
        self.updated = False
        self.converted_to_textbox = False
        self.converted_to_text = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        slot_type = _call_name(original_node)
        if slot_type not in SUPPORTED_SLOTS:
            return updated_node

        id_arg = _keyword_arg(original_node, "id")
        if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
            return updated_node

        try:
            slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
        except Exception:
            return updated_node

        if slot_id != self.target:
            return updated_node

        if set(self.fields).issubset(SLOT_MOVE_FIELDS):
            dx = float(self.fields.get("move_dx", 0.0))
            dy = float(self.fields.get("move_dy", 0.0))
            args = list(updated_node.args)
            if _shift_slot_call_args(args, slot_type, dx, dy):
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        converted_func = None
        target_kind = self.fields.get("kind")
        if slot_type == "TextSlot" and (
            target_kind == "text_box"
            or (
                "width" in self.fields
                and "height" in self.fields
                and ("align" in self.fields or "line_height" in self.fields)
            )
        ):
            converted_func = cst.Name("TextBoxSlot")
            slot_type = "TextBoxSlot"
            self.converted_to_textbox = True
            if "align" not in self.fields:
                anchor_arg = _keyword_arg(original_node, "anchor")
                if anchor_arg is not None and isinstance(
                    anchor_arg.value, cst.SimpleString
                ):
                    try:
                        anchor_val = cst.parse_expression(
                            anchor_arg.value.value
                        ).evaluated_value
                        align_map = {
                            "start": "left",
                            "middle": "center",
                            "end": "right",
                        }
                        if anchor_val in align_map:
                            self.fields["align"] = align_map[anchor_val]
                    except Exception:
                        pass
        elif slot_type == "TextBoxSlot" and target_kind == "text":
            converted_func = cst.Name("TextSlot")
            slot_type = "TextSlot"
            self.converted_to_text = True

        allowed = SUPPORTED_SLOTS[slot_type] | BASE_SLOT_FIELDS
        fields = _compatible_slot_fields(slot_type, self.fields)
        invalid = sorted(set(fields) - allowed)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for {slot_type}: {', '.join(invalid)}"
            )

        args = [
            arg
            for arg in updated_node.args
            if not (arg.keyword and arg.keyword.value not in allowed)
        ]
        for field_name, field_value in fields.items():
            if field_name == "kind":
                continue
            if field_value is None:
                args = [
                    arg
                    for arg in args
                    if not (arg.keyword and arg.keyword.value == field_name)
                ]
                continue
            replacement = cst.Arg(
                keyword=cst.Name(field_name), value=_arg_value_to_cst(field_value)
            )
            replaced = False
            for idx, arg in enumerate(args):
                if arg.keyword and arg.keyword.value == field_name:
                    args[idx] = replacement
                    replaced = True
                    break
            if not replaced:
                args.append(replacement)

        self.updated = True
        if converted_func is not None:
            return updated_node.with_changes(func=converted_func, args=tuple(args))
        return updated_node.with_changes(args=tuple(args))


def _compatible_slot_fields(slot_type: str, fields: dict[str, Any]) -> dict[str, Any]:
    """Drop known compatibility fields before updating or creating a slot."""
    removable = SLOT_COMPAT_FIELDS.get(slot_type, set()) | {"kind"}
    result = {name: value for name, value in fields.items() if name not in removable}
    # Konva sends transformed polygons as paths, including in mixed update/add batches.
    if slot_type == "PolygonSlot" and "points" not in result and "d" in fields:
        points = _points_from_polygon_path(fields["d"])
        if points is not None:
            result["points"] = points
    return result


class CanvasUpdater(cst.CSTTransformer):
    def __init__(self, fields: dict[str, Any]):
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if self.updated or _call_name(original_node) != "Canvas":
            return updated_node

        invalid = sorted(set(self.fields) - CANVAS_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for Canvas: {', '.join(invalid)}"
            )

        args = list(updated_node.args)
        for field_name, field_value in self.fields.items():
            _replace_or_append_arg(args, field_name, int(field_value))

        self.updated = True
        return updated_node.with_changes(args=tuple(args))


class FractionSlotsUpdater(cst.CSTTransformer):
    def __init__(self, target_prefix: str, fields: dict[str, Any]):
        self.target_prefix = target_prefix
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        slot_type = _call_name(original_node)
        if slot_type != "fraction_slots":
            return updated_node

        prefix_arg = _keyword_arg(original_node, "id_prefix")
        if prefix_arg is None or not isinstance(prefix_arg.value, cst.SimpleString):
            return updated_node

        try:
            id_prefix = cst.parse_expression(prefix_arg.value.value).evaluated_value
        except Exception:
            return updated_node
        if id_prefix != self.target_prefix:
            return updated_node

        args = list(updated_node.args)
        changed = False

        if "font_size" in self.fields:
            _replace_or_append_arg(args, "font_size", int(self.fields["font_size"]))
            changed = True
        if "fill" in self.fields:
            _replace_or_append_arg(args, "fill", self.fields["fill"])
            _replace_or_append_arg(
                args, "stroke", self.fields.get("stroke", self.fields["fill"])
            )
            changed = True

        move_dx = float(self.fields.get("move_dx", 0.0))
        move_dy = float(self.fields.get("move_dy", 0.0))
        if move_dx != 0.0 or move_dy != 0.0:
            kw_to_index: dict[str, int] = {}
            for idx, arg in enumerate(args):
                if arg.keyword:
                    kw_to_index[arg.keyword.value] = idx

            required = ("x", "numerator_y", "bar_y", "denominator_y")
            missing = [name for name in required if name not in kw_to_index]
            if missing:
                raise DslPatchError(
                    f"fraction_slots missing required arg(s): {', '.join(missing)}"
                )

            def _replace_numeric_arg(name: str, delta: float) -> None:
                idx = kw_to_index[name]
                original = args[idx]
                args[idx] = cst.Arg(
                    keyword=cst.Name(name),
                    value=_shift_numeric_expr(original.value, delta),
                )

            _replace_numeric_arg("x", move_dx)
            _replace_numeric_arg("numerator_y", move_dy)
            _replace_numeric_arg("bar_y", move_dy)
            _replace_numeric_arg("denominator_y", move_dy)
            changed = True

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


class FractionPartsUpdater(cst.CSTTransformer):
    def __init__(self, target_prefix: str, fields: dict[str, Any]):
        self.target_prefix = target_prefix
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        slot_type = _call_name(original_node)
        if slot_type not in SUPPORTED_SLOTS:
            return updated_node

        id_arg = _keyword_arg(original_node, "id")
        if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
            return updated_node
        try:
            slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
        except Exception:
            return updated_node
        if not isinstance(slot_id, str):
            return updated_node
        if not any(
            slot_id == f"{self.target_prefix}.{part}" for part in FRACTION_SLOT_PARTS
        ):
            return updated_node

        args = list(updated_node.args)
        changed = False

        if "font_size" in self.fields and slot_type in {"TextSlot", "TextBoxSlot"}:
            _replace_or_append_arg(args, "font_size", int(self.fields["font_size"]))
            changed = True
        if "fill" in self.fields:
            if slot_type in {"TextSlot", "TextBoxSlot"}:
                _replace_or_append_arg(args, "fill", self.fields["fill"])
                changed = True
            elif slot_type == "LineSlot":
                _replace_or_append_arg(args, "stroke", self.fields["fill"])
                changed = True

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        if dx != 0.0 or dy != 0.0:
            if _shift_slot_call_args(args, slot_type, dx, dy):
                changed = True

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


def _replace_or_append_arg(args: list[cst.Arg], name: str, value: Any) -> None:
    replacement = cst.Arg(keyword=cst.Name(name), value=_arg_value_to_cst(value))
    for idx, arg in enumerate(args):
        if arg.keyword and arg.keyword.value == name:
            args[idx] = replacement
            return
    args.append(replacement)


def _shift_or_append_numeric_arg(
    args: list[cst.Arg], name: str, delta: float, default: float | None = None
) -> bool:
    if delta == 0 and default is None:
        return False
    for idx, arg in enumerate(args):
        if arg.keyword and arg.keyword.value == name:
            args[idx] = cst.Arg(
                keyword=cst.Name(name), value=_shift_numeric_expr(arg.value, delta)
            )
            return True
    if default is not None:
        args.append(
            cst.Arg(keyword=cst.Name(name), value=_arg_value_to_cst(default + delta))
        )
        return True
    return False


def _shift_slot_call_args(
    args: list[cst.Arg], slot_type: str, dx: float, dy: float
) -> bool:
    changed = False
    if slot_type in {"TextSlot", "TextBoxSlot", "RectSlot"}:
        changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "y", dy) or changed
    elif slot_type == "CircleSlot":
        changed = _shift_or_append_numeric_arg(args, "cx", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "cy", dy) or changed
    elif slot_type == "LineSlot":
        for name, delta in (("x1", dx), ("x2", dx), ("y1", dy), ("y2", dy)):
            changed = _shift_or_append_numeric_arg(args, name, delta) or changed
    elif slot_type == "PolygonSlot":
        changed = _shift_points_arg(args, dx, dy) or changed
    elif slot_type == "PathSlot":
        changed = _shift_path_d_arg(args, dx, dy) or changed
    return changed


def _shift_points_arg(args: list[cst.Arg], dx: float, dy: float) -> bool:
    for idx, arg in enumerate(args):
        if not arg.keyword or arg.keyword.value != "points":
            continue
        try:
            points = ast.literal_eval(cst.Module([]).code_for_node(arg.value))
        except Exception:
            return False
        if not isinstance(points, (list, tuple)):
            return False
        shifted: list[list[float]] = []
        for point in points:
            if not isinstance(point, (list, tuple)) or len(point) != 2:
                return False
            x, y = point
            if not isinstance(x, (int, float)) or not isinstance(y, (int, float)):
                return False
            shifted.append([float(x) + dx, float(y) + dy])
        args[idx] = cst.Arg(
            keyword=cst.Name("points"), value=_arg_value_to_cst(shifted)
        )
        return True
    return False


def _shift_path_d_arg(args: list[cst.Arg], dx: float, dy: float) -> bool:
    for idx, arg in enumerate(args):
        if (
            not arg.keyword
            or arg.keyword.value != "d"
            or not isinstance(arg.value, cst.SimpleString)
        ):
            continue
        try:
            d = cst.parse_expression(arg.value.value).evaluated_value
        except Exception:
            return False
        if not isinstance(d, str):
            return False
        number_index = 0

        def repl(match: re.Match[str]) -> str:
            nonlocal number_index
            raw = match.group(0)
            value = float(raw)
            delta = dx if number_index % 2 == 0 else dy
            number_index += 1
            shifted = value + delta
            if shifted.is_integer():
                return str(int(shifted))
            return f"{shifted:.6f}".rstrip("0").rstrip(".")

        shifted_d = re.sub(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)", repl, d)
        args[idx] = cst.Arg(keyword=cst.Name("d"), value=_arg_value_to_cst(shifted_d))
        return True
    return False


def _first_string_arg(call: cst.Call, keyword_name: str) -> str | None:
    arg: cst.Arg | None = None
    if call.args and call.args[0].keyword is None:
        arg = call.args[0]
    else:
        arg = _keyword_arg(call, keyword_name)
    if arg is None or not isinstance(arg.value, cst.SimpleString):
        return None
    try:
        value = cst.parse_expression(arg.value.value).evaluated_value
    except Exception:
        return None
    return value if isinstance(value, str) else None


def _path_number_bounds(d: str) -> tuple[float, float, float, float] | None:
    numbers = [
        float(m.group(0)) for m in re.finditer(r"[-+]?(?:\d+(?:\.\d*)?|\.\d+)", d)
    ]
    if len(numbers) < 4:
        return None
    xs = numbers[0::2]
    ys = numbers[1::2]
    return min(xs), min(ys), max(xs), max(ys)


def _write_text_resilient(path: Path, text: str) -> None:
    """Write UTF-8 text safely across Windows/Docker Desktop bind mounts.

    Docker Desktop's host filesystem bridge can raise transient Errno 22 (EINVAL),
    Errno 16 (EBUSY), or Errno 13 (EACCES) during direct O_TRUNC writes.
    """
    import errno
    import os
    import tempfile
    import time

    encoded = text.encode("utf-8")
    retryable = {errno.EINVAL, errno.EBUSY, errno.EACCES, errno.EAGAIN}
    last_exc: OSError | None = None
    for attempt in range(4):
        try:
            path.write_bytes(encoded)
            return
        except OSError as exc:
            last_exc = exc
            if exc.errno not in retryable:
                raise
            # Fallback to atomic temp-file replace in the same directory.
            tmp_path: Path | None = None
            try:
                fd, tmp_name = tempfile.mkstemp(
                    prefix=f".{path.name}.", suffix=".tmp", dir=str(path.parent)
                )
                tmp_path = Path(tmp_name)
                try:
                    os.write(fd, encoded)
                finally:
                    os.close(fd)
                os.replace(tmp_path, path)
                return
            except OSError as replace_exc:
                last_exc = replace_exc
                if tmp_path is not None:
                    try:
                        tmp_path.unlink(missing_ok=True)
                    except OSError:
                        pass
                if replace_exc.errno not in retryable:
                    raise
            time.sleep(0.05 * (attempt + 1))
    if last_exc is not None:
        raise last_exc


def _editor_overrides_path(paths: Any):
    from modu_math.layout.shared_layout import override_path
    return override_path(paths.dsl_path)


def _layout_artifact_path(paths: Any):
    return paths.base_dir / f"{paths.artifact_base}.layout.json"


def _load_layout_artifact(paths: Any) -> dict[str, Any] | None:
    from modu_math.dsl.problem_store import consolidated
    if consolidated(paths.dsl_path):
        from .artifact_cache import get_artifacts
        return get_artifacts(paths).get("layout")
    path = _layout_artifact_path(paths)
    if not path.exists():
        return None
    try:
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    except (OSError, json.JSONDecodeError):
        return None
    return loaded if isinstance(loaded, dict) else None


def _default_editor_region_id(paths: Any) -> str | None:
    layout = _load_layout_artifact(paths)
    if not layout:
        return None
    first_region_id: str | None = None
    for region in layout.get("regions", []):
        if not isinstance(region, dict) or not isinstance(region.get("id"), str):
            continue
        region_id = region["id"]
        if first_region_id is None:
            first_region_id = region_id
        if region.get("role") == "diagram" or region_id == "region.diagram":
            return region_id
    return first_region_id


def _slot_kind_from_layout_artifact(paths: Any, target: str) -> str | None:
    loaded = _load_layout_artifact(paths)
    if loaded is None:
        return None
    for slot in loaded.get("slots", []):
        if (
            isinstance(slot, dict)
            and slot.get("id") == target
            and isinstance(slot.get("kind"), str)
        ):
            return slot["kind"]
    return None


def _points_from_polygon_path(d: Any) -> list[list[float]] | None:
    if not isinstance(d, str) or not d.strip():
        return None
    commands = set(re.findall(r"[A-Za-z]", d))
    if commands - {"M", "m", "L", "l", "Z", "z"}:
        return None
    numbers = [
        float(match.group(0))
        for match in re.finditer(r"[-+]?(?:\d*\.\d+|\d+)(?:e[-+]?\d+)?", d)
    ]
    if len(numbers) < 6 or len(numbers) % 2:
        return None
    return [[numbers[index], numbers[index + 1]] for index in range(0, len(numbers), 2)]


def _normalize_editor_override_fields(
    paths: Any, target: str, fields: dict[str, Any]
) -> dict[str, Any]:
    if "d" not in fields or _slot_kind_from_layout_artifact(paths, target) != "polygon":
        return fields
    normalized = dict(fields)
    points = _points_from_polygon_path(normalized.pop("d"))
    if points is not None and "points" not in normalized:
        normalized["points"] = points
    return normalized


def _resolve_slot_move_delta(
    paths: Any, target: str, value: dict[str, Any]
) -> dict[str, Any] | None:
    if "move_dx" not in value and "move_dy" not in value:
        return dict(value)

    dx = float(value.get("move_dx", 0.0))
    dy = float(value.get("move_dy", 0.0))
    result = {k: v for k, v in value.items() if k not in ("move_dx", "move_dy")}

    current_content: dict[str, Any] = {}
    overrides_path = _editor_overrides_path(paths)
    if overrides_path.exists():
        try:
            overrides = json.loads(overrides_path.read_text(encoding="utf-8-sig"))
            if isinstance(overrides, dict):
                slot_data = overrides.get("slots", {}).get(target)
                if isinstance(slot_data, dict):
                    current_content.update(slot_data)
        except Exception:
            pass

    layout = _load_layout_artifact(paths)
    if layout and isinstance(layout, dict):
        for slot in layout.get("slots", []):
            if isinstance(slot, dict) and slot.get("id") == target:
                content = slot.get("content", {})
                if isinstance(content, dict):
                    for k, v in content.items():
                        if k not in current_content:
                            current_content[k] = v
                break

    if "x" in current_content and "y" in current_content:
        result["x"] = round(float(current_content["x"]) + dx, 3)
        result["y"] = round(float(current_content["y"]) + dy, 3)
        return result

    if "cx" in current_content and "cy" in current_content:
        result["cx"] = round(float(current_content["cx"]) + dx, 3)
        result["cy"] = round(float(current_content["cy"]) + dy, 3)
        return result

    if (
        "x1" in current_content
        and "y1" in current_content
        and "x2" in current_content
        and "y2" in current_content
    ):
        result["x1"] = round(float(current_content["x1"]) + dx, 3)
        result["y1"] = round(float(current_content["y1"]) + dy, 3)
        result["x2"] = round(float(current_content["x2"]) + dx, 3)
        result["y2"] = round(float(current_content["y2"]) + dy, 3)
        return result

    if "points" in current_content and isinstance(current_content["points"], (list, tuple)):
        result["points"] = [
            [round(float(p[0]) + dx, 3), round(float(p[1]) + dy, 3)]
            for p in current_content["points"]
            if isinstance(p, (list, tuple)) and len(p) >= 2
        ]
        return result

    return None


def _save_editor_slot_override(paths: Any, target: str, fields: dict[str, Any]) -> None:
    fields = _normalize_editor_override_fields(paths, target, fields)
    invalid = sorted(set(fields) - EDITOR_OVERRIDE_FIELDS)
    if invalid:
        raise DslPatchError(f"unsupported override field(s): {', '.join(invalid)}")
    path = _editor_overrides_path(paths)
    data: dict[str, Any] = {}
    if path.exists():
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(loaded, dict):
            data = loaded
    slots = data.setdefault("slots", {})
    if not isinstance(slots, dict):
        slots = {}
        data["slots"] = slots
    current = slots.setdefault(target, {})
    if not isinstance(current, dict):
        current = {}
        slots[target] = current
    for key, value in fields.items():
        if value is None:
            current.pop(key, None)
        else:
            current[key] = value
    if not current:
        slots.pop(target, None)
    if not slots:
        data.pop("slots", None)
    data["version"] = 1
    _write_text_resilient(
        path, json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    )


def _save_editor_slot_region(paths: Any, target: str, region_id: str | None) -> None:
    path = _editor_overrides_path(paths)
    data: dict[str, Any] = {}
    if path.exists():
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(loaded, dict):
            data = loaded

    regions = data.setdefault("slot_regions", {})
    if not isinstance(regions, dict):
        regions = {}
        data["slot_regions"] = regions
    if region_id:
        regions[target] = region_id
    else:
        regions.pop(target, None)
    if not regions:
        data.pop("slot_regions", None)
    data["version"] = 1
    _write_text_resilient(
        path, json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    )


def _save_editor_canvas_override(paths: Any, fields: dict[str, Any]) -> None:
    invalid = sorted(set(fields) - CANVAS_FIELDS)
    if invalid:
        raise DslPatchError(
            f"unsupported canvas override field(s): {', '.join(invalid)}"
        )
    path = _editor_overrides_path(paths)
    data: dict[str, Any] = {}
    if path.exists():
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(loaded, dict):
            data = loaded
    canvas = data.setdefault("canvas", {})
    if not isinstance(canvas, dict):
        canvas = {}
        data["canvas"] = canvas
    for key, value in fields.items():
        if value is None:
            canvas.pop(key, None)
        else:
            canvas[key] = value
    if not canvas:
        data.pop("canvas", None)
    data["version"] = 1
    _write_text_resilient(
        path, json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    )


def _clear_editor_canvas_override(paths: Any) -> None:
    path = _editor_overrides_path(paths)
    if not path.exists():
        return
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(loaded, dict) or "canvas" not in loaded:
        return
    loaded.pop("canvas", None)
    loaded["version"] = 1
    _write_text_resilient(
        path, json.dumps(loaded, ensure_ascii=False, indent=2) + "\n"
    )


def _clear_editor_slot_override_fields(
    paths: Any, target: str, fields: list[str] | tuple[str, ...] | set[str]
) -> None:
    path = _editor_overrides_path(paths)
    if not path.exists():
        return
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(loaded, dict):
        return
    slots = loaded.get("slots")
    if not isinstance(slots, dict):
        return
    current = slots.get(target)
    if not isinstance(current, dict):
        return
    for field in fields:
        current.pop(field, None)
    if not current:
        slots.pop(target, None)
    if not slots:
        loaded.pop("slots", None)
    loaded["version"] = 1
    path.write_text(
        json.dumps(loaded, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _save_editor_slot_delete(paths: Any, target: str) -> None:
    path = _editor_overrides_path(paths)
    data: dict[str, Any] = {}
    if path.exists():
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(loaded, dict):
            data = loaded
    deleted = data.setdefault("deleted_slots", [])
    if not isinstance(deleted, list):
        deleted = []
        data["deleted_slots"] = deleted

    targets_to_delete = [target]
    base_target = re.sub(
        r"\.(blank|rect|text|line|path|circle|polygon|image|box|outer|inner|number|expr|expression)$",
        "",
        target,
    )
    if base_target != target and base_target.startswith("slot."):
        targets_to_delete.append(base_target)

    for t in targets_to_delete:
        if t not in deleted:
            deleted.append(t)
    slots = data.get("slots")
    if isinstance(slots, dict):
        for t in targets_to_delete:
            slots.pop(t, None)
    slot_regions = data.get("slot_regions")
    if isinstance(slot_regions, dict):
        for t in targets_to_delete:
            slot_regions.pop(t, None)
        if not slot_regions:
            data.pop("slot_regions", None)
    data["version"] = 1
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    _propagate_slot_delete_to_translations(paths, targets_to_delete)


def _propagate_slot_delete_to_translations(
    paths: Any, targets_to_delete: list[str]
) -> None:
    from modu_math.dsl.problem_store import (
        location,
        read_document,
        document_path,
        atomic_write,
        LANGUAGES,
    )

    loc = location(paths.dsl_path)
    if loc is None or loc[1] != "ko":
        return
    canonical, _, root = loc
    doc_path = document_path(canonical)
    if doc_path.is_file():
        try:
            doc = read_document(doc_path)
            changed = False
            for lang, lang_data in doc.get("languages", {}).items():
                if not isinstance(lang_data, dict):
                    continue
                overrides = lang_data.setdefault("editor_overrides", {})
                if not isinstance(overrides, dict):
                    continue
                deleted = overrides.setdefault("deleted_slots", [])
                if not isinstance(deleted, list):
                    deleted = []
                    overrides["deleted_slots"] = deleted
                for t in targets_to_delete:
                    if t not in deleted:
                        deleted.append(t)
                        changed = True
                slots = overrides.get("slots")
                if isinstance(slots, dict):
                    for t in targets_to_delete:
                        if t in slots:
                            slots.pop(t, None)
                            changed = True
                    if any("avatar" in t for t in targets_to_delete):
                        for ak in list(slots.keys()):
                            if "avatar" in ak:
                                slots.pop(ak, None)
                                changed = True
                regions = overrides.get("slot_regions")
                if isinstance(regions, dict):
                    for t in targets_to_delete:
                        if t in regions:
                            regions.pop(t, None)
                            changed = True
            if changed:
                atomic_write(
                    doc_path,
                    (json.dumps(doc, ensure_ascii=False, indent=2) + "\n").encode(),
                )
        except Exception:
            pass
    else:
        try:
            relative = paths.dsl_path.resolve().relative_to(root / "ko")
            for lang in LANGUAGES - {"ko"}:
                lang_dsl = root / lang / relative
                from modu_math.layout.shared_layout import override_path

                lang_overrides_path = override_path(lang_dsl)
                if lang_overrides_path.exists():
                    try:
                        lo = json.loads(
                            lang_overrides_path.read_text(encoding="utf-8-sig")
                        )
                    except Exception:
                        continue
                    if not isinstance(lo, dict):
                        continue
                    l_changed = False
                    l_del = lo.setdefault("deleted_slots", [])
                    if not isinstance(l_del, list):
                        l_del = []
                        lo["deleted_slots"] = l_del
                    for t in targets_to_delete:
                        if t not in l_del:
                            l_del.append(t)
                            l_changed = True
                    l_slots = lo.get("slots")
                    if isinstance(l_slots, dict):
                        for t in targets_to_delete:
                            if t in l_slots:
                                l_slots.pop(t, None)
                                l_changed = True
                        if any("avatar" in t for t in targets_to_delete):
                            for ak in list(l_slots.keys()):
                                if "avatar" in ak:
                                    l_slots.pop(ak, None)
                                    l_changed = True
                    if l_changed:
                        lang_overrides_path.write_text(
                            json.dumps(lo, ensure_ascii=False, indent=2) + "\n",
                            encoding="utf-8",
                        )
        except Exception:
            pass


def _fast_add_override_fields(
    value: dict[str, Any],
) -> tuple[dict[str, Any], str | None] | None:
    kind = value.get("kind")
    if not isinstance(kind, str) or kind not in FAST_ADD_OVERRIDE_KINDS:
        return None
    if kind != "interactive_widget" and kind not in SLOT_KIND_TO_CTOR:
        raise DslPatchError(f"unsupported slot kind for add: {kind}")

    content = value.get("content")
    if not isinstance(content, dict):
        raise DslPatchError("add patch value.content must be an object")
    if "points" in content:
        return None
    invalid = sorted(set(content) - EDITOR_OVERRIDE_FIELDS)
    if invalid:
        raise DslPatchError(f"unsupported override field(s): {', '.join(invalid)}")

    region_id = value.get("region_id")
    if region_id is not None and not isinstance(region_id, str):
        raise DslPatchError("add patch value.region_id must be a string")
    result = dict(content)
    if kind in {"interactive_widget", "avatar", "icon"}:
        result["kind"] = kind
    return result, region_id


def _try_apply_fast_editor_overrides(
    paths: Any, patches: list[dict[str, Any]]
) -> list[AppliedPatch] | None:
    actions: list[tuple[str, str, dict[str, Any] | list[Any] | None, str | None]] = []
    applied: list[AppliedPatch] = []

    for patch in patches:
        target = patch.get("target")
        op = patch.get("op")
        value = patch.get("value")
        if not isinstance(target, str) or not target:
            raise DslPatchError("patch target must be a non-empty string")

        if op in {"group", "ungroup"}:
            return None

        if op == "delete":
            actions.append((op, target, None, None))
            applied.append(AppliedPatch(target=target, op=op, fields=[]))
            continue

        if op == "layer":
            if not isinstance(value, dict):
                raise DslPatchError("patch value must be an object")
            region_id = value.get("region_id")
            slot_ids = value.get("slot_ids")
            if not isinstance(region_id, str) or not isinstance(slot_ids, list):
                raise DslPatchError(
                    "layer patch requires value.region_id and value.slot_ids"
                )
            actions.append((op, region_id, slot_ids, None))
            applied.append(
                AppliedPatch(target=target, op=op, fields=["region_id", "slot_ids"])
            )
            continue

        if op == "add":
            if not isinstance(value, dict):
                raise DslPatchError("patch value must be an object")
            fast_add = _fast_add_override_fields(value)
            if fast_add is None:
                return None
            fields, region_id = fast_add
            actions.append((op, target, fields, region_id))
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(fields.keys()))
            )
            continue

        if op != "update":
            return None
        if not isinstance(value, dict):
            raise DslPatchError("patch value must be an object")

        if target in CANVAS_TARGETS:
            if not set(value).issubset(CANVAS_FIELDS):
                return None
            actions.append(("canvas", target, value, None))
            applied.append(
                AppliedPatch(target="__canvas__", op=op, fields=list(value.keys()))
            )
            continue

        resolved_value = _resolve_slot_move_delta(paths, target, value)
        if resolved_value is None:
            return None
        if "points" in resolved_value:
            return None
        if not set(resolved_value).issubset(EDITOR_OVERRIDE_FIELDS):
            return None
        actions.append((op, target, resolved_value, None))
        applied.append(AppliedPatch(target=target, op=op, fields=list(value.keys())))

    for op, target, value, region_id in actions:
        if op == "delete":
            _save_editor_slot_delete(paths, target)
        elif op == "layer":
            _save_editor_region_slot_order(
                paths, target, value if isinstance(value, list) else []
            )
        elif op == "canvas":
            _save_editor_canvas_override(
                paths, value if isinstance(value, dict) else {}
            )
        elif op == "add":
            _clear_editor_slot_state(paths, target)
            _save_editor_slot_override(
                paths, target, value if isinstance(value, dict) else {}
            )
            _save_editor_slot_region(
                paths, target, region_id or _default_editor_region_id(paths)
            )
        else:
            _save_editor_slot_override(
                paths, target, value if isinstance(value, dict) else {}
            )

    return applied


def _clear_editor_slot_delete(paths: Any, target: str) -> None:
    path = _editor_overrides_path(paths)
    if not path.exists():
        return
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(loaded, dict):
        return
    deleted = loaded.get("deleted_slots")
    if not isinstance(deleted, list):
        return

    def conflicts(deleted_id: Any) -> bool:
        if not isinstance(deleted_id, str):
            return False
        return (
            target == deleted_id
            or target.startswith(f"{deleted_id}.")
        )

    cleaned = [slot_id for slot_id in deleted if not conflicts(slot_id)]
    if cleaned == deleted:
        return
    if cleaned:
        loaded["deleted_slots"] = cleaned
    else:
        loaded.pop("deleted_slots", None)
    loaded["version"] = 1
    path.write_text(
        json.dumps(loaded, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _clear_editor_slot_state(paths: Any, target: str) -> None:
    path = _editor_overrides_path(paths)
    if not path.exists():
        return
    loaded = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(loaded, dict):
        return

    changed = False
    slots = loaded.get("slots")
    if isinstance(slots, dict) and target in slots:
        slots.pop(target, None)
        changed = True
        if not slots:
            loaded.pop("slots", None)

    slot_regions = loaded.get("slot_regions")
    if isinstance(slot_regions, dict) and target in slot_regions:
        slot_regions.pop(target, None)
        changed = True
        if not slot_regions:
            loaded.pop("slot_regions", None)

    deleted = loaded.get("deleted_slots")
    if isinstance(deleted, list):

        def conflicts(deleted_id: Any) -> bool:
            if not isinstance(deleted_id, str):
                return False
            return (
                target == deleted_id
                or target.startswith(f"{deleted_id}.")
            )

        cleaned = [slot_id for slot_id in deleted if not conflicts(slot_id)]
        if cleaned != deleted:
            changed = True
            if cleaned:
                loaded["deleted_slots"] = cleaned
            else:
                loaded.pop("deleted_slots", None)

    if not changed:
        return
    loaded["version"] = 1
    path.write_text(
        json.dumps(loaded, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _save_editor_region_slot_order(
    paths: Any, region_id: str, slot_ids: list[Any]
) -> None:
    clean_slot_ids = [
        slot_id for slot_id in slot_ids if isinstance(slot_id, str) and slot_id
    ]
    if not region_id or not clean_slot_ids:
        raise DslPatchError(
            "layer patch requires value.region_id and non-empty value.slot_ids"
        )
    path = _editor_overrides_path(paths)
    data: dict[str, Any] = {}
    if path.exists():
        loaded = json.loads(path.read_text(encoding="utf-8-sig"))
        if isinstance(loaded, dict):
            data = loaded
    orders = data.setdefault("region_slot_orders", {})
    if not isinstance(orders, dict):
        orders = {}
        data["region_slot_orders"] = orders
    orders[region_id] = clean_slot_ids
    data["version"] = 1
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


def _circle_helper_prefix(target: str, helper_name: str) -> str | None:
    suffixes = {
        "folded_half_circle_slots": (".paper", ".edge"),
        "opened_circle_with_fold_slots": (".paper", ".fold_line"),
    }[helper_name]
    for suffix in suffixes:
        if target.endswith(suffix):
            return target[: -len(suffix)]
    return target


def _function_contains_single_paper_helper(
    function_node: cst.FunctionDef, target: str
) -> bool:
    class Finder(cst.CSTVisitor):
        def __init__(self) -> None:
            self.found = False

        def visit_Call(self, node: cst.Call) -> None:
            call_name = _call_name(node)
            if call_name not in PAPER_FOLD_SINGLE_HELPERS:
                return
            prefix = _first_string_arg(node, "prefix")
            if (
                prefix is not None
                and _circle_helper_prefix(target, call_name) == prefix
            ):
                self.found = True

    finder = Finder()
    function_node.visit(finder)
    return finder.found


def _generated_slot_override_statement(
    target: str, fields: dict[str, Any]
) -> cst.BaseStatement:
    replacements = ", ".join(f"{name}={repr(value)}" for name, value in fields.items())
    code = f"slots = tuple(replace(slot, {replacements}) if slot.id == {target!r} else slot for slot in slots)"
    return cst.parse_statement(code)


class GeneratedHelperSlotOverrideUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def _is_target_slot_test(self, test: cst.BaseExpression) -> bool:
        if not isinstance(test, cst.Comparison) or len(test.comparisons) != 1:
            return False
        comparison = test.comparisons[0]
        if not isinstance(comparison.operator, cst.Equal):
            return False
        left = _qualified_name(test.left)
        right = _qualified_name(comparison.comparator)
        right_value = _string_literal_value(comparison.comparator)
        left_value = _string_literal_value(test.left)
        return (left == "slot.id" and right_value == self.target) or (
            left_value == self.target and right == "slot.id"
        )

    def leave_IfExp(
        self, original_node: cst.IfExp, updated_node: cst.IfExp
    ) -> cst.BaseExpression:
        if not self._is_target_slot_test(original_node.test):
            return updated_node
        if (
            not isinstance(updated_node.body, cst.Call)
            or _call_name(updated_node.body) != "replace"
        ):
            return updated_node
        args = list(updated_node.body.args)
        for name, value in self.fields.items():
            _replace_or_append_arg(args, name, value)
        self.updated = True
        return updated_node.with_changes(
            body=updated_node.body.with_changes(args=tuple(args))
        )

    def leave_FunctionDef(
        self, original_node: cst.FunctionDef, updated_node: cst.FunctionDef
    ) -> cst.FunctionDef:
        if self.updated or not _function_contains_single_paper_helper(
            original_node, self.target
        ):
            return updated_node
        if "d" not in self.fields:
            return updated_node

        invalid = sorted(
            set(self.fields) - {"d", "transform", "stroke", "stroke_width", "fill"}
        )
        if invalid:
            return updated_node

        body = list(updated_node.body.body)
        insert_at = next(
            (
                idx
                for idx, stmt in enumerate(body)
                if isinstance(stmt, cst.SimpleStatementLine)
                and any(isinstance(item, cst.Return) for item in stmt.body)
            ),
            None,
        )
        if insert_at is None:
            return updated_node
        body.insert(
            insert_at, _generated_slot_override_statement(self.target, self.fields)
        )
        self.updated = True
        return updated_node.with_changes(
            body=updated_node.body.with_changes(body=tuple(body))
        )


class SinglePaperFoldHelperUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        call_name = _call_name(original_node)
        if call_name not in PAPER_FOLD_SINGLE_HELPERS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix is None or _circle_helper_prefix(self.target, call_name) != prefix:
            return updated_node

        invalid = sorted(
            set(self.fields)
            - {"cx", "cy", "r", "d", "x1", "y1", "x2", "y2", "transform"}
        )
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for paper fold helper: {', '.join(invalid)}"
            )

        updates: dict[str, float] = {}
        if {"cx", "cy", "r"} & set(self.fields):
            for name in ("cx", "cy", "r"):
                if name in self.fields:
                    updates[name] = float(self.fields[name])

        if "d" in self.fields and isinstance(self.fields["d"], str):
            bounds = _path_number_bounds(self.fields["d"])
            if bounds is not None:
                min_x, min_y, max_x, max_y = bounds
                updates["cx"] = (min_x + max_x) / 2.0
                updates["r"] = max(2.0, (max_x - min_x) / 2.0)
                if call_name == "folded_half_circle_slots":
                    updates["cy"] = min_y
                else:
                    updates["cy"] = (min_y + max_y) / 2.0

        if {"x1", "y1", "x2", "y2"}.issubset(self.fields):
            x1 = float(self.fields["x1"])
            y1 = float(self.fields["y1"])
            x2 = float(self.fields["x2"])
            y2 = float(self.fields["y2"])
            updates["cx"] = (x1 + x2) / 2.0
            updates["cy"] = (y1 + y2) / 2.0
            updates["r"] = max(2.0, math.hypot(x2 - x1, y2 - y1) / 2.0)
            if call_name == "opened_circle_with_fold_slots":
                updates["angle"] = math.degrees(math.atan2(y2 - y1, x2 - x1))

        if not updates:
            return updated_node

        args = list(updated_node.args)
        for name, value in updates.items():
            _replace_or_append_arg(args, name, value)
        self.updated = True
        return updated_node.with_changes(args=tuple(args))


def _person_anchor_from_patch(
    part: str, fields: dict[str, Any]
) -> tuple[float | None, float | None]:
    cx: float | None = None
    head_cy: float | None = None

    if part == "body":
        if "x" in fields:
            cx = float(fields["x"]) + 15.0
        if "y" in fields:
            head_cy = float(fields["y"]) - 20.0
    elif part == "head":
        if "cx" in fields:
            cx = float(fields["cx"])
        if "cy" in fields:
            head_cy = float(fields["cy"])
    elif part == "eye1":
        if "cx" in fields:
            cx = float(fields["cx"]) + 8.0
        if "cy" in fields:
            head_cy = float(fields["cy"]) + 3.0
    elif part == "eye2":
        if "cx" in fields:
            cx = float(fields["cx"]) - 8.0
        if "cy" in fields:
            head_cy = float(fields["cy"]) + 3.0
    elif part == "mouth":
        if "x1" in fields and "x2" in fields:
            cx = (float(fields["x1"]) + float(fields["x2"])) / 2.0
        if "y1" in fields:
            head_cy = float(fields["y1"]) - 10.0

    return cx, head_cy


class PersonSlotsUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) != "person_slots":
            return updated_node

        if "." not in self.target:
            return updated_node
        target_prefix, part = self.target.rsplit(".", 1)
        if part not in PERSON_SLOT_PARTS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix != target_prefix:
            return updated_node

        cx, head_cy = _person_anchor_from_patch(part, self.fields)
        if cx is None and head_cy is None:
            return updated_node

        args = list(updated_node.args)
        if cx is not None:
            _replace_or_append_arg(args, "cx", cx)
        if head_cy is not None:
            _replace_or_append_arg(args, "head_cy", head_cy)

        self.updated = True
        return updated_node.with_changes(args=tuple(args))


def _character_group_key(target: str) -> str | None:
    prefix = "slot.character."
    if not target.startswith(prefix):
        return None
    key = target[len(prefix) :]
    return key or None


def _speaker_name_y_default(call_name: str) -> float:
    return 242.0 if call_name == "comparison_speaker" else 383.0


class CharacterGroupMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.key = _character_group_key(target)
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if not self.key:
            return updated_node

        invalid = sorted(set(self.fields) - CHARACTER_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for character group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        call_name = _call_name(original_node)
        args = list(updated_node.args)

        if call_name in {"SpeakerSpec", "comparison_speaker"}:
            key_arg = _keyword_arg(original_node, "key")
            if key_arg is None or _string_literal_value(key_arg.value) != self.key:
                return updated_node
            changed = False
            changed = _shift_or_append_numeric_arg(args, "cx", dx) or changed
            changed = _shift_or_append_numeric_arg(args, "bubble_cy", dy) or changed
            changed = _shift_or_append_numeric_arg(args, "head_cy", dy) or changed
            changed = _shift_or_append_numeric_arg(args, "tail_y", dy) or changed
            changed = (
                _shift_or_append_numeric_arg(
                    args, "name_y", dy, _speaker_name_y_default(call_name)
                )
                or changed
            )
            if changed:
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        if call_name == "character_body_slots":
            prefix = _first_string_arg(original_node, "prefix")
            if prefix != f"slot.person_{self.key}":
                return updated_node
            changed = False
            changed = _shift_or_append_numeric_arg(args, "cx", dx) or changed
            changed = _shift_or_append_numeric_arg(args, "head_cy", dy) or changed
            if changed:
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        if call_name == "character_hand_slots":
            prefix = _first_string_arg(original_node, "prefix")
            if prefix != f"slot.person_{self.key}":
                return updated_node
            changed = False
            changed = _shift_or_append_numeric_arg(args, "card_x", dx) or changed
            changed = _shift_or_append_numeric_arg(args, "card_y", dy) or changed
            if changed:
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        if call_name in SUPPORTED_SLOTS:
            id_arg = _keyword_arg(original_node, "id")
            if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
                return updated_node
            try:
                slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
            except Exception:
                return updated_node
            if not isinstance(slot_id, str):
                return updated_node
            if not (
                slot_id == f"slot.name_{self.key}"
                or slot_id.startswith(f"slot.name_{self.key}_")
                or slot_id == f"slot.card_{self.key}"
                or slot_id.startswith(f"slot.card_{self.key}_")
            ):
                return updated_node
            if _shift_slot_call_args(args, call_name, dx, dy):
                self.updated = True
                return updated_node.with_changes(args=tuple(args))

        return updated_node


class FigureGroupMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        call_name = _call_name(original_node)
        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)

        if call_name in BASE_TEN_HELPERS:
            prefix = _first_string_arg(original_node, "slot_id")
            if prefix != self.target:
                return updated_node
            invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
            if invalid:
                raise DslPatchError(
                    f"unsupported field(s) for figure group: {', '.join(invalid)}"
                )
            changed = False
            if len(args) >= 3 and args[1].keyword is None and args[2].keyword is None:
                args[1] = cst.Arg(value=_shift_numeric_expr(args[1].value, dx))
                args[2] = cst.Arg(value=_shift_numeric_expr(args[2].value, dy))
                changed = True
            else:
                changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
                changed = _shift_or_append_numeric_arg(args, "y", dy) or changed

            if changed:
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        if call_name in PLACE_HELPERS:
            prefix = _first_string_arg(original_node, "prefix")
            if prefix != self.target:
                return updated_node
            invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
            if invalid:
                raise DslPatchError(
                    f"unsupported field(s) for figure group: {', '.join(invalid)}"
                )
            changed = False
            changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
            changed = _shift_or_append_numeric_arg(args, "y", dy) or changed
            if changed:
                self.updated = True
                return updated_node.with_changes(args=tuple(args))
            return updated_node

        if call_name in SUPPORTED_SLOTS:
            id_arg = _keyword_arg(original_node, "id")
            if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
                return updated_node
            try:
                slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
            except Exception:
                return updated_node
            if isinstance(slot_id, str) and slot_id.startswith(f"{self.target}."):
                invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
                if invalid:
                    raise DslPatchError(
                        f"unsupported field(s) for figure group: {', '.join(invalid)}"
                    )
                if _shift_slot_call_args(args, call_name, dx, dy):
                    self.updated = True
                    return updated_node.with_changes(args=tuple(args))
        return updated_node


class TableGroupMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        call_name = _call_name(original_node)
        if call_name not in SUPPORTED_SLOTS:
            return updated_node

        id_arg = _keyword_arg(original_node, "id")
        if id_arg is None or not isinstance(id_arg.value, cst.SimpleString):
            return updated_node
        try:
            slot_id = cst.parse_expression(id_arg.value.value).evaluated_value
        except Exception:
            return updated_node
        if not isinstance(slot_id, str) or not slot_id.startswith(f"{self.target}."):
            return updated_node

        invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for table group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)
        if _shift_slot_call_args(args, call_name, dx, dy):
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


class PaperFoldSequenceMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        call_name = _call_name(original_node)
        if call_name not in PAPER_FOLD_SEQUENCE_HELPERS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix != self.target:
            return updated_node

        invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for paper fold group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)
        changed = False
        changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "y", dy) or changed

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


class MeasurementToolMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) not in MEASUREMENT_TOOL_HELPERS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix != self.target:
            return updated_node

        invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for measurement tool group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)
        changed = False
        changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "y", dy) or changed

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


class GridSlotsMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) not in GRID_HELPERS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix != self.target:
            return updated_node

        invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for grid group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)
        changed = False
        changed = _shift_or_append_numeric_arg(args, "x", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "y", dy) or changed

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


class CandidatePointMoveUpdater(cst.CSTTransformer):
    def __init__(self, target: str, fields: dict[str, Any]):
        self.target = target
        self.fields = fields
        self.updated = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) not in CANDIDATE_POINT_HELPERS:
            return updated_node

        prefix = _first_string_arg(original_node, "prefix")
        if prefix != self.target:
            return updated_node

        invalid = sorted(set(self.fields) - FIGURE_MOVE_FIELDS)
        if invalid:
            raise DslPatchError(
                f"unsupported field(s) for candidate point group: {', '.join(invalid)}"
            )

        dx = float(self.fields.get("move_dx", 0.0))
        dy = float(self.fields.get("move_dy", 0.0))
        args = list(updated_node.args)
        changed = False
        changed = _shift_or_append_numeric_arg(args, "origin_x", dx) or changed
        changed = _shift_or_append_numeric_arg(args, "origin_y", dy) or changed

        if changed:
            self.updated = True
            return updated_node.with_changes(args=tuple(args))
        return updated_node


def _string_literal_value(expr: cst.BaseExpression) -> str | None:
    if not isinstance(expr, cst.SimpleString):
        return None
    try:
        value = cst.parse_expression(expr.value).evaluated_value
    except Exception:
        return None
    return value if isinstance(value, str) else None


def _slot_call_from_value(slot_id: str, value: dict[str, Any]) -> cst.Call:
    kind = value.get("kind")
    if not isinstance(kind, str):
        raise DslPatchError("add patch value.kind must be a string")
    ctor = SLOT_KIND_TO_CTOR.get(kind)
    if ctor is None:
        raise DslPatchError(f"unsupported slot kind for add: {kind}")

    content = value.get("content")
    if not isinstance(content, dict):
        raise DslPatchError("add patch value.content must be an object")

    allowed = SUPPORTED_SLOTS[ctor]
    content = _compatible_slot_fields(ctor, {key: val for key, val in content.items() if val is not None})
    invalid = sorted(set(content) - allowed)
    if invalid:
        raise DslPatchError(f"unsupported field(s) for {ctor}: {', '.join(invalid)}")

    args = [
        cst.Arg(keyword=cst.Name("id"), value=_arg_value_to_cst(slot_id)),
        cst.Arg(
            keyword=cst.Name("prompt"), value=_arg_value_to_cst(value.get("prompt", ""))
        ),
    ]
    for field_name, field_value in content.items():
        if field_value is not None:
            args.append(
                cst.Arg(
                    keyword=cst.Name(field_name), value=_arg_value_to_cst(field_value)
                )
            )
    return cst.Call(func=cst.Name(ctor), args=tuple(args))


def _tuple_with_appended_value(
    expr: cst.BaseExpression, value: cst.BaseExpression
) -> cst.Tuple:
    if isinstance(expr, cst.Tuple):
        elements = list(expr.elements)
    else:
        elements = [cst.Element(expr)]
    elements.append(cst.Element(value))
    return cst.Tuple(elements=tuple(elements))


def _region_matches(region_call: cst.Call, region_id: str | None) -> bool:
    if region_id:
        id_arg = _keyword_arg(region_call, "id")
        return id_arg is not None and _string_literal_value(id_arg.value) == region_id

    role_arg = _keyword_arg(region_call, "role")
    role = _string_literal_value(role_arg.value) if role_arg else None
    return role == "diagram"


def _region_with_appended_slot_id(region_call: cst.Call, slot_id: str) -> cst.Call:
    region_args = list(region_call.args)
    slot_ids_idx = _keyword_index(region_args, "slot_ids")
    if slot_ids_idx is None:
        region_args.append(
            cst.Arg(
                keyword=cst.Name("slot_ids"),
                value=cst.Tuple(elements=(cst.Element(_arg_value_to_cst(slot_id)),)),
            )
        )
    else:
        slot_ids_arg = region_args[slot_ids_idx]
        region_args[slot_ids_idx] = slot_ids_arg.with_changes(
            value=_tuple_with_appended_value(
                slot_ids_arg.value, _arg_value_to_cst(slot_id)
            )
        )
    return region_call.with_changes(args=tuple(region_args))


def _group_call_from_value(group_id: str, value: dict[str, Any]) -> cst.Call:
    member_ids = value.get("member_ids")
    if not isinstance(member_ids, list) or len(member_ids) < 2:
        raise DslPatchError("group patch requires at least two member_ids")
    clean_member_ids: list[str] = []
    for member_id in member_ids:
        if not isinstance(member_id, str) or not member_id:
            raise DslPatchError("group member_ids must be non-empty strings")
        if member_id not in clean_member_ids:
            clean_member_ids.append(member_id)
    role = value.get("role", "custom")
    if role not in {"question_block", "diagram_block", "answer_block", "custom"}:
        raise DslPatchError("unsupported group role")
    return cst.Call(
        func=cst.Name("Group"),
        args=(
            cst.Arg(keyword=cst.Name("id"), value=_arg_value_to_cst(group_id)),
            cst.Arg(
                keyword=cst.Name("member_ids"),
                value=_arg_value_to_cst(tuple(clean_member_ids)),
            ),
            cst.Arg(keyword=cst.Name("role"), value=_arg_value_to_cst(role)),
        ),
    )


class GroupAddTransformer(cst.CSTTransformer):
    def __init__(self, target: str, value: dict[str, Any]):
        self.target = target
        self.value = value
        self.added_group = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) != "ProblemTemplate":
            return updated_node

        args = list(updated_node.args)
        groups_idx = _keyword_index(args, "groups")
        group_call = _group_call_from_value(self.target, self.value)

        if groups_idx is None:
            args.append(
                cst.Arg(
                    keyword=cst.Name("groups"),
                    value=cst.Tuple(elements=(cst.Element(group_call),)),
                )
            )
            self.added_group = True
            return updated_node.with_changes(args=tuple(args))

        groups_arg = args[groups_idx]
        if isinstance(groups_arg.value, cst.Tuple):
            for element in groups_arg.value.elements:
                value = element.value
                if (
                    isinstance(value, cst.Call)
                    and _call_name(value) == "Group"
                    and (id_arg := _keyword_arg(value, "id")) is not None
                    and _string_literal_value(id_arg.value) == self.target
                ):
                    raise DslPatchError(f"target group already exists: {self.target}")
        args[groups_idx] = groups_arg.with_changes(
            value=_tuple_with_appended_value(groups_arg.value, group_call)
        )
        self.added_group = True
        return updated_node.with_changes(args=tuple(args))


class GroupDeleteTransformer(cst.CSTTransformer):
    def __init__(self, target: str):
        self.target = target
        self.deleted_group = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        if _call_name(original_node) != "ProblemTemplate":
            return updated_node

        args = list(updated_node.args)
        groups_idx = _keyword_index(args, "groups")
        if groups_idx is None or not isinstance(args[groups_idx].value, cst.Tuple):
            return updated_node

        next_elements: list[cst.Element] = []
        for element in args[groups_idx].value.elements:
            value = element.value
            if (
                isinstance(value, cst.Call)
                and _call_name(value) == "Group"
                and (id_arg := _keyword_arg(value, "id")) is not None
                and _string_literal_value(id_arg.value) == self.target
            ):
                self.deleted_group = True
                continue
            next_elements.append(element)

        if not self.deleted_group:
            return updated_node
        args[groups_idx] = args[groups_idx].with_changes(
            value=args[groups_idx].value.with_changes(elements=tuple(next_elements))
        )
        return updated_node.with_changes(args=tuple(args))


class SlotAddTransformer(cst.CSTTransformer):
    def __init__(self, target: str, value: dict[str, Any]):
        self.target = target
        self.value = value
        self.added_slot = False
        self.added_region_ref = False

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        slot_type = _call_name(original_node)
        if slot_type != "ProblemTemplate":
            return updated_node

        args = list(updated_node.args)
        slots_idx = _keyword_index(args, "slots")
        if slots_idx is None:
            raise DslPatchError("ProblemTemplate missing slots argument")

        slot_call = _slot_call_from_value(self.target, self.value)
        slots_arg = args[slots_idx]
        args[slots_idx] = slots_arg.with_changes(
            value=_tuple_with_appended_value(slots_arg.value, slot_call)
        )
        self.added_slot = True

        region_id = self.value.get("region_id")
        if region_id is not None and not isinstance(region_id, str):
            raise DslPatchError("add patch value.region_id must be a string")

        regions_idx = _keyword_index(args, "regions")
        if regions_idx is not None and isinstance(args[regions_idx].value, cst.Tuple):
            regions_arg = args[regions_idx]
            new_region_elements: list[cst.Element] = []
            first_region_index: int | None = None
            for el in regions_arg.value.elements:
                region_value = el.value
                if (
                    not isinstance(region_value, cst.Call)
                    or _call_name(region_value) != "Region"
                ):
                    new_region_elements.append(el)
                    continue
                if first_region_index is None:
                    first_region_index = len(new_region_elements)
                if not self.added_region_ref and _region_matches(
                    region_value, region_id
                ):
                    region_value = _region_with_appended_slot_id(
                        region_value, self.target
                    )
                    self.added_region_ref = True
                new_region_elements.append(el.with_changes(value=region_value))
            if (
                not self.added_region_ref
                and region_id is None
                and first_region_index is not None
            ):
                first_region_el = new_region_elements[first_region_index]
                first_region_value = first_region_el.value
                if isinstance(first_region_value, cst.Call):
                    new_region_elements[first_region_index] = (
                        first_region_el.with_changes(
                            value=_region_with_appended_slot_id(
                                first_region_value, self.target
                            )
                        )
                    )
                    self.added_region_ref = True
            args[regions_idx] = regions_arg.with_changes(
                value=regions_arg.value.with_changes(
                    elements=tuple(new_region_elements)
                )
            )

        if regions_idx is not None and not self.added_region_ref:
            raise DslPatchError(f"target region not found: {region_id or 'diagram'}")

        return updated_node.with_changes(args=tuple(args))


class SlotDeleteTransformer(cst.CSTTransformer):
    def __init__(self, target: str):
        self.target = target
        self.deleted_slot = False
        self.cleaned_refs = False

    def leave_Element(
        self, original_node: cst.Element, updated_node: cst.Element
    ) -> cst.Element | cst.RemovalSentinel:
        val = original_node.value
        if isinstance(val, cst.Call):
            slot_type = _call_name(val)
            if slot_type in SUPPORTED_SLOTS:
                id_arg = _keyword_arg(val, "id")
                if id_arg is not None and isinstance(id_arg.value, cst.SimpleString):
                    try:
                        slot_id = cst.parse_expression(
                            id_arg.value.value
                        ).evaluated_value
                    except Exception:
                        slot_id = None
                    if slot_id == self.target:
                        self.deleted_slot = True
                        return cst.RemoveFromParent()
        return updated_node

    def leave_Call(
        self, original_node: cst.Call, updated_node: cst.Call
    ) -> cst.BaseExpression:
        # Region(..., slot_ids=(...)) 참조 정리
        slot_type = _call_name(original_node)
        if slot_type == "Region":
            changed = False
            args = list(updated_node.args)
            for idx, arg in enumerate(args):
                if not arg.keyword or arg.keyword.value != "slot_ids":
                    continue
                val = arg.value
                if isinstance(val, cst.Tuple):
                    new_elems: list[cst.Element] = []
                    for el in val.elements:
                        if el is None:
                            continue
                        v = el.value
                        if isinstance(v, cst.SimpleString):
                            try:
                                sid = cst.parse_expression(v.value).evaluated_value
                            except Exception:
                                sid = None
                            if sid == self.target:
                                changed = True
                                self.cleaned_refs = True
                                continue
                        new_elems.append(el)
                    args[idx] = arg.with_changes(
                        value=val.with_changes(elements=tuple(new_elems))
                    )
                elif isinstance(val, cst.List):
                    new_elems = []
                    for el in val.elements:
                        if el is None:
                            continue
                        v = el.value
                        if isinstance(v, cst.SimpleString):
                            try:
                                sid = cst.parse_expression(v.value).evaluated_value
                            except Exception:
                                sid = None
                            if sid == self.target:
                                changed = True
                                self.cleaned_refs = True
                                continue
                        new_elems.append(el)
                    args[idx] = arg.with_changes(
                        value=val.with_changes(elements=tuple(new_elems))
                    )
            if changed:
                return updated_node.with_changes(args=tuple(args))
        return updated_node


def _patch_template_tuples(module: cst.Module, transformer: cst.CSTTransformer) -> cst.Module:
    """Edit the named tuples produced by export_layout_to_dsl_source in place."""
    for function in module.body:
        if not isinstance(function, cst.FunctionDef) or not isinstance(function.body, cst.IndentedBlock):
            continue
        statements = function.body.body
        last = statements[-1]
        if not isinstance(last, cst.SimpleStatementLine) or not isinstance(last.body[0], cst.Return):
            continue
        call = last.body[0].value
        if not isinstance(call, cst.Call) or _call_name(call) != "ProblemTemplate":
            continue
        assignments = {}
        for line_index, line in enumerate(statements[:-1]):
            if not isinstance(line, cst.SimpleStatementLine) or len(line.body) != 1:
                continue
            stmt = line.body[0]
            if isinstance(stmt, cst.Assign) and len(stmt.targets) == 1:
                name = stmt.targets[0].target
                if isinstance(name, cst.Name) and name.value in {"regions", "slots", "groups"}:
                    assignments[name.value] = (line_index, stmt)

        args = list(call.args)
        bound = {}
        for index, arg in enumerate(args):
            if not arg.keyword or not isinstance(arg.value, cst.Name) or arg.keyword.value != arg.value.value:
                continue
            assignment = assignments.get(arg.keyword.value)
            if assignment and isinstance(assignment[1].value, cst.Tuple):
                bound[index] = assignment
                args[index] = arg.with_changes(value=assignment[1].value)
        if not bound:
            continue
        edited = call.with_changes(args=args).visit(transformer)
        args = list(edited.args)
        body = list(statements)
        for index, (line_index, assignment) in bound.items():
            updated = assignment.with_changes(value=args[index].value)
            body[line_index] = body[line_index].with_changes(body=[updated])
            args[index] = call.args[index]
        body[-1] = last.deep_replace(call, edited.with_changes(args=args))
        return module.deep_replace(function.body, function.body.with_changes(body=body))
    return module.visit(transformer)


def apply_layout_patches(
    problem_id: str,
    patches: list[dict[str, Any]],
    *,
    format_source: bool = True,
    fast_overrides: bool = False,
) -> tuple[str, list[AppliedPatch]]:
    paths = resolve_problem_paths(problem_id)
    source = paths.read_dsl()
    if not source.strip():
        raise DslPatchError(
            "DSL file is empty; restore or save a valid DSL before editing layout"
        )

    from modu_math.dsl.problem_store import locale_path, location
    loc = location(paths.dsl_path)
    is_locale_variant = bool(
        loc and loc[1] != "ko" and locale_path(paths.dsl_path, loc[1]).is_file()
    )
    if fast_overrides or is_locale_variant or _is_suffixed_split_artifact(paths.artifact_base):
        fast_applied = _try_apply_fast_editor_overrides(paths, patches)
        if fast_applied is not None:
            return source, fast_applied

    try:
        module = cst.parse_module(source)
    except cst.ParserSyntaxError as exc:
        raise DslPatchError(
            f"DSL syntax error; fix the DSL file before applying layout patches: {exc}"
        ) from exc

    applied: list[AppliedPatch] = []
    transformed = module

    for patch in patches:
        target = patch.get("target")
        op = patch.get("op")
        value = patch.get("value")
        if not isinstance(target, str) or not target:
            raise DslPatchError("patch target must be a non-empty string")

        if op == "delete":
            target = _resolve_target_slot_id(
                transformed, _renderer_element_slot_target(target)
            )
            deleter = SlotDeleteTransformer(target=target)
            transformed = transformed.visit(deleter)
            if not deleter.deleted_slot:
                _save_editor_slot_delete(paths, target)
                applied.append(AppliedPatch(target=target, op=op, fields=[]))
                continue
            applied.append(AppliedPatch(target=target, op=op, fields=[]))
            continue

        if op == "add":
            if not isinstance(value, dict):
                raise DslPatchError("patch value must be an object")
            kind = value.get("kind")
            if kind == "interactive_widget":
                content = value.get("content")
                if not isinstance(content, dict):
                    raise DslPatchError("add patch value.content must be an object")
                override_fields = dict(content)
                override_fields["kind"] = "interactive_widget"
                region_id = value.get("region_id")
                _clear_editor_slot_state(paths, target)
                _save_editor_slot_override(paths, target, override_fields)
                _save_editor_slot_region(
                    paths,
                    target,
                    region_id
                    if isinstance(region_id, str) and region_id
                    else _default_editor_region_id(paths),
                )
                applied.append(
                    AppliedPatch(
                        target=target, op=op, fields=list(override_fields.keys())
                    )
                )
                continue
            ctor = SLOT_KIND_TO_CTOR.get(kind) if isinstance(kind, str) else None
            if ctor is None:
                raise DslPatchError(f"unsupported slot kind for add: {kind}")
            collector = SlotIdCollector()
            transformed.visit(collector)
            if target in collector.slot_ids:
                raise DslPatchError(f"target slot already exists: {target}")
            adder = SlotAddTransformer(target=target, value=value)
            transformed = _patch_template_tuples(transformed, adder)
            if not adder.added_slot:
                raise DslPatchError("ProblemTemplate not found")
            transformed = _ensure_dsl_import(transformed, ctor)
            _clear_editor_slot_state(paths, target)
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        if op == "ungroup":
            deleter = GroupDeleteTransformer(target=target)
            transformed = _patch_template_tuples(transformed, deleter)
            if not deleter.deleted_group:
                raise DslPatchError(f"target group not found: {target}")
            applied.append(AppliedPatch(target=target, op=op, fields=[]))
            continue

        if not isinstance(value, dict):
            raise DslPatchError("patch value must be an object")

        if op == "layer":
            region_id = value.get("region_id")
            slot_ids = value.get("slot_ids")
            if not isinstance(region_id, str) or not isinstance(slot_ids, list):
                raise DslPatchError(
                    "layer patch requires value.region_id and value.slot_ids"
                )
            _save_editor_region_slot_order(paths, region_id, slot_ids)
            applied.append(
                AppliedPatch(target=target, op=op, fields=["region_id", "slot_ids"])
            )
            continue

        if op == "group":
            if not isinstance(value, dict):
                raise DslPatchError("group patch value must be an object")
            adder = GroupAddTransformer(target=target, value=value)
            transformed = _patch_template_tuples(transformed, adder)
            if not adder.added_group:
                raise DslPatchError("ProblemTemplate not found")
            transformed = _ensure_dsl_import(transformed, "Group")
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        if op != "update":
            raise DslPatchError(
                "only 'add', 'update', 'delete', 'layer', 'group', and 'ungroup' ops are supported"
            )

        if target in CANVAS_TARGETS:
            updater = CanvasUpdater(fields=value)
            transformed = transformed.visit(updater)
            if not updater.updated:
                raise DslPatchError("Canvas not found")
            _clear_editor_canvas_override(paths)
            applied.append(
                AppliedPatch(target="__canvas__", op=op, fields=list(value.keys()))
            )
            continue

        if _character_group_key(target):
            updater = CharacterGroupMoveUpdater(target=target, fields=value)
            transformed = transformed.visit(updater)
            if not updater.updated:
                raise DslPatchError(f"target character group not found: {target}")
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        if target.startswith("slot.figure."):
            updater = FigureGroupMoveUpdater(target=target, fields=value)
            transformed = transformed.visit(updater)
            if updater.updated:
                _clear_editor_slot_override_fields(paths, target, value.keys())
                applied.append(
                    AppliedPatch(target=target, op=op, fields=list(value.keys()))
                )
                continue

        if re.match(r"^slot\.table(?:_\d+)?$", target):
            updater = TableGroupMoveUpdater(target=target, fields=value)
            transformed = transformed.visit(updater)
            if updater.updated:
                _clear_editor_slot_override_fields(paths, target, value.keys())
                applied.append(
                    AppliedPatch(target=target, op=op, fields=list(value.keys()))
                )
                continue

        paper_fold_updater = PaperFoldSequenceMoveUpdater(target=target, fields=value)
        transformed = transformed.visit(paper_fold_updater)
        if paper_fold_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        measurement_tool_updater = MeasurementToolMoveUpdater(
            target=target, fields=value
        )
        transformed = transformed.visit(measurement_tool_updater)
        if measurement_tool_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        generated_slot_override_updater = GeneratedHelperSlotOverrideUpdater(
            target=target, fields=value
        )
        transformed = transformed.visit(generated_slot_override_updater)
        if generated_slot_override_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        single_paper_fold_updater = SinglePaperFoldHelperUpdater(
            target=target, fields=value
        )
        transformed = transformed.visit(single_paper_fold_updater)
        if single_paper_fold_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        if _measurement_tool_base_from_slot_id(target):
            raise DslPatchError("measurement tool parts must be moved as a group")

        grid_updater = GridSlotsMoveUpdater(target=target, fields=value)
        transformed = transformed.visit(grid_updater)
        if grid_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        candidate_point_updater = CandidatePointMoveUpdater(target=target, fields=value)
        transformed = transformed.visit(candidate_point_updater)
        if candidate_point_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        target = _resolve_target_slot_id(transformed, target)

        updater = SlotUpdater(target=target, fields=value)
        transformed = transformed.visit(updater)
        if updater.updated:
            if getattr(updater, "converted_to_textbox", False):
                transformed = _ensure_dsl_import(transformed, "TextBoxSlot")
            if getattr(updater, "converted_to_text", False):
                transformed = _ensure_dsl_import(transformed, "TextSlot")
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        person_updater = PersonSlotsUpdater(target=target, fields=value)
        transformed = transformed.visit(person_updater)
        if person_updater.updated:
            _clear_editor_slot_override_fields(paths, target, value.keys())
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        frac_prefix = target
        if "." in target:
            maybe_prefix, maybe_part = target.rsplit(".", 1)
            if maybe_part in FRACTION_SLOT_PARTS:
                frac_prefix = maybe_prefix

        frac_updater = FractionSlotsUpdater(target_prefix=frac_prefix, fields=value)
        transformed = transformed.visit(frac_updater)
        if frac_updater.updated:
            _clear_editor_slot_override_fields(paths, frac_prefix, value.keys())
            applied.append(
                AppliedPatch(target=frac_prefix, op=op, fields=list(value.keys()))
            )
            continue

        frac_parts_updater = FractionPartsUpdater(
            target_prefix=frac_prefix, fields=value
        )
        transformed = transformed.visit(frac_parts_updater)
        if frac_parts_updater.updated:
            _clear_editor_slot_override_fields(paths, frac_prefix, value.keys())
            applied.append(
                AppliedPatch(target=frac_prefix, op=op, fields=list(value.keys()))
            )
            continue

        resolved_value = _resolve_slot_move_delta(paths, target, value)
        if resolved_value is not None and set(resolved_value).issubset(EDITOR_OVERRIDE_FIELDS):
            _save_editor_slot_override(paths, target, resolved_value)
            applied.append(
                AppliedPatch(target=target, op=op, fields=list(value.keys()))
            )
            continue

        raise DslPatchError(f"target slot not found: {target}")

    preserve_polygon_point_spacing = any(
        patch.get("op") == "update"
        and isinstance(patch.get("value"), dict)
        and "points" in patch["value"]
        for patch in patches
    )
    updated_code = (
        format_dsl_source(transformed.code)
        if format_source and not preserve_polygon_point_spacing
        else transformed.code
    )
    paths.write_dsl(updated_code)
    return updated_code, applied


def _is_suffixed_split_artifact(artifact_base: str) -> bool:
    return re.fullmatch(r".+_[1-9]\d*", artifact_base) is not None


def save_tutor_renderer_flow(
    problem_id: str,
    flow: Any,
    *,
    format_source: bool = True,
) -> tuple[str, list[dict[str, Any]]]:
    paths = resolve_problem_paths(problem_id)
    source = paths.read_dsl()
    if not source.strip():
        raise DslPatchError(
            "DSL file is empty; restore or save a valid DSL before editing tutor flow"
        )
    try:
        module = cst.parse_module(source)
    except cst.ParserSyntaxError as exc:
        raise DslPatchError(
            f"DSL syntax error; fix the DSL file before saving tutor flow: {exc}"
        ) from exc

    normalized = normalize_tutor_renderer_flow(flow)
    updater = TutorRendererFlowUpdater(normalized)
    transformed = module.visit(updater)
    updated_code = (
        format_dsl_source(transformed.code) if format_source else transformed.code
    )
    paths.write_dsl(updated_code)
    return updated_code, normalized
