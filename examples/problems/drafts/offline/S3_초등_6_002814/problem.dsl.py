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
            text='나눗셈의 몫이 큰 것부터 차례대로 기호를 써 보세요. ㉠ 7 ÷ 4, ㉡ 12 ÷ 8, ㉢ 24 ÷ 15, ㉣ 45 ÷ 25',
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
        id='S3_초등_6_002814',
        title='나눗셈의 몫이 큰 것부터 차례대로',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002814', 'problem_type': 'short_answer', 'metadata': {'title': '나눗셈의 몫이 큰 것부터 차례대로', 'tags': [], 'question': '나눗셈의 몫이 큰 것부터 차례대로 기호를 써 보세요. ㉠ 7 ÷ 4, ㉡ 12 ÷ 8, ㉢ 24 ÷ 15, ㉣ 45 ÷ 25', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '나눗셈의 몫이 큰 것부터 차례대로 기호를 써 보세요. ㉠ 7 ÷ 4, ㉡ 12 ÷ 8, ㉢ 24 ÷ 15, ㉣ 45 ÷ 25'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '나눗셈의 몫이 큰 것부터 차례대로 기호를 써 보세요. ㉠ 7 ÷ 4, ㉡ 12 ÷ 8, ㉢ 24 ÷ 15, ㉣ 45 ÷ 25', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '㉣, ㉠, ㉢, ㉡', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '7 ÷ 4 = 1.75, 12 ÷ 8 = 1.5, 24 ÷ 15 = 1.6, 45 ÷ 25 = 1.8입니다. 따라서 1.8 > 1.75 > 1.6 > 1.5이므로 몫이 큰 것부터 차례대로 기호를 쓰면 ㉣, ㉠, ㉢, ㉡입니다.'}, 'prompt': '나눗셈의 몫이 큰 것부터 차례대로 기호를 써 보세요. ㉠ 7 ÷ 4, ㉡ 12 ÷ 8, ㉢ 24 ÷ 15, ㉣ 45 ÷ 25'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002814', 'problem_type': 'short_answer', 'inputs': {'target_label': '나눗셈의 몫이 큰 것부터 차례대로', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '㉣, ㉠, ㉢, ㉡', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '7 ÷ 4 = 1.75, 12 ÷ 8 = 1.5, 24 ÷ 15 = 1.6, 45 ÷ 25 = 1.8입니다. 따라서 1.8 > 1.75 > 1.6 > 1.5이므로 몫이 큰 것부터 차례대로 기호를 쓰면 ㉣, ㉠, ㉢, ㉡입니다.'}}
