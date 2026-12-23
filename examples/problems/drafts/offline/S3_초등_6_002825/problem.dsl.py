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
            text=('예지와 다희는 각각 물에 포도 원액을 섞어 포도주스를 만들었습니다. 포도주스 양에 대한 포도 원액 양의 비율을 각각 구하고, 누가 만든 포도주스가 더 '
             '진한지 알아보세요. 예지: 물에 포도 원액 50 mL를 넣어서 포도주스 200 mL를 만들었습니다. 다희: 물에 포도 원액 30 mL를 넣어서 포도주스 '
             '150 mL를 만들었습니다.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=270.0,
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
        id='S3_초등_6_002825',
        title='포도주스의 진하기 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002825', 'problem_type': 'short_answer', 'metadata': {'title': '포도주스의 진하기 비교', 'tags': [], 'question': '예지와 다희는 각각 물에 포도 원액을 섞어 포도주스를 만들었습니다. 포도주스 양에 대한 포도 원액 양의 비율을 각각 구하고, 누가 만든 포도주스가 더 진한지 알아보세요. 예지: 물에 포도 원액 50 mL를 넣어서 포도주스 200 mL를 만들었습니다. 다희: 물에 포도 원액 30 mL를 넣어서 포도주스 150 mL를 만들었습니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '예지와 다희는 각각 물에 포도 원액을 섞어 포도주스를 만들었습니다. 포도주스 양에 대한 포도 원액 양의 비율을 각각 구하고, 누가 만든 포도주스가 더 진한지 알아보세요. 예지: 물에 포도 원액 50 mL를 넣어서 포도주스 200 mL를 만들었습니다. 다희: 물에 포도 원액 30 mL를 넣어서 포도주스 150 mL를 만들었습니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '예지와 다희는 각각 물에 포도 원액을 섞어 포도주스를 만들었습니다. 포도주스 양에 대한 포도 원액 양의 비율을 각각 구하고, 누가 만든 포도주스가 더 진한지 알아보세요. 예지: 물에 포도 원액 50 mL를 넣어서 포도주스 200 mL를 만들었습니다. 다희: 물에 포도 원액 30 mL를 넣어서 포도주스 150 mL를 만들었습니다.', 'width': 852, 'height': 270}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '예지: 50/200=1/4=0.25, 다희: 30/150=1/5=0.2, 예지', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '예지: 50/200 = 1/4 = 0.25, 다희: 30/150 = 1/5 = 0.2입니다. 0.25 > 0.2이므로 예지가 만든 포도주스가 더 진합니다.'}, 'prompt': '예지와 다희는 각각 물에 포도 원액을 섞어 포도주스를 만들었습니다. 포도주스 양에 대한 포도 원액 양의 비율을 각각 구하고, 누가 만든 포도주스가 더 진한지 알아보세요. 예지: 물에 포도 원액 50 mL를 넣어서 포도주스 200 mL를 만들었습니다. 다희: 물에 포도 원액 30 mL를 넣어서 포도주스 150 mL를 만들었습니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002825', 'problem_type': 'short_answer', 'inputs': {'target_label': '포도주스의 진하기 비교', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '예지: 50/200=1/4=0.25, 다희: 30/150=1/5=0.2, 예지', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '예지: 50/200 = 1/4 = 0.25, 다희: 30/150 = 1/5 = 0.2입니다. 0.25 > 0.2이므로 예지가 만든 포도주스가 더 진합니다.'}}
