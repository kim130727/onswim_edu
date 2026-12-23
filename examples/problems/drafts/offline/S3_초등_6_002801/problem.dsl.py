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
            text=('같은 양의 차가운 물과 따뜻한 물에 최대한 많이 설탕을 녹여 보는 실험을 하였습니다. 차가운 물에는 설탕 42 g이 녹았고, 따뜻한 물에는 설탕 '
             '92.4 g이 녹았습니다. 따뜻한 물에 녹은 설탕의 양은 차가운 물에 녹은 설탕의 양의 몇 배인지 구해 보세요.'),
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
        id='S3_초등_6_002801',
        title='녹은 설탕의 양 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002801', 'problem_type': 'short_answer', 'metadata': {'title': '녹은 설탕의 양 비교', 'tags': [], 'question': '같은 양의 차가운 물과 따뜻한 물에 최대한 많이 설탕을 녹여 보는 실험을 하였습니다. 차가운 물에는 설탕 42 g이 녹았고, 따뜻한 물에는 설탕 92.4 g이 녹았습니다. 따뜻한 물에 녹은 설탕의 양은 차가운 물에 녹은 설탕의 양의 몇 배인지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '같은 양의 차가운 물과 따뜻한 물에 최대한 많이 설탕을 녹여 보는 실험을 하였습니다. 차가운 물에는 설탕 42 g이 녹았고, 따뜻한 물에는 설탕 92.4 g이 녹았습니다. 따뜻한 물에 녹은 설탕의 양은 차가운 물에 녹은 설탕의 양의 몇 배인지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '같은 양의 차가운 물과 따뜻한 물에 최대한 많이 설탕을 녹여 보는 실험을 하였습니다. 차가운 물에는 설탕 42 g이 녹았고, 따뜻한 물에는 설탕 92.4 g이 녹았습니다. 따뜻한 물에 녹은 설탕의 양은 차가운 물에 녹은 설탕의 양의 몇 배인지 구해 보세요.', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '2.2', 'unit': '배', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '따뜻한 물에 녹은 설탕의 양이 차가운 물에 녹은 설탕의 양의 몇 배인지 구하려면 92.4 ÷ 42 = 2.2이므로 2.2배입니다.'}, 'prompt': '같은 양의 차가운 물과 따뜻한 물에 최대한 많이 설탕을 녹여 보는 실험을 하였습니다. 차가운 물에는 설탕 42 g이 녹았고, 따뜻한 물에는 설탕 92.4 g이 녹았습니다. 따뜻한 물에 녹은 설탕의 양은 차가운 물에 녹은 설탕의 양의 몇 배인지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002801', 'problem_type': 'short_answer', 'inputs': {'target_label': '녹은 설탕의 양 비교', 'unit': '배'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '2.2', 'unit': '배', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '따뜻한 물에 녹은 설탕의 양이 차가운 물에 녹은 설탕의 양의 몇 배인지 구하려면 92.4 ÷ 42 = 2.2이므로 2.2배입니다.'}}
