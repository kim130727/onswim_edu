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
            text='재희는 자전거를 타고 일정한 빠르기로 2시간 동안 24.64 km를 달렸습니다. 재희가 한 시간 동안 자전거를 타고 달린 거리는 몇 km인지 구해 보세요.',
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
        id='S3_초등_6_002800',
        title='한 시간 동안 달린 거리',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002800', 'problem_type': 'short_answer', 'metadata': {'title': '한 시간 동안 달린 거리', 'tags': [], 'question': '재희는 자전거를 타고 일정한 빠르기로 2시간 동안 24.64 km를 달렸습니다. 재희가 한 시간 동안 자전거를 타고 달린 거리는 몇 km인지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '재희는 자전거를 타고 일정한 빠르기로 2시간 동안 24.64 km를 달렸습니다. 재희가 한 시간 동안 자전거를 타고 달린 거리는 몇 km인지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '재희는 자전거를 타고 일정한 빠르기로 2시간 동안 24.64 km를 달렸습니다. 재희가 한 시간 동안 자전거를 타고 달린 거리는 몇 km인지 구해 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '12.32', 'unit': 'km', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '한 시간 동안 자전거를 타고 달린 거리는 2시간 동안 달린 거리를 2로 나눈 값이므로 24.64 ÷ 2 = 12.32 (km)입니다.'}, 'prompt': '재희는 자전거를 타고 일정한 빠르기로 2시간 동안 24.64 km를 달렸습니다. 재희가 한 시간 동안 자전거를 타고 달린 거리는 몇 km인지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002800', 'problem_type': 'short_answer', 'inputs': {'target_label': '한 시간 동안 달린 거리', 'unit': 'km'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '12.32', 'unit': 'km', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '한 시간 동안 자전거를 타고 달린 거리는 2시간 동안 달린 거리를 2로 나눈 값이므로 24.64 ÷ 2 = 12.32 (km)입니다.'}}
