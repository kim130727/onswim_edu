from __future__ import annotations

import math

from modu_math.dsl import (
    Canvas,
    ChoiceSlot,
    PolygonSlot,
    ProblemTemplate,
    RectSlot,
    Region,
    TextBoxSlot,
    TextSlot,
)


PROBLEM_ID = "S3_초등_4_007866"
PROBLEM_TITLE = "모양 조각으로 다각형 만들기 (O/X)"

ANSWER = {
    "blanks": [],
    "choices": [
        {"id": "choice.O", "label": "○", "text": "○"},
        {"id": "choice.X", "label": "×", "text": "×"},
    ],
    "answer_key": [
        {"blank_id": "slot.choices", "value": "○", "unit": ""},
    ],
    "confidence": 1.0,
    "target": {
        "type": "ox_choice",
        "description": "모양 조각을 여러 번 사용하여 주어진 모양을 만들 수 있는지 O/X 선택",
    },
    "value": "○",
    "unit": "",
}

SOLUTION_NOTE = (
    "예) 가운데에 정육각형(가)을 세워 놓고, 왼쪽에 정사각형(마)과 정삼각형(라), "
    "위·아래 틈에 마름모(바)와 평행사변형(다), 오른쪽에 사다리꼴(나)을 붙이면 "
    "주어진 모양을 만들 수 있으므로 정답은 ○입니다."
)


def _r(value: float) -> float:
    return round(value, 2)


def _translate(pts: list[tuple[float, float]], dx: float, dy: float) -> tuple[tuple[float, float], ...]:
    return tuple((_r(x + dx), _r(y + dy)) for x, y in pts)


