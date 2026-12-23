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
            text='둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.',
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
        id='S3_초등_6_002794',
        title='마름모의 한 변의 길이',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002794', 'problem_type': 'short_answer', 'metadata': {'title': '마름모의 한 변의 길이', 'tags': [], 'question': '둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '12.1', 'unit': 'cm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '마름모는 네 변의 길이가 모두 같으므로 (한 변의 길이) = 48.4 ÷ 4 = 12.1 (cm)입니다.'}, 'prompt': '둘레가 48.4 cm인 마름모의 한 변의 길이는 몇 cm인지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002794', 'problem_type': 'short_answer', 'inputs': {'target_label': '마름모의 한 변의 길이', 'unit': 'cm'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '12.1', 'unit': 'cm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '마름모는 네 변의 길이가 모두 같으므로 (한 변의 길이) = 48.4 ÷ 4 = 12.1 (cm)입니다.'}}
