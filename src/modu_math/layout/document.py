"""Opt-in logical projection of Layout v1. Never persist as another authoring source."""
from copy import deepcopy
from dataclasses import asdict, dataclass
from math import isclose, isfinite

from .editor_overrides import apply_editor_overrides
from .validate import LayoutValidationError, validate_layout_json


@dataclass(frozen=True)
class Block:
    kind: str
    region_id: str | None
    slot_ids: tuple[str, ...] = ()
    input_slots: tuple[str, ...] = ()


def _positive(value):
    if type(value) not in (int, float) or not isfinite(value) or value <= 0:
        raise ValueError("expected a finite positive dimension")
    return value


def _finite(value):
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError("expected a finite number")
    return value


def _unique(refs):
    if any(not isinstance(ref, str) or not ref.strip() for ref in refs) or len(set(refs)) != len(refs):
        raise ValueError("empty or duplicate reference")
    return set(refs)


def _stroke(slot):
    content = slot["content"]
    return not content.get("interaction") and (
        slot["kind"] == "line" or (slot["kind"] == "path" and content.get("fill") == "none")
    )


class MathDocument:
    def __init__(self, layout: dict, semantic: dict):
        try:
            validate_layout_json(layout)
        except LayoutValidationError as exc:
            raise ValueError(str(exc)) from exc
        if layout.get("schema") != "modu.layout.v1" or "regions" not in layout:
            raise ValueError("requires Layout v1 regions")
        self.problem_id = layout["problem_id"]
        if self.problem_id != semantic["problem_id"]:
            raise ValueError("different problem IDs")
        canvas = layout["canvas"]
        self.view_box = (0, 0, _positive(canvas["width"]), _positive(canvas["height"]))
        self._layout = deepcopy(layout)
        self._slots = {s["id"]: s for s in self._layout.pop("slots")}
        regions = self._layout["regions"]
        order = [key for r in regions for key in (r["id"], *r["slot_ids"])]
        reading = layout.get("reading_order") or []
        listed = set(reading)
        # Some existing diagrams add non-interactive strokes outside reading_order.
        self.unlisted_edges = [
            k for r in regions if r["flow"] == "absolute" for k in r["slot_ids"]
            if k not in listed and _stroke(self._slots[k])
        ]
        edges = set(self.unlisted_edges)
        if (_unique(order) != set(self._slots) | {r["id"] for r in regions}
                or [k for k in order if k not in edges] != reading or not regions):
            raise ValueError("ambiguous region ownership or reading order")

        answer = semantic["answer"]
        self.problem_type = semantic["problem_type"]
        self.unit = answer.get("unit", "")
        self.choice_refs = tuple((c["id"], c.get("slot_id")) for c in answer.get("choices", []))
        _unique([ref for ref, _ in self.choice_refs])
        bound = [slot for _, slot in self.choice_refs if slot is not None]
        if not _unique(bound).issubset(listed.intersection(self._slots)):
            raise ValueError("missing choice slot")
        self.blank_refs = tuple(b["slot_id"] for b in answer.get("blanks", []))
        inputs = set()
        for key, slot in self._slots.items():
            content = slot["content"]
            interaction = content.get("interaction") or {}
            if interaction.get("include_in_submission"):
                if content.get("decorative") or interaction.get("type") != "input":
                    raise ValueError("unsupported submission interaction")
                inputs.add(key)
        if _unique(self.blank_refs) != inputs or (inputs and self.choice_refs):
            raise ValueError("answer bindings differ from submitted slots")
        blocks = []
        for region in regions:
            ids = tuple(region["slot_ids"])
            if region["flow"] == "absolute":
                kind = "graphic"
            elif region["flow"] == "vertical" and all(
                self._slots[key]["kind"] in ("text", "text_box") for key in ids
            ):
                kind = "paragraph"
            else:
                raise ValueError("unsupported document flow")
            blocks.append(Block(kind, region["id"], ids, tuple(k for k in ids if k in inputs)))
        if self.choice_refs:
            blocks.append(Block("choices", None))
        elif not inputs:
            if self.problem_type != "short_answer":
                raise ValueError("unsupported response")
            blocks.append(Block("answer_field", None))
        self.blocks = tuple(blocks)

    def describe(self) -> dict:
        """Internal audit metadata only. Do not copy answer values or explanations."""
        return {
            "problem_id": self.problem_id, "problem_type": self.problem_type,
            "document_blocks": [asdict(block) for block in self.blocks],
            "graphic_objects": [
                (key, self._slots[key]["kind"]) for block in self.blocks
                if block.kind == "graphic" for key in block.slot_ids
            ],
            "view_box": self.view_box, "choice_refs": self.choice_refs,
            "unlisted_edges": list(self.unlisted_edges),
            "input_slots": self.blank_refs, "unit": self.unit,
        }

    def to_layout(self) -> dict:
        # Dict insertion order retains paint order independently of reading order.
        return deepcopy({**self._layout, "slots": list(self._slots.values())})

    def flow(self, viewport_width: int | float) -> list[dict]:
        """Project document flow and viewport-scaled graphic blocks without mutating Layout."""
        vw = _positive(viewport_width)
        _, _, width, height = self.view_box
        scale = min(1, vw / width)
        size = (width * scale, height * scale)
        projected = []
        for block in self.blocks:
            if block.kind == "paragraph":
                projected.append({
                    "kind": "paragraph",
                    "region_id": block.region_id,
                    "paragraphs": [
                        (key, self._slots[key]["content"].get("text", ""))
                        for key in block.slot_ids
                    ],
                })
            elif block.kind == "graphic":
                slot_set = set(block.slot_ids)
                projected.append({
                    "kind": "graphic",
                    "region_id": block.region_id,
                    "view_box": self.view_box,
                    "scale": scale,
                    "size": size,
                    "paint_order": [key for key in self._slots if key in slot_set],
                    "reading_order": list(block.slot_ids),
                    "input_slots": block.input_slots,
                })
            elif block.kind == "choices":
                projected.append({"kind": "choices", "choice_refs": self.choice_refs})
            elif block.kind == "answer_field":
                projected.append({"kind": "answer_field", "unit": self.unit})
        return projected

    def svg_scene(self) -> dict:
        """Read-only SVG coordinate projection of graphic blocks."""
        x, y, width, height = self.view_box
        layers = []
        for block in self.blocks:
            if block.kind != "graphic":
                continue
            slot_set = set(block.slot_ids)
            paint_order = [key for key in self._slots if key in slot_set]
            layers.append({
                "region_id": block.region_id,
                "paint_order": paint_order,
                "reading_order": list(block.slot_ids),
                "input_slots": list(block.input_slots),
                "objects": [
                    {
                        "id": key,
                        "kind": self._slots[key]["kind"],
                        "source_ref": self._slots[key].get("source_ref"),
                    }
                    for key in paint_order
                ],
            })
        return {
            "viewBox": f"{x} {y} {width} {height}",
            "width": width,
            "height": height,
            "layers": layers,
        }

    def _widget_size(self, slot_id):
        slot = self._slots.get(slot_id)
        if not slot or slot["kind"] != "interactive_widget":
            raise ValueError("expected a widget slot")
        content = slot["content"]
        return _positive(content.get("width")), _positive(content.get("height"))

    def _widget_position(self, slot_id):
        slot = self._slots.get(slot_id)
        if not slot or slot["kind"] != "interactive_widget":
            raise ValueError("expected a widget slot")
        content = slot["content"]
        return _finite(content.get("x")), _finite(content.get("y"))

    def widget_patch(self, slot_id: str, scale: float) -> dict:
        w, h = self._widget_size(slot_id)
        if _positive(scale) == 1:
            return {}
        size = {"width": _positive(w * scale), "height": _positive(h * scale)}
        return {"version": 1, "slots": {slot_id: size}}

    def widget_move_patch(self, slot_id: str, dx: float, dy: float) -> dict:
        x, y = self._widget_position(slot_id)
        dx, dy = _finite(dx), _finite(dy)
        if dx == 0 and dy == 0:
            return {}
        return {"version": 1, "slots": {slot_id: {"x": _finite(x + dx), "y": _finite(y + dy)}}}

    def apply_patch(self, patch: dict, semantic: dict) -> "MathDocument":
        """Replay only supported display edits through the existing override engine."""
        if patch == {}:
            return self
        if set(patch) != {"version", "slots"} or patch["version"] != 1 or not patch["slots"]:
            raise ValueError("expected widget display overrides")
        expected = self.to_layout()
        slots = {s["id"]: s for s in expected["slots"]}
        allowed_keys = {"x", "y", "width", "height"}
        for key, change in patch["slots"].items():
            if not isinstance(change, dict) or not change or not set(change).issubset(allowed_keys):
                raise ValueError("unsupported widget override fields")
            w, h = self._widget_size(key)
            self._widget_position(key)
            has_size = "width" in change or "height" in change
            has_pos = "x" in change or "y" in change
            if has_size:
                if not {"width", "height"}.issubset(change) or not isclose(
                    _positive(change["width"]) / w, _positive(change["height"]) / h, rel_tol=1e-12
                ):
                    raise ValueError("widget must scale uniformly")
            if has_pos:
                if not {"x", "y"}.issubset(change):
                    raise ValueError("widget move requires both x and y")
                _finite(change["x"])
                _finite(change["y"])
            slots[key]["content"].update(change)
        result = apply_editor_overrides(self.to_layout(), deepcopy(patch))
        if result != expected:
            raise ValueError("override changed unrelated content")
        edited = MathDocument(result, semantic)
        if edited.describe() != self.describe():
            raise ValueError("edit changed document bindings")
        return edited
