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
            text=('다희네 학교 텃밭에서 기르는 농작물별 밭의 넓이를 조사하여 나타낸 띠그래프입니다. 토마토를 기르는 밭의 넓이는 감자를 기르는 밭의 넓이의 몇 배인가요? '
             '토마토 30%, 상추 24%, 당근 21%, 감자 15%, 가지 10%'),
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
        id='S3_초등_6_002837',
        title='토마토 밭과 감자 밭 넓이 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002837', 'problem_type': 'short_answer', 'metadata': {'title': '토마토 밭과 감자 밭 넓이 비교', 'tags': [], 'question': '다희네 학교 텃밭에서 기르는 농작물별 밭의 넓이를 조사하여 나타낸 띠그래프입니다. 토마토를 기르는 밭의 넓이는 감자를 기르는 밭의 넓이의 몇 배인가요? 토마토 30%, 상추 24%, 당근 21%, 감자 15%, 가지 10%', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '다희네 학교 텃밭에서 기르는 농작물별 밭의 넓이를 조사하여 나타낸 띠그래프입니다. 토마토를 기르는 밭의 넓이는 감자를 기르는 밭의 넓이의 몇 배인가요? 토마토 30%, 상추 24%, 당근 21%, 감자 15%, 가지 10%'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '다희네 학교 텃밭에서 기르는 농작물별 밭의 넓이를 조사하여 나타낸 띠그래프입니다. 토마토를 기르는 밭의 넓이는 감자를 기르는 밭의 넓이의 몇 배인가요? 토마토 30%, 상추 24%, 당근 21%, 감자 15%, 가지 10%', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '2', 'unit': '배', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '토마토 밭은 30%, 감자 밭은 15%이므로 30 ÷ 15 = 2배입니다.'}, 'prompt': '다희네 학교 텃밭에서 기르는 농작물별 밭의 넓이를 조사하여 나타낸 띠그래프입니다. 토마토를 기르는 밭의 넓이는 감자를 기르는 밭의 넓이의 몇 배인가요? 토마토 30%, 상추 24%, 당근 21%, 감자 15%, 가지 10%'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002837', 'problem_type': 'short_answer', 'inputs': {'target_label': '토마토 밭과 감자 밭 넓이 비교', 'unit': '배'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '2', 'unit': '배', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '토마토 밭은 30%, 감자 밭은 15%이므로 30 ÷ 15 = 2배입니다.'}}
