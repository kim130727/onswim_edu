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
            text=('자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 39 ÷ 3 = □, 3.9 ÷ 3 = □이고, 나누어지는 수가 1/10배가 되면 몫도 '
             '□배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=156.0,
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
        id='S3_초등_6_002793',
        title='자연수의 나눗셈을 이용한 소수의 나눗셈',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002793', 'problem_type': 'short_answer', 'metadata': {'title': '자연수의 나눗셈을 이용한 소수의 나눗셈', 'tags': [], 'question': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 39 ÷ 3 = □, 3.9 ÷ 3 = □이고, 나누어지는 수가 1/10배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 39 ÷ 3 = □, 3.9 ÷ 3 = □이고, 나누어지는 수가 1/10배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 39 ÷ 3 = □, 3.9 ÷ 3 = □이고, 나누어지는 수가 1/10배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '13, 1.3, 1/10', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '39 ÷ 3 = 13이고, 3.9는 39의 1/10배이므로 3.9 ÷ 3 = 1.3입니다. 나누는 수가 같을 때 나누어지는 수가 1/10배가 되면 몫도 1/10배가 됩니다.'}, 'prompt': '자연수의 나눗셈을 이용하여 소수의 나눗셈을 계산해 보세요. 39 ÷ 3 = □, 3.9 ÷ 3 = □이고, 나누어지는 수가 1/10배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002793', 'problem_type': 'short_answer', 'inputs': {'target_label': '자연수의 나눗셈을 이용한 소수의 나눗셈', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '13, 1.3, 1/10', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '39 ÷ 3 = 13이고, 3.9는 39의 1/10배이므로 3.9 ÷ 3 = 1.3입니다. 나누는 수가 같을 때 나누어지는 수가 1/10배가 되면 몫도 1/10배가 됩니다.'}}
