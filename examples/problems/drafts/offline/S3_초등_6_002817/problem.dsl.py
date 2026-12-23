from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=600,
        coordinate_mode='logical',
    )
    regions = (
        Region(
            id='region.stem',
            role='stem',
            flow='vertical',
            slot_ids=('slot.question',),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text=('세트 수에 따른 야구 방망이 수와 야구공 수를 비교하여 □ 안에 알맞은 수를 써넣으세요. 뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 '
             '1개, 2개, □개, □개, □개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 □배입니다.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=232.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_6_002817',
        title='세트 수에 따른 야구 방망이 수와 야구공 수 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002817', 'problem_type': 'short_answer', 'metadata': {'title': '세트 수에 따른 야구 방망이 수와 야구공 수 비교', 'tags': [], 'question': '세트 수에 따른 야구 방망이 수와 야구공 수를 비교하여 □ 안에 알맞은 수를 써넣으세요. 뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, □개, □개, □개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 □배입니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '세트 수에 따른 야구 방망이 수와 야구공 수를 비교하여 □ 안에 알맞은 수를 써넣으세요. 뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, □개, □개, □개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 □배입니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '세트 수에 따른 야구 방망이 수와 야구공 수를 비교하여 □ 안에 알맞은 수를 써넣으세요. 뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, □개, □개, □개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 □배입니다.', 'width': 852, 'height': 232}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '3, 4, 5, 2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, 3개, 4개, 5개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 2배입니다.'}, 'prompt': '세트 수에 따른 야구 방망이 수와 야구공 수를 비교하여 □ 안에 알맞은 수를 써넣으세요. 뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, □개, □개, □개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 □배입니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002817', 'problem_type': 'short_answer', 'inputs': {'target_label': '세트 수에 따른 야구 방망이 수와 야구공 수 비교', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '3, 4, 5, 2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '뺄셈으로 비교하면 세트 수에 따라 야구공은 야구 방망이보다 1개, 2개, 3개, 4개, 5개 더 많습니다. 나눗셈으로 비교하면 세트 수가 변해도 야구공 수는 항상 야구 방망이 수의 2배입니다.'}}
