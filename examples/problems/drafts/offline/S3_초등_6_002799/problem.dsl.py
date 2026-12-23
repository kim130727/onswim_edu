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
            text='두 나눗셈의 몫의 차를 구해 보세요. 6.82 ÷ 2와 3.69 ÷ 3의 몫의 차를 구하세요.',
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
        id='S3_초등_6_002799',
        title='두 나눗셈의 몫의 차',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002799', 'problem_type': 'short_answer', 'metadata': {'title': '두 나눗셈의 몫의 차', 'tags': [], 'question': '두 나눗셈의 몫의 차를 구해 보세요. 6.82 ÷ 2와 3.69 ÷ 3의 몫의 차를 구하세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '두 나눗셈의 몫의 차를 구해 보세요. 6.82 ÷ 2와 3.69 ÷ 3의 몫의 차를 구하세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '두 나눗셈의 몫의 차를 구해 보세요. 6.82 ÷ 2와 3.69 ÷ 3의 몫의 차를 구하세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '2.18', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '6.82 ÷ 2 = 3.41이고 3.69 ÷ 3 = 1.23이므로 두 나눗셈의 몫의 차는 3.41 − 1.23 = 2.18입니다.'}, 'prompt': '두 나눗셈의 몫의 차를 구해 보세요. 6.82 ÷ 2와 3.69 ÷ 3의 몫의 차를 구하세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002799', 'problem_type': 'short_answer', 'inputs': {'target_label': '두 나눗셈의 몫의 차', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '2.18', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '6.82 ÷ 2 = 3.41이고 3.69 ÷ 3 = 1.23이므로 두 나눗셈의 몫의 차는 3.41 − 1.23 = 2.18입니다.'}}
