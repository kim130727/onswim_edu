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
            text='주어진 식을 이용하여 □ 안에 알맞은 수를 써넣으세요. 200 ÷ 8 = 25, □ ÷ 8 = 0.25',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=80.0,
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
        id='S3_초등_6_002813',
        title='나눗셈의 몫과 나누어지는 수',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002813', 'problem_type': 'short_answer', 'metadata': {'title': '나눗셈의 몫과 나누어지는 수', 'tags': [], 'question': '주어진 식을 이용하여 □ 안에 알맞은 수를 써넣으세요. 200 ÷ 8 = 25, □ ÷ 8 = 0.25', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '주어진 식을 이용하여 □ 안에 알맞은 수를 써넣으세요. 200 ÷ 8 = 25, □ ÷ 8 = 0.25'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '주어진 식을 이용하여 □ 안에 알맞은 수를 써넣으세요. 200 ÷ 8 = 25, □ ÷ 8 = 0.25', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '나누는 수가 같을 때 몫이 1/100배가 되면 나누어지는 수도 1/100배가 됩니다. 200의 1/100배는 2이므로 □ = 2입니다.'}, 'prompt': '주어진 식을 이용하여 □ 안에 알맞은 수를 써넣으세요. 200 ÷ 8 = 25, □ ÷ 8 = 0.25'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002813', 'problem_type': 'short_answer', 'inputs': {'target_label': '나눗셈의 몫과 나누어지는 수', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '나누는 수가 같을 때 몫이 1/100배가 되면 나누어지는 수도 1/100배가 됩니다. 200의 1/100배는 2이므로 □ = 2입니다.'}}
