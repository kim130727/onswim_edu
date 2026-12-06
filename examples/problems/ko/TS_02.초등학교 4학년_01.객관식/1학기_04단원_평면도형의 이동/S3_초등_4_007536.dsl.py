"""ModuMath Problem DSL: 삼각자 2개로 평행선 긋기 원리 (S3_초등_4_007536)"""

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


# ==============================================================================
# 1. 문제 식별자 및 제목 (Problem Metadata)
# ==============================================================================
PROBLEM_ID = "S3_초등_4_007536"
PROBLEM_TITLE = "삼각자 2개로 평행한 직선을 긋는 이유 알기"


# ==============================================================================
# 2. 정답 및 오답 진단 정의 (Answer & Diagnostic Key)
# ==============================================================================
ANSWER = {
    "value": "수직",
    "answer_index": 0,
    "unit": "",
    "values": ["수직"],
    "choices": [
        "수직",
        "평행",
    ],
    "blanks": [],
    "answer_key": [
        {
            "slot_id": "slot.choice.option_0",
            "value": "수직",
            "diagnostics": [
                {
                    "id": "diag.confused_perpendicular_parallel",
                    "condition": "answer_equals_parallel",
                    "concept": "평행선 긋기",
                    "reason": "고정된 삼각자의 변에 대해 두 직선이 각각 수직이라는 점을 평행으로 혼동함",
                    "feedback": "움직이지 않은 삼각자의 한 변에 대해 주어진 직선과 그은 직선이 각각 서로 수직이므로 두 직선은 서로 평행합니다.",
                },
            ],
        },
    ],
}


# ==============================================================================
# 3. 시맨틱 모델 정의 (Semantic Model & Metadata)
# ==============================================================================
SEMANTIC = {
    "problem_id": PROBLEM_ID,
    "problem_type": "multiple_choice_parallel_construction_reason",
    "metadata": {
        "school": "초등학교",
        "grade": 4,
        "semester": "1학기",
        "chapter": "04단원_평면도형의 이동",
        "difficulty": "중",
    },
    "entities": {
        "fixed_edge": {"label": "움직이지 않은 삼각자의 한 변"},
        "given_line": {"label": "주어진 직선"},
        "drawn_line": {"label": "그은 직선"},
    },
    "relations": [
        {
            "type": "perpendicular_implies_parallel",
            "reason": "수직",
        }
    ],
}


