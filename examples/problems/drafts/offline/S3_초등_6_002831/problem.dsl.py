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
            text='그림을 보고 전체에 대한 색칠한 부분의 비율을 백분율로 나타내어 보세요. 큰 삼각형을 크기가 같은 작은 삼각형 4개로 나누었을 때 3개를 색칠했습니다.',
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
        id='S3_초등_6_002831',
        title='색칠한 부분의 비율을 백분율로',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002831', 'problem_type': 'short_answer', 'metadata': {'title': '색칠한 부분의 비율을 백분율로', 'tags': [], 'question': '그림을 보고 전체에 대한 색칠한 부분의 비율을 백분율로 나타내어 보세요. 큰 삼각형을 크기가 같은 작은 삼각형 4개로 나누었을 때 3개를 색칠했습니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '그림을 보고 전체에 대한 색칠한 부분의 비율을 백분율로 나타내어 보세요. 큰 삼각형을 크기가 같은 작은 삼각형 4개로 나누었을 때 3개를 색칠했습니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '그림을 보고 전체에 대한 색칠한 부분의 비율을 백분율로 나타내어 보세요. 큰 삼각형을 크기가 같은 작은 삼각형 4개로 나누었을 때 3개를 색칠했습니다.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '75', 'unit': '%', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '전체에 대한 색칠한 부분의 비율이 3/4이므로 3/4 × 100 = 75(%)입니다.'}, 'prompt': '그림을 보고 전체에 대한 색칠한 부분의 비율을 백분율로 나타내어 보세요. 큰 삼각형을 크기가 같은 작은 삼각형 4개로 나누었을 때 3개를 색칠했습니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002831', 'problem_type': 'short_answer', 'inputs': {'target_label': '색칠한 부분의 비율을 백분율로', 'unit': '%'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '75', 'unit': '%', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '전체에 대한 색칠한 부분의 비율이 3/4이므로 3/4 × 100 = 75(%)입니다.'}}
