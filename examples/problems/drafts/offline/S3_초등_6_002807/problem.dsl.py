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
            text=('예세니 가족 5명은 2.3 L짜리 우유 2병을 일주일 동안 똑같이 나누어 마셨습니다. 한 사람이 일주일 동안 마신 우유의 양은 몇 L인지 구하려고 '
             '합니다. 풀이 과정을 쓰고 답을 구해 보세요.'),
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
        id='S3_초등_6_002807',
        title='한 사람이 마신 우유의 양',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002807', 'problem_type': 'short_answer', 'metadata': {'title': '한 사람이 마신 우유의 양', 'tags': [], 'question': '예세니 가족 5명은 2.3 L짜리 우유 2병을 일주일 동안 똑같이 나누어 마셨습니다. 한 사람이 일주일 동안 마신 우유의 양은 몇 L인지 구하려고 합니다. 풀이 과정을 쓰고 답을 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '예세니 가족 5명은 2.3 L짜리 우유 2병을 일주일 동안 똑같이 나누어 마셨습니다. 한 사람이 일주일 동안 마신 우유의 양은 몇 L인지 구하려고 합니다. 풀이 과정을 쓰고 답을 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '예세니 가족 5명은 2.3 L짜리 우유 2병을 일주일 동안 똑같이 나누어 마셨습니다. 한 사람이 일주일 동안 마신 우유의 양은 몇 L인지 구하려고 합니다. 풀이 과정을 쓰고 답을 구해 보세요.', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '0.92', 'unit': 'L', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '예세니 가족이 일주일 동안 마신 우유의 양은 2.3 × 2 = 4.6 (L)입니다. 이것을 가족 5명이 똑같이 나누어 마셨으므로 한 사람이 일주일 동안 마신 우유의 양은 4.6 ÷ 5 = 0.92 (L)입니다.'}, 'prompt': '예세니 가족 5명은 2.3 L짜리 우유 2병을 일주일 동안 똑같이 나누어 마셨습니다. 한 사람이 일주일 동안 마신 우유의 양은 몇 L인지 구하려고 합니다. 풀이 과정을 쓰고 답을 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002807', 'problem_type': 'short_answer', 'inputs': {'target_label': '한 사람이 마신 우유의 양', 'unit': 'L'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '0.92', 'unit': 'L', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '예세니 가족이 일주일 동안 마신 우유의 양은 2.3 × 2 = 4.6 (L)입니다. 이것을 가족 5명이 똑같이 나누어 마셨으므로 한 사람이 일주일 동안 마신 우유의 양은 4.6 ÷ 5 = 0.92 (L)입니다.'}}
