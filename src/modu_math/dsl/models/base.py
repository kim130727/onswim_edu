from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal

ConstraintType = Literal[
    "align",
    "equal_size",
    "inside",
    "connect",
    "distribute",
]

RegionFlow = Literal["vertical", "horizontal", "absolute", "grid"]


@dataclass(frozen=True)
class Canvas:
    width: int
    height: int
    coordinate_mode: Literal["logical", "absolute"] = "logical"


@dataclass(frozen=True)
class SlotBase:
    id: str
    kind: str
    prompt: str | None = None
    interaction: dict[str, Any] | None = None
    input_style: dict[str, Any] | None = None
    opacity: float | None = None


@dataclass(frozen=True)
class TextSlot(SlotBase):
    text: str = ""
    style_role: str = "body"
    x: float | None = None
    y: float | None = None
    width: float | None = None
    height: float | None = None
    font_size: int | None = None
    max_width: float | None = None
    font_family: str | None = None
    align: Literal["left", "center", "right"] | None = None
    valign: Literal["top", "middle", "bottom"] | None = None
    line_height: float | None = None
    anchor: str | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "text"


@dataclass(frozen=True)
class TextBoxSlot(SlotBase):
    text: str = ""
    style_role: str = "body"
    x: float = 0.0
    y: float = 0.0
    width: float = 0.0
    height: float = 0.0
    font_size: int | None = None
    font_family: str | None = None
    align: Literal["left", "center", "right"] = "left"
    valign: Literal["top", "middle", "bottom"] = "top"
    line_height: float | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "text_box"


@dataclass(frozen=True)
class ChoiceSlot(SlotBase):
    choices: tuple[str, ...] = ()
    answer_key: tuple[str, ...] = ()
    multiple_select: bool = False
    kind: str = "choice"


@dataclass(frozen=True)
class BlankSlot(SlotBase):
    answer_key: str | None = None
    placeholder: str = ""
    x: float | None = None
    y: float | None = None
    width: float | None = None
    height: float | None = None
    fill: str | None = None
    stroke: str | None = None
    stroke_width: float | None = None
    decorative: bool = False
    kind: str = "blank"


@dataclass(frozen=True)
class LabelSlot(SlotBase):
    text: str = ""
    target_object_id: str = ""
    target_anchor: Literal["top", "right", "bottom", "left", "center"] = "center"
    kind: str = "label"


@dataclass(frozen=True)
class RectSlot(SlotBase):
    x: float = 0.0
    y: float = 0.0
    width: float = 0.0
    height: float = 0.0
    stroke: str | None = None
    stroke_width: float | None = None
    stroke_dasharray: str | None = None
    rx: float | None = None
    ry: float | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "rect"


@dataclass(frozen=True)
class LineSlot(SlotBase):
    x1: float = 0.0
    y1: float = 0.0
    x2: float = 0.0
    y2: float = 0.0
    x: float = 0.0
    y: float = 0.0
    stroke: str | None = None
    stroke_width: float | None = None
    stroke_dasharray: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "line"


@dataclass(frozen=True)
class CircleSlot(SlotBase):
    cx: float = 0.0
    cy: float = 0.0
    r: float = 0.0
    stroke: str | None = None
    stroke_width: float | None = None
    stroke_dasharray: str | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "circle"


@dataclass(frozen=True)
class PolygonSlot(SlotBase):
    points: tuple[tuple[float, float], ...] = ()
    x: float = 0.0
    y: float = 0.0
    stroke: str | None = None
    stroke_width: float | None = None
    stroke_dasharray: str | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "polygon"


@dataclass(frozen=True)
class ImageSlot(SlotBase):
    href: str = ""
    x: float = 0.0
    y: float = 0.0
    width: float = 0.0
    height: float = 0.0
    preserve_aspect_ratio: str | None = "xMidYMid meet"
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "image"


@dataclass(frozen=True)
class InteractiveWidgetSlot(SlotBase):
    x: float = 0.0
    y: float = 0.0
    width: float = 420.0
    height: float = 280.0
    widget: dict[str, Any] = field(default_factory=dict)
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "interactive_widget"


@dataclass(frozen=True)
class AvatarSlot(SlotBase):
    framing: str = "upper"
    skin: str = "warm_peach"
    hair: str = "dandy"
    hair_color: str = "chestnut"
    eyes: str = "gentle"
    eyebrows: str = "soft"
    nose: str = "curve"
    mouth: str = "smile"
    glasses: str = "none"
    accessory: str = "none"
    pose: str = "thinking"
    cloth_color: str = "indigo"
    backdrop: str = "none"
    x: float = 0.0
    y: float = 0.0
    width: float = 140.0
    height: float = 160.0
    preserve_aspect_ratio: str | None = "xMidYMid meet"
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "avatar"


@dataclass(frozen=True)
class IconSlot(SlotBase):
    name: str = "beaker"
    color: str | None = None
    label: str = ""
    fill_level: float | None = None
    tilt: int = 0
    x: float = 0.0
    y: float = 0.0
    width: float = 120.0
    height: float = 120.0
    preserve_aspect_ratio: str | None = "xMidYMid meet"
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "icon"


@dataclass(frozen=True)
class PathSlot(SlotBase):
    d: str = ""
    x: float = 0.0
    y: float = 0.0
    stroke: str | None = None
    stroke_width: float | None = None
    stroke_dasharray: str | None = None
    fill: str | None = None
    transform: str | None = None
    semantic_role: str | None = None
    kind: str = "path"


@dataclass(frozen=True)
class Region:
    id: str
    role: Literal["stem", "diagram", "choices", "answer", "note", "custom"]
    flow: RegionFlow = "vertical"
    slot_ids: tuple[str, ...] = ()


@dataclass(frozen=True)
class Group:
    id: str
    member_ids: tuple[str, ...] = ()
    role: Literal["question_block", "diagram_block", "answer_block", "custom"] = "custom"


@dataclass(frozen=True)
class Constraint:
    id: str
    type: ConstraintType
    target_ids: tuple[str, ...] = ()
    params: dict[str, str] = field(default_factory=dict)
