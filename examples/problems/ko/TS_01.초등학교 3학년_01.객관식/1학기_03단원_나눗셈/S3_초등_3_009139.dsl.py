"""ModuMath Problem DSL: 몫이 6인 나눗셈식 찾기 (S3_초등_3_009139)"""

from __future__ import annotations

from modu_math.dsl import (
    Canvas,
    ProblemTemplate,
    RectSlot,
    Region,
    TextBoxSlot,
    TextSlot,
)


PROBLEM_ID = "S3_초등_3_009139"
PROBLEM_TITLE = "몫이 6인 나눗셈식 선택하기"

ANSWER = {
    "type": "choice",
    "value": "42 ÷ 7 = 6",
    "unit": "",
    "answer_index": 1,
    "values": ["42 ÷ 7 = 6"],
    "blanks": [],
    "choices": [
        {"id": "slot.choice.option_0", "slot_id": "slot.choice.option_0", "text": "18 ÷ 6 = 3", "value": "18 ÷ 6 = 3"},
        {"id": "slot.choice.option_1", "slot_id": "slot.choice.option_1", "text": "42 ÷ 7 = 6", "value": "42 ÷ 7 = 6"},
    ],
    "answer_key": [
        {
            "slot_id": "slot.choice.option_1",
            "value": "42 ÷ 7 = 6",
        }
    ],
}

SEMANTIC_OVERRIDE = {
    "problem_id": PROBLEM_ID,
    "problem_type": "multiple_choice_division_quotient",
    "metadata": {
        "grade": 3,
        "semester": 1,
        "subject": "수학",
        "chapter": "03단원_나눗셈",
        "language": "ko-KR",
    },
    "domain": {
        "objects": [
            {"id": "expr.option_0", "type": "division_equation", "label": "18 ÷ 6 = 3", "dividend": 18, "divisor": 6, "quotient": 3},
            {"id": "expr.option_1", "type": "division_equation", "label": "42 ÷ 7 = 6", "dividend": 42, "divisor": 7, "quotient": 6},
        ],
        "relations": [
            {
                "id": "relation.target_quotient",
                "type": "has_quotient",
                "from_id": "expr.option_1",
                "to_id": "value.6",
            }
        ],
    },
    "answer": ANSWER,
}


def build_problem_template() -> ProblemTemplate:
    stem_slot = TextBoxSlot(
        id="slot.stem.question",
        prompt="",
        text="94. 몫이 6인 나눗셈식을 찾아 선택하세요.",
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

    box_0 = RectSlot(
        id="slot.choice.option_0",
        prompt="",
        x=250,
        y=82,
        width=250,
        height=64,
        fill="#e6f4ea",
        stroke="#65a30d",
        stroke_width=1.5,
        interaction={"type": "choice", "role": "answer", "choice_index": 0, "value": "18 ÷ 6 = 3", "group_id": "slot.choice.group", "include_in_submission": True},
    )
    text_0 = TextSlot(id="slot.choice.label_0", prompt="", text="18 ÷ 6 = 3", x=375, y=114, font_size=24, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")

    box_1 = RectSlot(
        id="slot.choice.option_1",
        prompt="",
        x=590,
        y=82,
        width=250,
        height=64,
        fill="#ffedd5",
        stroke="#f59e0b",
        stroke_width=1.5,
        interaction={"type": "choice", "role": "answer", "choice_index": 1, "value": "42 ÷ 7 = 6", "group_id": "slot.choice.group", "include_in_submission": True},
    )
    text_1 = TextSlot(id="slot.choice.label_1", prompt="", text="42 ÷ 7 = 6", x=715, y=114, font_size=24, font_family='"Noto Sans KR", sans-serif', fill="#111827", align="center")

    return ProblemTemplate(
        id=PROBLEM_ID,
        title=PROBLEM_TITLE,
        canvas=Canvas(width=886, height=180, coordinate_mode="logical"),
        regions=(
            Region(id="region.stem", role="stem", flow="absolute", slot_ids=("slot.stem.question",)),
            Region(id="region.choices", role="choices", flow="absolute", slot_ids=("slot.choice.option_0", "slot.choice.label_0", "slot.choice.option_1", "slot.choice.label_1")),
        ),
        slots=(stem_slot, box_0, text_0, box_1, text_1),
    )


PROBLEM_TEMPLATE = build_problem_template()

SOLVABLE = {
    "schema": "modu.solvable.v1.3",
    "problem_id": PROBLEM_ID,
    "given": [
        {"ref": "expr.option_0", "value": "18 ÷ 6 = 3"},
        {"ref": "expr.option_1", "value": "42 ÷ 7 = 6"},
    ],
    "target": {"ref": "slot.choice.option_1", "type": "choice"},
    "method": "division_quotient_identification",
    "steps": [
        {
            "id": "step.check_quotient",
            "expr": "42 / 7 = 6",
            "value": "42 ÷ 7 = 6",
            "explanation": "18 ÷ 6 = 3의 몫은 3이고, 42 ÷ 7 = 6의 몫은 6입니다.",
        }
    ],
    "answer": ANSWER,
    "diagnostics": {
        "skills": ["division.quotient_meaning"],
        "errors": {
            "18 ÷ 6 = 3": "division.confused_divisor_with_quotient",
        },
    },
}
EDITOR_ANSWER_REVIEW = {'mode': 'choice',
 'show_canvas': True,
 'status': 'pending',
 'note': '',
 'answers': [{'value': '42 ÷ 7 = 6'}],
 'choices': [{'id': 'slot.choice.option_0',
              'text': '18 ÷ 6 = 3',
              'correct': False,
              'label': '1',
              'sourceRefs': ['slot.choice.option_0']},
             {'id': 'slot.choice.option_1',
              'text': '42 ÷ 7 = 6',
              'correct': True,
              'label': '2',
              'sourceRefs': ['slot.choice.option_1']}]}
