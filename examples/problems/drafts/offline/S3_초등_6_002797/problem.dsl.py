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
            text='자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 286 ÷ 2 = 143일 때, 2.86 ÷ 2의 값을 구해 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=118.0,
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
        id='S3_초등_6_002797',
        title='소수의 나눗셈 계산하기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002797', 'problem_type': 'short_answer', 'metadata': {'title': '소수의 나눗셈 계산하기', 'tags': [], 'question': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 286 ÷ 2 = 143일 때, 2.86 ÷ 2의 값을 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 286 ÷ 2 = 143일 때, 2.86 ÷ 2의 값을 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 286 ÷ 2 = 143일 때, 2.86 ÷ 2의 값을 구해 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '1.43', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '2.86은 286의 1/100배이므로 2.86 ÷ 2 = 143 × 1/100 = 1.43입니다.'}, 'prompt': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 286 ÷ 2 = 143일 때, 2.86 ÷ 2의 값을 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002797', 'problem_type': 'short_answer', 'inputs': {'target_label': '소수의 나눗셈 계산하기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '1.43', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '2.86은 286의 1/100배이므로 2.86 ÷ 2 = 143 × 1/100 = 1.43입니다.'}}
