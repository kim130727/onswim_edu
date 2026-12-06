"""ModuMath Problem DSL: 표를 보고 가장 적은 색종이 색깔 선택하기 (S3_초등_3_008884)"""

from __future__ import annotations

from modu_math.dsl import (
    Canvas,
    ProblemTemplate,
    Region,
    TextBoxSlot,
    TextSlot,
    table_slots,
)


PROBLEM_ID = "S3_초등_3_008884"
PROBLEM_TITLE = "표를 보고 가장 적은 색종이 색깔 선택하기"

ANSWER = {
    "type": "choice",
    "value": "보라색",
    "unit": "",
    "answer_index": 3,
    "values": ["보라색"],
    "blanks": [],
    "choices": [
        {"id": "slot.choice.option_0", "slot_id": "slot.choice.option_0", "text": "빨간색", "value": "빨간색"},
        {"id": "slot.choice.option_1", "slot_id": "slot.choice.option_1", "text": "노란색", "value": "노란색"},
        {"id": "slot.choice.option_2", "slot_id": "slot.choice.option_2", "text": "초록색", "value": "초록색"},
        {"id": "slot.choice.option_3", "slot_id": "slot.choice.option_3", "text": "보라색", "value": "보라색"},
    ],
    "answer_key": [{"slot_id": "slot.choice.option_3", "value": "보라색"}],
}

SEMANTIC_OVERRIDE = {
    "problem_id": PROBLEM_ID,
    "problem_type": "multiple_choice_table_min",
    "metadata": {
        "grade": 3,
        "semester": 2,
        "subject": "수학",
        "chapter": "06단원_자료의 정리",
        "language": "ko-KR",
    },
    "domain": {
        "objects": [
            {"id": "cat.red", "type": "survey_item", "label": "빨간색", "count": 24},
            {"id": "cat.yellow", "type": "survey_item", "label": "노란색", "count": 30},
            {"id": "cat.green", "type": "survey_item", "label": "초록색", "count": 16},
            {"id": "cat.purple", "type": "survey_item", "label": "보라색", "count": 14},
        ],
        "relations": [
            {
                "id": "relation.minimum",
                "type": "has_min_count",
                "from_id": "cat.purple",
                "to_id": "value.14",
            }
        ],
    },
    "answer": ANSWER,
}


def build_problem_template() -> ProblemTemplate:
    stem_slot = TextBoxSlot(
        id="slot.stem.question",
        prompt="",
        text="48. 서영이는 교실에 색종이가 색깔별로 몇 장 있는지 조사하였습니다. 표를 보고 알맞은 말을 선택해 보세요.",
        x=16,
        y=16,
        width=368,
        height=72,
        font_size=17,
        font_family='"Noto Sans KR", sans-serif',
        fill="#202124",
        align="left",
        valign="top",
        line_height=1.45,
    )

    table_title = TextSlot(id="slot.diagram.table_title", prompt="", text="색깔별 색종이 수", x=200, y=106, font_size=18, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    tbl = table_slots(
        "slot.diagram.table",
        x=16,
        y=122,
        col_widths=(184, 184),
        row_heights=(36, 34, 34, 34, 34, 34),
        cells=(
            ("색깔", "색종이 수(장)"),
            ("빨간색", "24"),
            ("노란색", "30"),
            ("초록색", "16"),
            ("보라색", "14"),
            ("합계", "84"),
        ),
        font_size=16,
        stroke="#f59e0b",
    )

    sent_left = TextBoxSlot(id="slot.diagram.sent_left", prompt="", text="가장 적은 색종이는 (", x=16, y=344, width=368, height=30, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle")
    opt_0 = TextBoxSlot(id="slot.choice.option_0", prompt="", text="빨간색", x=18, y=384, width=82, height=40, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", interaction={"type": "choice", "role": "answer", "choice_index": 0, "value": "빨간색", "group_id": "slot.choice.group", "include_in_submission": True})
    comma_1 = TextSlot(id="slot.choice.comma_1", prompt="", text=",", x=104, y=404, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    opt_1 = TextBoxSlot(id="slot.choice.option_1", prompt="", text="노란색", x=110, y=384, width=82, height=40, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", interaction={"type": "choice", "role": "answer", "choice_index": 1, "value": "노란색", "group_id": "slot.choice.group", "include_in_submission": True})
    comma_2 = TextSlot(id="slot.choice.comma_2", prompt="", text=",", x=196, y=404, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    opt_2 = TextBoxSlot(id="slot.choice.option_2", prompt="", text="초록색", x=202, y=384, width=82, height=40, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", interaction={"type": "choice", "role": "answer", "choice_index": 2, "value": "초록색", "group_id": "slot.choice.group", "include_in_submission": True})
    comma_3 = TextSlot(id="slot.choice.comma_3", prompt="", text=",", x=288, y=404, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")
    opt_3 = TextBoxSlot(id="slot.choice.option_3", prompt="", text="보라색", x=294, y=384, width=82, height=40, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle", interaction={"type": "choice", "role": "answer", "choice_index": 3, "value": "보라색", "group_id": "slot.choice.group", "include_in_submission": True})
    sent_right = TextBoxSlot(id="slot.diagram.sent_right", prompt="", text=") 색종이입니다.", x=16, y=432, width=368, height=30, font_size=17, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center", valign="middle")

    diagram_slots = (table_title, *tbl, sent_left, sent_right)

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(width=400, height=476, coordinate_mode="logical"),
        regions=(
            Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.stem.question",)),
            Region(id="region.diagram", role="diagram", flow="absolute", slot_ids=tuple(s.id for s in diagram_slots)),
            Region(
                id="region.choices",
                role="choices",
                flow="absolute",
                slot_ids=("slot.choice.option_0", "slot.choice.comma_1", "slot.choice.option_1", "slot.choice.comma_2", "slot.choice.option_2", "slot.choice.comma_3", "slot.choice.option_3"),
            ),
        ),
        slots=(stem_slot, *diagram_slots, opt_0, comma_1, opt_1, comma_2, opt_2, comma_3, opt_3),
    )


PROBLEM_TEMPLATE = build_problem_template()

SOLVABLE = {
    "schema": "modu.solvable.v1.3",
    "problem_id": PROBLEM_ID,
    "given": [
        {"ref": "cat.red", "value": 24},
        {"ref": "cat.yellow", "value": 30},
        {"ref": "cat.green", "value": 16},
        {"ref": "cat.purple", "value": 14},
    ],
    "target": {"ref": "slot.choice.option_3", "type": "choice"},
    "method": "find_minimum_in_table",
    "steps": [
        {
            "id": "step.find_min",
            "expr": "min(24, 30, 16, 14)",
            "value": "보라색",
            "explanation": "색종이 수에서 가장 작은 수는 14이므로 가장 적은 색종이는 보라색 색종이입니다.",
        }
    ],
    "answer": ANSWER,
    "diagnostics": {
        "skills": ["data.table_interpretation_min"],
        "errors": {
            "노란색": "data.chose_max_instead_of_min",
        },
    },
}
