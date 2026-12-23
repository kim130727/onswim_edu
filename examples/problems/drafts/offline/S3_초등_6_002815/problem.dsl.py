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
            text='한 변의 길이가 15 cm인 정사각형 모양의 색종이가 있습니다. 이 색종이를 다음과 같이 두 번 접었을 때 생기는 작은 정사각형의 넓이를 구해 보세요.',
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
        id='S3_초등_6_002815',
        title='색종이를 두 번 접은 작은 정사각형의 넓이',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002815', 'problem_type': 'short_answer', 'metadata': {'title': '색종이를 두 번 접은 작은 정사각형의 넓이', 'tags': [], 'question': '한 변의 길이가 15 cm인 정사각형 모양의 색종이가 있습니다. 이 색종이를 다음과 같이 두 번 접었을 때 생기는 작은 정사각형의 넓이를 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '한 변의 길이가 15 cm인 정사각형 모양의 색종이가 있습니다. 이 색종이를 다음과 같이 두 번 접었을 때 생기는 작은 정사각형의 넓이를 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '한 변의 길이가 15 cm인 정사각형 모양의 색종이가 있습니다. 이 색종이를 다음과 같이 두 번 접었을 때 생기는 작은 정사각형의 넓이를 구해 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '56.25', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '큰 정사각형의 넓이는 15 × 15 = 225 (cm²)입니다. 두 번 접어 4등분하면 작은 정사각형의 넓이는 225 ÷ 4 = 56.25 (cm²)입니다.'}, 'prompt': '한 변의 길이가 15 cm인 정사각형 모양의 색종이가 있습니다. 이 색종이를 다음과 같이 두 번 접었을 때 생기는 작은 정사각형의 넓이를 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002815', 'problem_type': 'short_answer', 'inputs': {'target_label': '색종이를 두 번 접은 작은 정사각형의 넓이', 'unit': 'cm²'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '56.25', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '큰 정사각형의 넓이는 15 × 15 = 225 (cm²)입니다. 두 번 접어 4등분하면 작은 정사각형의 넓이는 225 ÷ 4 = 56.25 (cm²)입니다.'}}