# ==============================================================================
# 4. 문제 템플릿 빌더 (ProblemTemplate Builder)
# ==============================================================================
def build_problem_template() -> ProblemTemplate:
    """문제의 캔버스 크기, 슬롯(텍스트/도형/선택지), 리전(구역)을 정의합니다."""

    stem_text_slot = TextBoxSlot(
        id="slot.stem.question",
        prompt="",
        text="72. 삼각자를 사용하여 주어진 직선과 평행한 직선을 긋는 방법입니다. 주어진 직선과 그은 직선이 서로 평행한 이유에 맞게 알맞은 말을 선택하세요.",
        x=16,
        y=16,
        width=368,
        height=96,
        font_size=16,
        font_family='"Noto Sans KR", sans-serif',
        fill="#202124",
        align="left",
        valign="top",
        line_height=1.45,
    )

    # 위쪽 단계 (1단계)
    s1_t1 = PolygonSlot(id="slot.diagram.s1_t1", prompt="", points=[(99, 206), (157, 206), (157, 124)], fill="#e0f2fe", stroke="#0284c7", stroke_width=1.4)
    s1_t2 = PolygonSlot(id="slot.diagram.s1_t2", prompt="", points=[(157, 124), (275, 124), (157, 182)], fill="#e0f2fe", stroke="#0284c7", stroke_width=1.4)
    s1_l1 = LineSlot(id="slot.diagram.s1_l1", prompt="", x1=157, y1=124, x2=301, y2=124, stroke="#111827", stroke_width=1.8)
    s1_box = RectSlot(id="slot.diagram.s1_box", prompt="", x=36, y=218, width=328, height=60, fill="#fce7f3", stroke="#f9a8d4", stroke_width=1, rx=8, ry=8)
    s1_txt = TextBoxSlot(id="slot.diagram.s1_txt", prompt="", text="삼각자 2개를 직각을 낀\n변끼리 맞닿게 놓습니다.", x=44, y=222, width=312, height=52, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", line_height=1.35)

    arrow = TextSlot(id="slot.diagram.arrow", prompt="", text="⬇", x=200, y=286, font_size=22, font_family='"Noto Sans KR", sans-serif', fill="#6b7280", align="center")

    # 아래쪽 단계 (2단계)
    s2_t1 = PolygonSlot(id="slot.diagram.s2_t1", prompt="", points=[(99, 404), (157, 404), (157, 322)], fill="#e0f2fe", stroke="#0284c7", stroke_width=1.4)
    s2_t2 = PolygonSlot(id="slot.diagram.s2_t2", prompt="", points=[(157, 350), (275, 350), (157, 404)], fill="#e0f2fe", stroke="#0284c7", stroke_width=1.4)
    s2_l1 = LineSlot(id="slot.diagram.s2_l1", prompt="", x1=157, y1=322, x2=301, y2=322, stroke="#111827", stroke_width=1.8)
    s2_l2 = LineSlot(id="slot.diagram.s2_l2", prompt="", x1=157, y1=350, x2=301, y2=350, stroke="#111827", stroke_width=1.8)
    s2_box = RectSlot(id="slot.diagram.s2_box", prompt="", x=36, y=416, width=328, height=72, fill="#fce7f3", stroke="#f9a8d4", stroke_width=1, rx=8, ry=8)
    s2_txt = TextBoxSlot(id="slot.diagram.s2_txt", prompt="", text="왼쪽 삼각자를 고정시키고\n오른쪽 삼각자를 움직여\n평행한 직선을 긋습니다.", x=44, y=420, width=312, height=64, font_size=15, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", line_height=1.3)

    # 말풍선 및 선택지
    bubble = RectSlot(id="slot.diagram.bubble", prompt="", x=16, y=506, width=368, height=104, fill="#ffffff", stroke="#374151", stroke_width=1.4, rx=20, ry=20)
    b_line1 = TextBoxSlot(id="slot.diagram.b_line1", prompt="", text="움직이지 않은 삼각자의 한 변에 대해 주어진 직선과", x=24, y=514, width=352, height=42, font_size=14, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", line_height=1.35)
    boy_head = CircleSlot(id="slot.diagram.boy_head", prompt="", cx=354, cy=636, r=20, fill="#fde68a", stroke="#78350f", stroke_width=1.5)

    c_pre = TextSlot(id="slot.choice.prefix", prompt="", text="그은 직선이 각각 서로 (", x=96, y=571, font_size=14, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    choice_0 = TextBoxSlot(
        id="slot.choice.option_0",
        prompt="",
        text="수직",
        x=166,
        y=558,
        width=44,
        height=42,
        font_size=15,
        font_family='"Noto Sans KR", sans-serif',
        fill="#111827",
        align="center",
        valign="middle",
        interaction={"type": "choice", "role": "answer", "choice_index": 0, "value": "수직", "group_id": "slot.choice.group", "include_in_submission": True},
    )
    comma = TextSlot(id="slot.choice.comma", prompt="", text=",", x=214, y=571, font_size=14, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    choice_1 = TextBoxSlot(
        id="slot.choice.option_1",
        prompt="",
        text="평행",
        x=218,
        y=558,
        width=44,
        height=42,
        font_size=15,
        font_family='"Noto Sans KR", sans-serif',
        fill="#111827",
        align="center",
        valign="middle",
        interaction={"type": "choice", "role": "answer", "choice_index": 1, "value": "평행", "group_id": "slot.choice.group", "include_in_submission": True},
    )
    c_suf = TextSlot(id="slot.choice.suffix", prompt="", text=")이 되기 때문이야.", x=316, y=571, font_size=14, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(
            width=400,
            height=674,
            coordinate_mode="logical",
        ),
        regions=(
            Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.stem.question",)),
            Region(
                id="region.diagram",
                role="diagram",
                flow="absolute",
                slot_ids=(
                    "slot.diagram.s1_t1",
                    "slot.diagram.s1_t2",
                    "slot.diagram.s1_l1",
                    "slot.diagram.s1_box",
                    "slot.diagram.s1_txt",
                    "slot.diagram.arrow",
                    "slot.diagram.s2_t1",
                    "slot.diagram.s2_t2",
                    "slot.diagram.s2_l1",
                    "slot.diagram.s2_l2",
                    "slot.diagram.s2_box",
                    "slot.diagram.s2_txt",
                    "slot.diagram.bubble",
                    "slot.diagram.b_line1",
                    "slot.diagram.boy_head",
                ),
            ),
            Region(
                id="region.choices",
                role="choices",
                flow="absolute",
                slot_ids=("slot.choice.prefix", "slot.choice.option_0", "slot.choice.comma", "slot.choice.option_1", "slot.choice.suffix"),
            ),
        ),
        slots=(
            stem_text_slot,
            s1_t1,
            s1_t2,
            s1_l1,
            s1_box,
            s1_txt,
            arrow,
            s2_t1,
            s2_t2,
            s2_l1,
            s2_l2,
            s2_box,
            s2_txt,
            bubble,
            b_line1,
            boy_head,
            c_pre,
            choice_0,
            comma,
            choice_1,
            c_suf,
        ),
    )


# ==============================================================================
# 5. ModuMath 프레임워크 필수 익스포트
# ==============================================================================
PROBLEM_TEMPLATE = build_problem_template()
SEMANTIC_OVERRIDE = SEMANTIC
SEMANTIC_ANSWER = ANSWER
SOLVABLE = {
    "schema": "modu.solvable.v1.3",
    "problem_id": PROBLEM_ID,
    "problem_type": SEMANTIC["problem_type"],
    "given": [
        {"ref": "fixed_edge", "value": "고정된 삼각자의 한 변"},
    ],
    "target": {"ref": "slot.choice.option_0", "label": "두 직선과 기준 변의 관계", "unit": ""},
    "method": "parallel_lines_theorem",
    "steps": [
        {
            "id": "explain_parallel",
            "expr": "수직",
            "explanation": "움직이지 않은 삼각자의 한 변에 대해 주어진 직선과 그은 직선이 각각 서로 수직이므로 두 직선은 서로 평행합니다.",
            "value": "수직",
        },
    ],
    "answer": ANSWER,
}


if __name__ == "__main__":
    print(f"[{PROBLEM_TEMPLATE.id}] 템플릿 컴파일 성공!")
    print(f"- 제목: {PROBLEM_TEMPLATE.title}")
    print(f"- 캔버스: {PROBLEM_TEMPLATE.canvas.width} x {PROBLEM_TEMPLATE.canvas.height}")
    print(f"- 구역 수: {len(PROBLEM_TEMPLATE.regions)}")
