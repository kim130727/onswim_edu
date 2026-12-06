"""ModuMath Problem DSL: 모양 채우기 규칙 알기 (S3_초등_4_007856)"""

from __future__ import annotations

from modu_math.dsl import (
    Canvas,
    CircleSlot,
    LineSlot,
    PolygonSlot,
    ProblemTemplate,
    RectSlot,
    Region,
    TextBoxSlot,
    TextSlot,
)


PROBLEM_ID = "S3_초등_4_007856"
PROBLEM_TITLE = "정육각형 모양 채우기를 보고 알맞은 말 선택하기"

ANSWER = {
    "value": "겹치지 않게",
    "answer_index": 1,
    "unit": "",
    "values": ["겹치지 않게"],
    "choices": [
        "겹치게",
        "겹치지 않게",
    ],
    "blanks": [],
    "answer_key": [
        {
            "slot_id": "slot.choice.option_1",
            "value": "겹치지 않게",
            "diagnostics": [
                {
                    "id": "diag.overlap_error",
                    "condition": "answer_equals_0",
                    "concept": "모양 채우기의 규칙",
                    "reason": "모양 조각을 겹쳐서 채웠다고 잘못 이해함",
                    "feedback": "지현, 동민, 수아 모두 모양 조각을 서로 겹치지 않게 빈틈없이 이어 붙여 정육각형 모양을 채웠습니다.",
                },
            ],
        },
    ],
}

SEMANTIC = {
    "problem_id": PROBLEM_ID,
    "problem_type": "multiple_choice_tiling_rule",
    "metadata": {
        "school": "초등학교",
        "grade": 4,
        "semester": "2학기",
        "chapter": "06단원_다각형",
        "difficulty": "하",
    },
    "entities": {
        "jihyun": {"label": "지현", "pieces": "사다리꼴 2개"},
        "dongmin": {"label": "동민", "pieces": "평행사변형 3개"},
        "sua": {"label": "수아", "pieces": "정삼각형 6개"},
    },
    "relations": [
        {
            "type": "tiling_rule",
            "condition": "겹치지 않게 빈틈없이",
        }
    ],
}


