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
            text=('□ 안에 알맞은 수를 써넣으세요. 54 ÷ 6 = □, 5.4 ÷ 6 = □이고, 나누어지는 수가 54에서 5.4로 □배가 되면 몫도 □배가 됩니다. '
             '□ 안에 알맞은 수를 차례대로 써 보세요.'),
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
        id='S3_초등_6_002802',
        title='나눗셈의 몫과 배 관계',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002802', 'problem_type': 'short_answer', 'metadata': {'title': '나눗셈의 몫과 배 관계', 'tags': [], 'question': '□ 안에 알맞은 수를 써넣으세요. 54 ÷ 6 = □, 5.4 ÷ 6 = □이고, 나누어지는 수가 54에서 5.4로 □배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '□ 안에 알맞은 수를 써넣으세요. 54 ÷ 6 = □, 5.4 ÷ 6 = □이고, 나누어지는 수가 54에서 5.4로 □배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '□ 안에 알맞은 수를 써넣으세요. 54 ÷ 6 = □, 5.4 ÷ 6 = □이고, 나누어지는 수가 54에서 5.4로 □배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '9, 0.9, 1/10, 1/10', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '54 ÷ 6 = 9이고, 5.4는 54의 1/10배이므로 5.4 ÷ 6 = 0.9입니다. 나누는 수가 같을 때 나누어지는 수가 1/10배가 되면 몫도 1/10배가 됩니다.'}, 'prompt': '□ 안에 알맞은 수를 써넣으세요. 54 ÷ 6 = □, 5.4 ÷ 6 = □이고, 나누어지는 수가 54에서 5.4로 □배가 되면 몫도 □배가 됩니다. □ 안에 알맞은 수를 차례대로 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002802', 'problem_type': 'short_answer', 'inputs': {'target_label': '나눗셈의 몫과 배 관계', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '9, 0.9, 1/10, 1/10', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '54 ÷ 6 = 9이고, 5.4는 54의 1/10배이므로 5.4 ÷ 6 = 0.9입니다. 나누는 수가 같을 때 나누어지는 수가 1/10배가 되면 몫도 1/10배가 됩니다.'}}
