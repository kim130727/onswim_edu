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
            text=('수소 연료로 가는 두 자동차 가와 나가 있습니다. 가는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나는 수소 연료 4 kg으로 380 km를 '
             '갈 수 있습니다. 연료를 아끼려면 어느 자동차를 사야 할까요?'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=156.0,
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
        id='S3_초등_6_002828',
        title='연료를 아끼는 자동차 선택',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002828', 'problem_type': 'short_answer', 'metadata': {'title': '연료를 아끼는 자동차 선택', 'tags': [], 'question': '수소 연료로 가는 두 자동차 가와 나가 있습니다. 가는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 연료를 아끼려면 어느 자동차를 사야 할까요?', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '수소 연료로 가는 두 자동차 가와 나가 있습니다. 가는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 연료를 아끼려면 어느 자동차를 사야 할까요?'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '수소 연료로 가는 두 자동차 가와 나가 있습니다. 가는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 연료를 아끼려면 어느 자동차를 사야 할까요?', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '나', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '가 자동차의 연료의 양에 대한 주행 거리의 비율은 460/5 = 92이고, 나 자동차는 380/4 = 95입니다. 비율이 더 높은 나 자동차를 사는 것이 연료를 아낄 수 있습니다.'}, 'prompt': '수소 연료로 가는 두 자동차 가와 나가 있습니다. 가는 수소 연료 5 kg으로 460 km를 갈 수 있고, 나는 수소 연료 4 kg으로 380 km를 갈 수 있습니다. 연료를 아끼려면 어느 자동차를 사야 할까요?'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002828', 'problem_type': 'short_answer', 'inputs': {'target_label': '연료를 아끼는 자동차 선택', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '나', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '가 자동차의 연료의 양에 대한 주행 거리의 비율은 460/5 = 92이고, 나 자동차는 380/4 = 95입니다. 비율이 더 높은 나 자동차를 사는 것이 연료를 아낄 수 있습니다.'}}