def build_problem_template() -> ProblemTemplate:
    stem_text_slot = TextBoxSlot(
        id="slot.stem.question",
        prompt="",
        text="70. 3가지 모양 조각 중 1가지 모양을 사용하여 지현, 동민, 수아가 정육각형 모양을 채웠습니다. 지현, 동민, 수아의 모양 채우기를 보고 알맞은 말을 선택하세요.",
        x=16,
        y=16,
        width=368,
        height=112,
        font_size=16,
        font_family='"Noto Sans KR", sans-serif',
        fill="#202124",
        align="left",
        valign="top",
        line_height=1.45,
    )

    diagram_slots = [
        # 표
        RectSlot(id="slot.diagram.th0", prompt="", x=16, y=138, width=80, height=34, fill="#fdf2f8", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.th1", prompt="", x=96, y=138, width=96, height=34, fill="#fdf2f8", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.th2", prompt="", x=192, y=138, width=96, height=34, fill="#fdf2f8", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.th3", prompt="", x=288, y=138, width=96, height=34, fill="#fdf2f8", stroke="#db2777", stroke_width=1.4),
        TextSlot(id="slot.diagram.th0_t", prompt="", text="이름", x=56, y=146, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"),
        TextSlot(id="slot.diagram.th1_t", prompt="", text="지현", x=144, y=146, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"),
        TextSlot(id="slot.diagram.th2_t", prompt="", text="동민", x=240, y=146, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"),
        TextSlot(id="slot.diagram.th3_t", prompt="", text="수아", x=336, y=146, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"),

        RectSlot(id="slot.diagram.tb0", prompt="", x=16, y=172, width=80, height=84, fill="#fdf2f8", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.tb1", prompt="", x=96, y=172, width=96, height=84, fill="#ffffff", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.tb2", prompt="", x=192, y=172, width=96, height=84, fill="#ffffff", stroke="#db2777", stroke_width=1.4),
        RectSlot(id="slot.diagram.tb3", prompt="", x=288, y=172, width=96, height=84, fill="#ffffff", stroke="#db2777", stroke_width=1.4),
        TextBoxSlot(id="slot.diagram.tb0_t", prompt="", text="정육각형 모양을\n채운 방법", x=19, y=176, width=74, height=76, font_size=13, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", line_height=1.35),

        # 지현: 사다리꼴 2개
        PolygonSlot(id="slot.diagram.hex1", prompt="", points=[(128, 185), (160, 185), (176, 214), (160, 243), (128, 243), (112, 214)], fill="#fb7185", stroke="#be123c", stroke_width=1.4),
        LineSlot(id="slot.diagram.hex1_l", prompt="", x1=112, y1=214, x2=176, y2=214, stroke="#be123c", stroke_width=1.2),

        # 동민: 평행사변형 3개
        PolygonSlot(id="slot.diagram.hex2", prompt="", points=[(224, 185), (256, 185), (272, 214), (256, 243), (224, 243), (208, 214)], fill="#38bdf8", stroke="#0369a1", stroke_width=1.4),
        LineSlot(id="slot.diagram.hex2_l1", prompt="", x1=240, y1=214, x2=208, y2=214, stroke="#0369a1", stroke_width=1.2),
        LineSlot(id="slot.diagram.hex2_l2", prompt="", x1=240, y1=214, x2=256, y2=185, stroke="#0369a1", stroke_width=1.2),
        LineSlot(id="slot.diagram.hex2_l3", prompt="", x1=240, y1=214, x2=256, y2=243, stroke="#0369a1", stroke_width=1.2),

        # 수아: 정삼각형 6개
        PolygonSlot(id="slot.diagram.hex3", prompt="", points=[(320, 185), (352, 185), (368, 214), (352, 243), (320, 243), (304, 214)], fill="#4ade80", stroke="#15803d", stroke_width=1.4),
        LineSlot(id="slot.diagram.hex3_l1", prompt="", x1=304, y1=214, x2=368, y2=214, stroke="#15803d", stroke_width=1.2),
        LineSlot(id="slot.diagram.hex3_l2", prompt="", x1=320, y1=185, x2=352, y2=243, stroke="#15803d", stroke_width=1.2),
        LineSlot(id="slot.diagram.hex3_l3", prompt="", x1=352, y1=185, x2=320, y2=243, stroke="#15803d", stroke_width=1.2),

        # 말풍선 & 캐릭터
        CircleSlot(id="slot.diagram.boy", prompt="", cx=38, cy=312, r=20, fill="#fde68a", stroke="#92400e", stroke_width=1.4),
        RectSlot(id="slot.diagram.bubble", prompt="", x=68, y=274, width=316, height=78, fill="#ffffff", stroke="#111827", stroke_width=1.5, rx=20, ry=20),
        TextBoxSlot(
            id="slot.diagram.bubble_txt",
            prompt="",
            text="모양 조각을 서로 ( 겹치게 , 겹치지 않게 )\n빈틈없이 이어 붙여서 모양을 채웠어.",
            x=78,
            y=282,
            width=296,
            height=62,
            font_size=14,
            font_family='"Noto Sans KR", sans-serif',
            fill="#111827",
            align="center",
            valign="middle",
            line_height=1.4,
        ),
    ]

    choice_0 = RectSlot(id="slot.choice.option_0", prompt="", x=16, y=370, width=176, height=48, fill="#f8fafc", stroke="#94a3b8", stroke_width=1.5, rx=8, ry=8, interaction={"type": "choice", "role": "answer", "choice_index": 0, "value": "겹치게", "group_id": "slot.choice.group", "include_in_submission": True})
    diagram_slots.append(TextSlot(id="slot.diagram.c0_t", prompt="", text="겹치게", x=104, y=384, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"))

    choice_1 = RectSlot(id="slot.choice.option_1", prompt="", x=208, y=370, width=176, height=48, fill="#f8fafc", stroke="#94a3b8", stroke_width=1.5, rx=8, ry=8, interaction={"type": "choice", "role": "answer", "choice_index": 1, "value": "겹치지 않게", "group_id": "slot.choice.group", "include_in_submission": True})
    diagram_slots.append(TextSlot(id="slot.diagram.c1_t", prompt="", text="겹치지 않게", x=296, y=384, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center"))

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(width=400, height=440, coordinate_mode="logical"),
        regions=(
            Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.stem.question",)),
            Region(id="region.choices", role="choices", flow="absolute", slot_ids=("slot.choice.option_0", "slot.choice.option_1")),
            Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=tuple(s.id for s in diagram_slots)),
        ),
        slots=(stem_text_slot, choice_0, choice_1, *diagram_slots),
    )


PROBLEM_TEMPLATE = build_problem_template()
SEMANTIC_OVERRIDE = SEMANTIC
SEMANTIC_ANSWER = ANSWER
SOLVABLE = {
    "schema": "modu.solvable.v1.3",
    "problem_id": PROBLEM_ID,
    "problem_type": SEMANTIC["problem_type"],
    "given": [
        {"ref": "jihyun", "value": "사다리꼴 2개"},
        {"ref": "dongmin", "value": "평행사변형 3개"},
        {"ref": "sua", "value": "정삼각형 6개"},
    ],
    "target": {"ref": "slot.choice.option_1", "label": "모양 채우기 방법", "unit": ""},
    "method": "tiling_rule",
    "steps": [
        {
            "id": "check_tiling",
            "expr": "모양 조각을 서로 겹치지 않게 빈틈없이 이어 붙임",
            "explanation": "모양 조각을 서로 겹치지 않게 빈틈없이 이어 붙여서 모양을 채웠습니다.",
            "value": "겹치지 않게",
        },
    ],
    "answer": ANSWER,
}


if __name__ == "__main__":
    print(f"[{PROBLEM_TEMPLATE.id}] 템플릿 컴파일 성공!")
EDITOR_ANSWER_REVIEW = {'mode': 'canvas_select',
 'show_canvas': True,
 'status': 'pending',
 'note': '',
 'answers': [{'value': '겹치지 않게', 'ref': 'slot.choice.option_1'}],
 'choices': [{'id': 'choice.canvas.konva_1795506036974_select_147682',
              'text': '겹치게',
              'correct': False,
              'label': '2',
              'sourceRefs': ['slot.choice.option_0']},
             {'id': 'choice.canvas.konva_1795506036974_select_151329',
              'text': '겹치지 않게',
              'correct': True,
              'label': '3',
              'sourceRefs': ['slot.choice.option_1']}]}
