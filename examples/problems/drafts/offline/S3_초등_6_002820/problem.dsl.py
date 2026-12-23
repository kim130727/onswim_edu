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
            text='카레 가루 1컵에 물 7컵을 넣어 카레를 만들었습니다. 카레 가루의 양에 대한 물의 양의 비를 구해 보세요.',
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
        id='S3_초등_6_002820',
        title='카레 가루의 양에 대한 물의 양의 비',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002820', 'problem_type': 'short_answer', 'metadata': {'title': '카레 가루의 양에 대한 물의 양의 비', 'tags': [], 'question': '카레 가루 1컵에 물 7컵을 넣어 카레를 만들었습니다. 카레 가루의 양에 대한 물의 양의 비를 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '카레 가루 1컵에 물 7컵을 넣어 카레를 만들었습니다. 카레 가루의 양에 대한 물의 양의 비를 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '카레 가루 1컵에 물 7컵을 넣어 카레를 만들었습니다. 카레 가루의 양에 대한 물의 양의 비를 구해 보세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '7 : 1', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '카레 가루의 양이 기준량이고 물의 양이 비교하는 양이므로 물의 양을 기호 :의 왼쪽에, 카레 가루의 양을 기호 :의 오른쪽에 써야 합니다. 따라서 카레 가루의 양에 대한 물의 양의 비는 7 : 1입니다.'}, 'prompt': '카레 가루 1컵에 물 7컵을 넣어 카레를 만들었습니다. 카레 가루의 양에 대한 물의 양의 비를 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002820', 'problem_type': 'short_answer', 'inputs': {'target_label': '카레 가루의 양에 대한 물의 양의 비', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '7 : 1', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '카레 가루의 양이 기준량이고 물의 양이 비교하는 양이므로 물의 양을 기호 :의 왼쪽에, 카레 가루의 양을 기호 :의 오른쪽에 써야 합니다. 따라서 카레 가루의 양에 대한 물의 양의 비는 7 : 1입니다.'}}