def build_problem_template() -> ProblemTemplate:
    # 1) Top reference box: 6 standard pattern-block pieces (가~바)
    s = 44.0
    h60 = s * math.sqrt(3) / 2.0
    rhombus_a = s * math.cos(math.radians(15))
    rhombus_b = s * math.sin(math.radians(15))
    row_cy = 176.0

    piece_ga = _translate(
        [(-s, 0), (-s / 2, -h60), (s / 2, -h60), (s, 0), (s / 2, h60), (-s / 2, h60)],
        118.0,
        row_cy,
    )
    piece_na = _translate(
        [(-s / 2, -h60 / 2), (s / 2, -h60 / 2), (s, h60 / 2), (-s, h60 / 2)],
        252.0,
        row_cy,
    )
    piece_da = _translate(
        [(-0.75 * s, h60 / 2), (-0.25 * s, -h60 / 2), (0.75 * s, -h60 / 2), (0.25 * s, h60 / 2)],
        388.0,
        row_cy,
    )
    piece_ra = _translate(
        [(0.0, -h60 / 2), (s / 2, h60 / 2), (-s / 2, h60 / 2)],
        516.0,
        row_cy,
    )
    piece_ma = _translate(
        [(-s / 2, -s / 2), (s / 2, -s / 2), (s / 2, s / 2), (-s / 2, s / 2)],
        636.0,
        row_cy,
    )
    piece_ba = _translate(
        [(-rhombus_a, 0.0), (0.0, -rhombus_b), (rhombus_a, 0.0), (0.0, rhombus_b)],
        766.0,
        row_cy,
    )

    # 2) Center target silhouette composed mathematically from (가, 나, 다×2, 라, 마, 바×2)
    # Using exact side length S so all internal angles (30/60/90/120/150 deg) close with zero error.
    S = 54.0
    H = S * math.sqrt(3) / 2.0
    gx = 468.0
    cy = 382.0

    target_silhouette = tuple(
        (_r(x), _r(y))
        for x, y in [
            (gx - 2 * H - S, cy),              # nose tip (라)
            (gx - S, cy - S),                  # upper slope (라 + 바, exact 30° line)
            (gx - S / 2, cy - S - H),          # top fin left (다)
            (gx + S / 2, cy - S - H),          # top fin right (다)
            (gx, cy - S),                      # hexagon top vertex (가)
            (gx + H, cy - S / 2),              # tail neck top (가 + 나)
            (gx + 2 * H, cy - S),              # tail top right (나)
            (gx + 2 * H, cy + S),              # tail bottom right (나)
            (gx + H, cy + S / 2),              # tail neck bottom (가 + 나)
            (gx, cy + S),                      # hexagon bottom vertex (가)
            (gx + S / 2, cy + S + H),          # bottom fin right (다)
            (gx - S / 2, cy + S + H),          # bottom fin left (다)
            (gx - S, cy + S),                  # lower slope (라 + 바, exact 30° line)
        ]
    )

    diagram_slot_ids = (
        "slot.pieces_box",
        "slot.piece_ga",
        "slot.piece_na",
        "slot.piece_da",
        "slot.piece_ra",
        "slot.piece_ma",
        "slot.piece_ba",
        "slot.label_ga",
        "slot.label_na",
        "slot.label_da",
        "slot.label_ra",
        "slot.label_ma",
        "slot.label_ba",
        "slot.target_area",
        "slot.target_silhouette",
    )

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(width=900, height=620, coordinate_mode="logical"),
        regions=(
            Region(
                id="region.stem",
                role="stem",
                flow="vertical",
                slot_ids=("slot.question",),
            ),
            Region(
                id="region.diagram",
                role="diagram",
                flow="absolute",
                slot_ids=diagram_slot_ids,
            ),
            Region(
                id="region.answer",
                role="answer",
                flow="vertical",
                slot_ids=("slot.choices",),
            ),
        ),
        slots=(
            TextBoxSlot(
                id="slot.question",
                text="모양 조각을 여러 번 사용하여 다음 모양을 만들 수 있으면 ○, 그렇지 않으면 ×를 선택하세요.",
                semantic_role="question",
                x=40,
                y=24,
                width=820,
                height=68,
                font_size=24,
                line_height=1.35,
            ),
            RectSlot(
                id="slot.pieces_box",
                x=40,
                y=110,
                width=820,
                height=132,
                rx=10,
                ry=10,
                fill="#FFFFFF",
                stroke="#F59E0B",
                stroke_width=2.0,
                semantic_role="reference_box",
            ),
            PolygonSlot(
                id="slot.piece_ga",
                points=piece_ga,
                fill="#FDE047",
                stroke="#A16207",
                stroke_width=1.6,
                semantic_role="pattern_block_hexagon",
            ),
            PolygonSlot(
                id="slot.piece_na",
                points=piece_na,
                fill="#EA580C",
                stroke="#9A3412",
                stroke_width=1.6,
                semantic_role="pattern_block_trapezoid",
            ),
            PolygonSlot(
                id="slot.piece_da",
                points=piece_da,
                fill="#38BDF8",
                stroke="#0369A1",
                stroke_width=1.6,
                semantic_role="pattern_block_parallelogram",
            ),
            PolygonSlot(
                id="slot.piece_ra",
                points=piece_ra,
                fill="#4ADE80",
                stroke="#15803D",
                stroke_width=1.6,
                semantic_role="pattern_block_triangle",
            ),
            PolygonSlot(
                id="slot.piece_ma",
                points=piece_ma,
                fill="#FDBA74",
                stroke="#C2410C",
                stroke_width=1.6,
                semantic_role="pattern_block_square",
            ),
            PolygonSlot(
                id="slot.piece_ba",
                points=piece_ba,
                fill="#CBD5E1",
                stroke="#64748B",
                stroke_width=1.6,
                semantic_role="pattern_block_rhombus",
            ),
            TextSlot(id="slot.label_ga", text="가", x=118, y=183, font_size=20, align="center", anchor="middle", fill="#1E293B"),
            TextSlot(id="slot.label_na", text="나", x=252, y=183, font_size=20, align="center", anchor="middle", fill="#1E293B"),
            TextSlot(id="slot.label_da", text="다", x=388, y=183, font_size=20, align="center", anchor="middle", fill="#1E293B"),
            TextSlot(id="slot.label_ra", text="라", x=516, y=188, font_size=20, align="center", anchor="middle", fill="#1E293B"),
            TextSlot(id="slot.label_ma", text="마", x=636, y=183, font_size=20, align="center", anchor="middle", fill="#1E293B"),
            TextSlot(id="slot.label_ba", text="바", x=766, y=182, font_size=18, align="center", anchor="middle", fill="#1E293B"),
            RectSlot(
                id="slot.target_area",
                x=220,
                y=260,
                width=460,
                height=240,
                fill="none",
                stroke="none",
                semantic_role="target_bounds",
            ),
            PolygonSlot(
                id="slot.target_silhouette",
                points=target_silhouette,
                fill="#FFFFFF",
                stroke="#1E293B",
                stroke_width=2.2,
                semantic_role="target_polygon",
            ),
            ChoiceSlot(
                id="slot.choices",
                choices=("○", "×"),
                answer_key=("○",),
                multiple_select=False,
            ),
        ),
    )
