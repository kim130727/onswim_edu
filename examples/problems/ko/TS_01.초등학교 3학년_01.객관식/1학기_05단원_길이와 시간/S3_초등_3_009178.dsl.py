"""ModuMath Problem DSL: 지우개 두께에 알맞은 단위 선택하기 (S3_초등_3_009178)"""

from __future__ import annotations

from modu_math.dsl import (
    Canvas,
    LineSlot,
    PolygonSlot,
    ProblemTemplate,
    RectSlot,
    Region,
    TextBoxSlot,
    TextSlot,
)


PROBLEM_ID = "S3_초등_3_009178"
PROBLEM_TITLE = "지우개의 두께에 알맞은 단위 선택하기"

ANSWER = {
    "type": "choice",
    "value": "mm",
    "unit": "",
    "answer_index": 0,
    "values": ["mm"],
    "blanks": [],
    "choices": [
        {"id": "slot.choice.option_0", "slot_id": "slot.choice.option_0", "text": "mm", "value": "mm"},
        {"id": "slot.choice.option_1", "slot_id": "slot.choice.option_1", "text": "cm", "value": "cm"},
    ],
    "answer_key": [
        {
            "slot_id": "slot.choice.option_0",
            "value": "mm",
        }
    ],
}

SEMANTIC_OVERRIDE = {
    "problem_id": PROBLEM_ID,
    "problem_type": "multiple_choice_unit_estimation",
    "metadata": {
        "grade": 3,
        "semester": 1,
        "subject": "수학",
        "chapter": "05단원_길이와 시간",
        "language": "ko-KR",
    },
    "domain": {
        "objects": [
            {"id": "object.eraser_thickness", "type": "measured_length", "label": "지우개의 두께", "numeric_value": 9},
        ],
        "relations": [
            {
                "id": "relation.appropriate_unit",
                "type": "has_unit",
                "from_id": "object.eraser_thickness",
                "to_id": "unit.mm",
            }
        ],
    },
    "answer": ANSWER,
}


