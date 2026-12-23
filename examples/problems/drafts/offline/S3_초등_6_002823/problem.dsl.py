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
            text=('비교하는 양과 기준량을 찾아 쓰고 비율을 구해 보세요. 1 : 3, 7에 대한 2의 비, 20의 50에 대한 비에 대하여 각각 비교하는 양, 기준량, '
             '비율을 차례대로 구하세요.'),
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
        id='S3_초등_6_002823',
        title='비교하는 양과 기준량, 비율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002823', 'problem_type': 'short_answer', 'metadata': {'title': '비교하는 양과 기준량, 비율', 'tags': [], 'question': '비교하는 양과 기준량을 찾아 쓰고 비율을 구해 보세요. 1 : 3, 7에 대한 2의 비, 20의 50에 대한 비에 대하여 각각 비교하는 양, 기준량, 비율을 차례대로 구하세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '비교하는 양과 기준량을 찾아 쓰고 비율을 구해 보세요. 1 : 3, 7에 대한 2의 비, 20의 50에 대한 비에 대하여 각각 비교하는 양, 기준량, 비율을 차례대로 구하세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '비교하는 양과 기준량을 찾아 쓰고 비율을 구해 보세요. 1 : 3, 7에 대한 2의 비, 20의 50에 대한 비에 대하여 각각 비교하는 양, 기준량, 비율을 차례대로 구하세요.', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '비교하는 양 1, 기준량 3, 비율 1/3 / 비교하는 양 2, 기준량 7, 비율 2/7 / 비교하는 양 20, 기준량 50, 비율 20/50', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '1 : 3에서 기호 :의 왼쪽에 있는 1이 비교하는 양, 오른쪽에 있는 3이 기준량이므로 비율은 1/3입니다. 7에 대한 2의 비는 2 : 7이므로 비교하는 양은 2, 기준량은 7, 비율은 2/7입니다. 20의 50에 대한 비는 20 : 50이므로 비교하는 양은 20, 기준량은 50, 비율은 20/50(2/5=0.4)입니다.'}, 'prompt': '비교하는 양과 기준량을 찾아 쓰고 비율을 구해 보세요. 1 : 3, 7에 대한 2의 비, 20의 50에 대한 비에 대하여 각각 비교하는 양, 기준량, 비율을 차례대로 구하세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002823', 'problem_type': 'short_answer', 'inputs': {'target_label': '비교하는 양과 기준량, 비율', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '비교하는 양 1, 기준량 3, 비율 1/3 / 비교하는 양 2, 기준량 7, 비율 2/7 / 비교하는 양 20, 기준량 50, 비율 20/50', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '1 : 3에서 기호 :의 왼쪽에 있는 1이 비교하는 양, 오른쪽에 있는 3이 기준량이므로 비율은 1/3입니다. 7에 대한 2의 비는 2 : 7이므로 비교하는 양은 2, 기준량은 7, 비율은 2/7입니다. 20의 50에 대한 비는 20 : 50이므로 비교하는 양은 20, 기준량은 50, 비율은 20/50(2/5=0.4)입니다.'}}
