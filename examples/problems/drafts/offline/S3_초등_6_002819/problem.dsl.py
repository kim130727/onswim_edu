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
            text='전체에 대한 색칠한 부분의 비를 써 보세요. 직사각형을 12칸으로 나눈 것 중 5칸을 색칠했습니다.',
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
        id='S3_초등_6_002819',
        title='전체에 대한 색칠한 부분의 비',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002819', 'problem_type': 'short_answer', 'metadata': {'title': '전체에 대한 색칠한 부분의 비', 'tags': [], 'question': '전체에 대한 색칠한 부분의 비를 써 보세요. 직사각형을 12칸으로 나눈 것 중 5칸을 색칠했습니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '전체에 대한 색칠한 부분의 비를 써 보세요. 직사각형을 12칸으로 나눈 것 중 5칸을 색칠했습니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '전체에 대한 색칠한 부분의 비를 써 보세요. 직사각형을 12칸으로 나눈 것 중 5칸을 색칠했습니다.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '5 : 12', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '색칠한 부분은 전체 12칸 중 5칸이므로 전체에 대한 색칠한 부분의 비는 5 : 12입니다.'}, 'prompt': '전체에 대한 색칠한 부분의 비를 써 보세요. 직사각형을 12칸으로 나눈 것 중 5칸을 색칠했습니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002819', 'problem_type': 'short_answer', 'inputs': {'target_label': '전체에 대한 색칠한 부분의 비', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '5 : 12', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '색칠한 부분은 전체 12칸 중 5칸이므로 전체에 대한 색칠한 부분의 비는 5 : 12입니다.'}}
