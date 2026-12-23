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
            text=('태오와 다희의 대화를 읽고 □ 안에 알맞은 수를 써넣으세요. 태오: 리본 84.8 cm를 내 명에게 똑같이 나누어 주려면 한 명에게 몇 cm를 주어야 '
             '할까? 다희: 84.8 cm = □ mm야. □ ÷ 4 = □이므로 한 명에게 줄 리본은 □ mm. 즉 □ cm야.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=194.0,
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
        id='S3_초등_6_002795',
        title='리본 나누어 주기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002795', 'problem_type': 'short_answer', 'metadata': {'title': '리본 나누어 주기', 'tags': [], 'question': '태오와 다희의 대화를 읽고 □ 안에 알맞은 수를 써넣으세요. 태오: 리본 84.8 cm를 내 명에게 똑같이 나누어 주려면 한 명에게 몇 cm를 주어야 할까? 다희: 84.8 cm = □ mm야. □ ÷ 4 = □이므로 한 명에게 줄 리본은 □ mm. 즉 □ cm야.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '태오와 다희의 대화를 읽고 □ 안에 알맞은 수를 써넣으세요. 태오: 리본 84.8 cm를 내 명에게 똑같이 나누어 주려면 한 명에게 몇 cm를 주어야 할까? 다희: 84.8 cm = □ mm야. □ ÷ 4 = □이므로 한 명에게 줄 리본은 □ mm. 즉 □ cm야.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '태오와 다희의 대화를 읽고 □ 안에 알맞은 수를 써넣으세요. 태오: 리본 84.8 cm를 내 명에게 똑같이 나누어 주려면 한 명에게 몇 cm를 주어야 할까? 다희: 84.8 cm = □ mm야. □ ÷ 4 = □이므로 한 명에게 줄 리본은 □ mm. 즉 □ cm야.', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '848, 848, 212, 212, 21.2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '84.8 cm = 848 mm이고 848 ÷ 4 = 212이므로 한 명에게 줄 리본은 212 mm, 즉 21.2 cm입니다.'}, 'prompt': '태오와 다희의 대화를 읽고 □ 안에 알맞은 수를 써넣으세요. 태오: 리본 84.8 cm를 내 명에게 똑같이 나누어 주려면 한 명에게 몇 cm를 주어야 할까? 다희: 84.8 cm = □ mm야. □ ÷ 4 = □이므로 한 명에게 줄 리본은 □ mm. 즉 □ cm야.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002795', 'problem_type': 'short_answer', 'inputs': {'target_label': '리본 나누어 주기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '848, 848, 212, 212, 21.2', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '84.8 cm = 848 mm이고 848 ÷ 4 = 212이므로 한 명에게 줄 리본은 212 mm, 즉 21.2 cm입니다.'}}
