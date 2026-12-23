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
            text=('두 마을의 넓이에 대한 인구의 비율을 각각 구하여 시우네 가족이 이사 갈 예정인 마을이 어디인지 알아보세요. 행복 마을은 인구가 840명, 넓이가 5 '
             'km²이고, 사랑 마을은 인구가 1200명, 넓이가 8 km²입니다.'),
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
        id='S3_초등_6_002826',
        title='두 마을의 넓이에 대한 인구의 비율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002826', 'problem_type': 'short_answer', 'metadata': {'title': '두 마을의 넓이에 대한 인구의 비율', 'tags': [], 'question': '두 마을의 넓이에 대한 인구의 비율을 각각 구하여 시우네 가족이 이사 갈 예정인 마을이 어디인지 알아보세요. 행복 마을은 인구가 840명, 넓이가 5 km²이고, 사랑 마을은 인구가 1200명, 넓이가 8 km²입니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '두 마을의 넓이에 대한 인구의 비율을 각각 구하여 시우네 가족이 이사 갈 예정인 마을이 어디인지 알아보세요. 행복 마을은 인구가 840명, 넓이가 5 km²이고, 사랑 마을은 인구가 1200명, 넓이가 8 km²입니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '두 마을의 넓이에 대한 인구의 비율을 각각 구하여 시우네 가족이 이사 갈 예정인 마을이 어디인지 알아보세요. 행복 마을은 인구가 840명, 넓이가 5 km²이고, 사랑 마을은 인구가 1200명, 넓이가 8 km²입니다.', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '행복 마을: 168, 사랑 마을: 150, 사랑', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '행복 마을의 넓이에 대한 인구의 비율은 840/5 = 168이고, 사랑 마을의 넓이에 대한 인구의 비율은 1200/8 = 150입니다. 넓이에 대한 인구의 비율이 낮은 마을일수록 인구가 덜 밀집한 곳이므로 사랑 마을입니다.'}, 'prompt': '두 마을의 넓이에 대한 인구의 비율을 각각 구하여 시우네 가족이 이사 갈 예정인 마을이 어디인지 알아보세요. 행복 마을은 인구가 840명, 넓이가 5 km²이고, 사랑 마을은 인구가 1200명, 넓이가 8 km²입니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002826', 'problem_type': 'short_answer', 'inputs': {'target_label': '두 마을의 넓이에 대한 인구의 비율', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '행복 마을: 168, 사랑 마을: 150, 사랑', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '행복 마을의 넓이에 대한 인구의 비율은 840/5 = 168이고, 사랑 마을의 넓이에 대한 인구의 비율은 1200/8 = 150입니다. 넓이에 대한 인구의 비율이 낮은 마을일수록 인구가 덜 밀집한 곳이므로 사랑 마을입니다.'}}