def build_problem_template() -> ProblemTemplate:
    stem_slot = TextBoxSlot(
        id="slot.stem.question",
        prompt="",
        text="40. □ 안에 들어갈 알맞은 단위를 선택해 보세요.",
        x=32,
        y=22,
        width=820,
        height=44,
        font_size=24,
        font_family='"Noto Sans KR", sans-serif',
        fill="#202124",
        align="left",
        valign="top",
        line_height=1.5,
    )

    outer_box = RectSlot(
        id="slot.diagram.outer_box",
        prompt="",
        x=210,
        y=72,
        width=655,
        height=175,
        fill="#ffffff",
        stroke="#7c3aed",
        stroke_width=1.2,
    )
    divider_line = LineSlot(id="slot.diagram.divider", prompt="", x1=210, y1=195, x2=865, y2=195, stroke="#7c3aed", stroke_width=1.0)

    # 지우개 일러스트 (입체 지우개 + 종이 케이스 + 두께 표시)
    eraser_shadow = PolygonSlot(
        id="slot.diagram.eraser_shadow",
        prompt="",
        points=((254, 127), (359, 127), (383, 109), (374, 107), (254, 123)),
        fill="#cbd5e1",
        stroke="none",
        stroke_width=0.0,
    )
    # 왼쪽 노출된 흰색 고무 부분 (윗면 / 앞면)
    eraser_rubber_top = PolygonSlot(
        id="slot.diagram.eraser_rubber_top",
        prompt="",
        points=((250, 98), (274, 80), (316, 80), (292, 98)),
        fill="#ffffff",
        stroke="#475569",
        stroke_width=1.4,
    )
    eraser_rubber_front = RectSlot(
        id="slot.diagram.eraser_rubber_front",
        prompt="",
        x=250,
        y=98,
        width=42,
        height=24,
        fill="#f1f5f9",
        stroke="#475569",
        stroke_width=1.4,
    )
    # 종이 케이스 윗면 (하늘색 + 흰색 포인트 줄무늬)
    eraser_sleeve_top = PolygonSlot(
        id="slot.diagram.eraser_sleeve_top",
        prompt="",
        points=((292, 98), (316, 80), (380, 80), (356, 98)),
        fill="#60a5fa",
        stroke="#1e3a8a",
        stroke_width=1.4,
    )
    eraser_sleeve_top_stripe = PolygonSlot(
        id="slot.diagram.eraser_sleeve_top_stripe",
        prompt="",
        points=((300, 92), (364, 92), (371, 86.8), (307, 86.8)),
        fill="#ffffff",
        stroke="none",
        stroke_width=0.0,
    )
    eraser_sleeve_top_accent = PolygonSlot(
        id="slot.diagram.eraser_sleeve_top_accent",
        prompt="",
        points=((296, 95), (360, 95), (363, 92.5), (299, 92.5)),
        fill="#1d4ed8",
        stroke="none",
        stroke_width=0.0,
    )
    # 종이 케이스 앞면 (파란색 + 흰색/남색 클래식 줄무늬)
    eraser_sleeve_front = RectSlot(
        id="slot.diagram.eraser_sleeve_front",
        prompt="",
        x=292,
        y=98,
        width=64,
        height=24,
        fill="#3b82f6",
        stroke="#1e3a8a",
        stroke_width=1.4,
    )
    eraser_sleeve_front_stripe_white = RectSlot(
        id="slot.diagram.eraser_sleeve_front_stripe_white",
        prompt="",
        x=293,
        y=104,
        width=62,
        height=5,
        fill="#ffffff",
        stroke="none",
        stroke_width=0.0,
    )
    eraser_sleeve_front_stripe_navy = RectSlot(
        id="slot.diagram.eraser_sleeve_front_stripe_navy",
        prompt="",
        x=293,
        y=109,
        width=62,
        height=5,
        fill="#1e3a8a",
        stroke="none",
        stroke_width=0.0,
    )
    # 오른쪽 측면 (종이 케이스 안쪽 고무 단면)
    eraser_right_side = PolygonSlot(
        id="slot.diagram.eraser_right_side",
        prompt="",
        points=((356, 98), (380, 80), (380, 104), (356, 122)),
        fill="#e2e8f0",
        stroke="#475569",
        stroke_width=1.4,
    )
    eraser_right_inner = PolygonSlot(
        id="slot.diagram.eraser_right_inner",
        prompt="",
        points=((358.5, 99.5), (377.5, 85), (377.5, 102.5), (358.5, 117)),
        fill="#f8fafc",
        stroke="#94a3b8",
        stroke_width=0.9,
    )
    # 두께 표시선 (왼쪽 앞면 높이 강조)
    eraser_thick_line = LineSlot(
        id="slot.diagram.eraser_thick_line",
        prompt="",
        x1=240,
        y1=98,
        x2=240,
        y2=122,
        stroke="#e11d48",
        stroke_width=1.6,
    )
    eraser_thick_top = LineSlot(
        id="slot.diagram.eraser_thick_top",
        prompt="",
        x1=235,
        y1=98,
        x2=245,
        y2=98,
        stroke="#e11d48",
        stroke_width=1.6,
    )
    eraser_thick_bottom = LineSlot(
        id="slot.diagram.eraser_thick_bottom",
        prompt="",
        x1=235,
        y1=122,
        x2=245,
        y2=122,
        stroke="#e11d48",
        stroke_width=1.6,
    )

    sent_left = TextSlot(id="slot.diagram.sent_left", prompt="", text="지우개의 두께는 약 9", x=450, y=166, font_size=24, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    blank_box = RectSlot(id="slot.diagram.blank", prompt="", x=578, y=148, width=64, height=34, fill="#ffffff", stroke="#111827", stroke_width=1.2)
    sent_right = TextSlot(id="slot.diagram.sent_right", prompt="", text="입니다.", x=695, y=166, font_size=24, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")

    opt_0 = TextSlot(
        id="slot.choice.option_0",
        prompt="",
        text="mm",
        x=455,
        y=220,
        font_size=24,
        font_family='"Noto Sans KR", sans-serif',
        fill="#111827",
        align="center",
        interaction={"type": "choice", "role": "answer", "choice_index": 0, "value": "mm", "group_id": "slot.choice.group", "include_in_submission": True},
    )
    opt_1 = TextSlot(
        id="slot.choice.option_1",
        prompt="",
        text="cm",
        x=610,
        y=220,
        font_size=24,
        font_family='"Noto Sans KR", sans-serif',
        fill="#111827",
        align="center",
        interaction={"type": "choice", "role": "answer", "choice_index": 1, "value": "cm", "group_id": "slot.choice.group", "include_in_submission": True},
    )

    diagram_slots = (
        outer_box,
        divider_line,
        eraser_shadow,
        eraser_rubber_top,
        eraser_rubber_front,
        eraser_sleeve_top,
        eraser_sleeve_top_stripe,
        eraser_sleeve_top_accent,
        eraser_sleeve_front,
        eraser_sleeve_front_stripe_white,
        eraser_sleeve_front_stripe_navy,
        eraser_right_side,
        eraser_right_inner,
        eraser_thick_line,
        eraser_thick_top,
        eraser_thick_bottom,
        sent_left,
        blank_box,
        sent_right,
    )

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(width=886, height=265, coordinate_mode="logical"),
        regions=(
            Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.stem.question",)),
            Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=tuple(s.id for s in diagram_slots)),
            Region(id="region.choices", role="choices", flow="absolute", slot_ids=("slot.choice.option_0", "slot.choice.option_1")),
        ),
        slots=(stem_slot, *diagram_slots, opt_0, opt_1),
    )


PROBLEM_TEMPLATE = build_problem_template()

SOLVABLE = {
    "schema": "modu.solvable.v1.3",
    "problem_id": PROBLEM_ID,
    "given": [
        {"ref": "object.eraser_thickness", "value": 9},
    ],
    "target": {"ref": "slot.choice.option_0", "type": "choice"},
    "method": "estimate_appropriate_length_unit",
    "steps": [
        {
            "id": "step.estimate",
            "expr": "thickness(eraser) < 9 cm",
            "value": "mm",
            "explanation": "지우개의 두께는 9 cm보다 얇으므로 알맞은 단위는 mm입니다.",
        }
    ],
    "answer": ANSWER,
    "diagnostics": {
        "skills": ["measurement.unit_estimation_mm_cm"],
        "errors": {
            "cm": "measurement.overestimated_small_object",
        },
    },
}
