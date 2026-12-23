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
            text=('수소를 연료로 하는 두 자동차가 있습니다. 가 자동차는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나 자동차는 수소 연료 4 kg으로 380 '
             'km를 갈 수 있습니다. 두 자동차의 연료의 양에 대한 주행 거리의 비율을 각각 구해 보세요.'),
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
        id='S3_초등_6_002827',
        title='연료의 양에 대한 주행 거리의 비율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002827', 'problem_type': 'short_answer', 'metadata': {'title': '연료의 양에 대한 주행 거리의 비율', 'tags': [], 'question': '수소를 연료로 하는 두 자동차가 있습니다. 가 자동차는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나 자동차는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 두 자동차의 연료의 양에 대한 주행 거리의 비율을 각각 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '수소를 연료로 하는 두 자동차가 있습니다. 가 자동차는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나 자동차는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 두 자동차의 연료의 양에 대한 주행 거리의 비율을 각각 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '수소를 연료로 하는 두 자동차가 있습니다. 가 자동차는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나 자동차는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 두 자동차의 연료의 양에 대한 주행 거리의 비율을 각각 구해 보세요.', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '가: 92, 나: 95', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '가 자동차: 460/5 = 92, 나 자동차: 380/4 = 95입니다.'}, 'prompt': '수소를 연료로 하는 두 자동차가 있습니다. 가 자동차는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나 자동차는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 두 자동차의 연료의 양에 대한 주행 거리의 비율을 각각 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002827', 'problem_type': 'short_answer', 'inputs': {'target_label': '연료의 양에 대한 주행 거리의 비율', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '가: 92, 나: 95', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '가 자동차: 460/5 = 92, 나 자동차: 380/4 = 95입니다.'}}
