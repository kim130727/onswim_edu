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
            text='2.6 ÷ 2를 계산하는 방법입니다. 2 ÷ 2 = □, 0.6 ÷ 2 = □, 2.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 차례대로 써 보세요.',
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
        id='S3_초등_6_002791',
        title='2.6 ÷ 2 계산하기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002791', 'problem_type': 'short_answer', 'metadata': {'title': '2.6 ÷ 2 계산하기', 'tags': [], 'question': '2.6 ÷ 2를 계산하는 방법입니다. 2 ÷ 2 = □, 0.6 ÷ 2 = □, 2.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 차례대로 써 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '2.6 ÷ 2를 계산하는 방법입니다. 2 ÷ 2 = □, 0.6 ÷ 2 = □, 2.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 차례대로 써 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '2.6 ÷ 2를 계산하는 방법입니다. 2 ÷ 2 = □, 0.6 ÷ 2 = □, 2.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 차례대로 써 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '1, 0.3, 1.3', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '2를 2로 나누면 1이고, 0.6을 2로 나누면 0.3입니다. 따라서 2.6 ÷ 2 = 1 + 0.3 = 1.3입니다.'}, 'prompt': '2.6 ÷ 2를 계산하는 방법입니다. 2 ÷ 2 = □, 0.6 ÷ 2 = □, 2.6 ÷ 2 = □일 때, □ 안에 알맞은 수를 차례대로 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002791', 'problem_type': 'short_answer', 'inputs': {'target_label': '2.6 ÷ 2 계산하기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '1, 0.3, 1.3', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '2를 2로 나누면 1이고, 0.6을 2로 나누면 0.3입니다. 따라서 2.6 ÷ 2 = 1 + 0.3 = 1.3입니다.'}}
