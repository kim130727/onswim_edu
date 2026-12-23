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
            text='길이가 30 m인 산책로의 한쪽에 나무 9그루를 그림과 같이 같은 간격으로 심으려고 합니다. 나무 사이의 간격을 몇 m로 해야 하는지 구해 보세요.',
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
        id='S3_초등_6_002816',
        title='나무 사이의 간격',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002816', 'problem_type': 'short_answer', 'metadata': {'title': '나무 사이의 간격', 'tags': [], 'question': '길이가 30 m인 산책로의 한쪽에 나무 9그루를 그림과 같이 같은 간격으로 심으려고 합니다. 나무 사이의 간격을 몇 m로 해야 하는지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '길이가 30 m인 산책로의 한쪽에 나무 9그루를 그림과 같이 같은 간격으로 심으려고 합니다. 나무 사이의 간격을 몇 m로 해야 하는지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '길이가 30 m인 산책로의 한쪽에 나무 9그루를 그림과 같이 같은 간격으로 심으려고 합니다. 나무 사이의 간격을 몇 m로 해야 하는지 구해 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '3.75', 'unit': 'm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '나무 9그루를 같은 간격으로 심으면 나무 사이의 간격은 9 − 1 = 8(군데)입니다. 따라서 (나무 사이의 간격) = 30 ÷ 8 = 3.75 (m)입니다.'}, 'prompt': '길이가 30 m인 산책로의 한쪽에 나무 9그루를 그림과 같이 같은 간격으로 심으려고 합니다. 나무 사이의 간격을 몇 m로 해야 하는지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002816', 'problem_type': 'short_answer', 'inputs': {'target_label': '나무 사이의 간격', 'unit': 'm'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '3.75', 'unit': 'm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '나무 9그루를 같은 간격으로 심으면 나무 사이의 간격은 9 − 1 = 8(군데)입니다. 따라서 (나무 사이의 간격) = 30 ÷ 8 = 3.75 (m)입니다.'}}
