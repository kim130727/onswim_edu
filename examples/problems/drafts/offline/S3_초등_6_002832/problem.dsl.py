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
            text=('고속 열차의 차량별 좌석 수와 탑승객 수입니다. 좌석 수에 대한 탑승객 수의 비율을 백분율로 나타내어 보세요. 1호 차: 좌석 수 25석, 탑승객 수 '
             '21명 / 2호 차: 좌석 수 35석, 탑승객 수 28명 / 3호 차: 좌석 수 32석, 탑승객 수 24명'),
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
        id='S3_초등_6_002832',
        title='좌석 수에 대한 탑승객 수의 비율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002832', 'problem_type': 'short_answer', 'metadata': {'title': '좌석 수에 대한 탑승객 수의 비율', 'tags': [], 'question': '고속 열차의 차량별 좌석 수와 탑승객 수입니다. 좌석 수에 대한 탑승객 수의 비율을 백분율로 나타내어 보세요. 1호 차: 좌석 수 25석, 탑승객 수 21명 / 2호 차: 좌석 수 35석, 탑승객 수 28명 / 3호 차: 좌석 수 32석, 탑승객 수 24명', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '고속 열차의 차량별 좌석 수와 탑승객 수입니다. 좌석 수에 대한 탑승객 수의 비율을 백분율로 나타내어 보세요. 1호 차: 좌석 수 25석, 탑승객 수 21명 / 2호 차: 좌석 수 35석, 탑승객 수 28명 / 3호 차: 좌석 수 32석, 탑승객 수 24명'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '고속 열차의 차량별 좌석 수와 탑승객 수입니다. 좌석 수에 대한 탑승객 수의 비율을 백분율로 나타내어 보세요. 1호 차: 좌석 수 25석, 탑승객 수 21명 / 2호 차: 좌석 수 35석, 탑승객 수 28명 / 3호 차: 좌석 수 32석, 탑승객 수 24명', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '84, 80, 75', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '1호 차: 21/25 × 100 = 84(%), 2호 차: 28/35 × 100 = 80(%), 3호 차: 24/32 × 100 = 75(%)입니다.'}, 'prompt': '고속 열차의 차량별 좌석 수와 탑승객 수입니다. 좌석 수에 대한 탑승객 수의 비율을 백분율로 나타내어 보세요. 1호 차: 좌석 수 25석, 탑승객 수 21명 / 2호 차: 좌석 수 35석, 탑승객 수 28명 / 3호 차: 좌석 수 32석, 탑승객 수 24명'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002832', 'problem_type': 'short_answer', 'inputs': {'target_label': '좌석 수에 대한 탑승객 수의 비율', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '84, 80, 75', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '1호 차: 21/25 × 100 = 84(%), 2호 차: 28/35 × 100 = 80(%), 3호 차: 24/32 × 100 = 75(%)입니다.'}}
