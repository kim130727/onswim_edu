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
            text='□/6 < 4 2/3 ÷ 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.',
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
        id='S3_초등_6_002780',
        title='□ 안에 들어갈 수 있는 자연수',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002780', 'problem_type': 'short_answer', 'metadata': {'title': '□ 안에 들어갈 수 있는 자연수', 'tags': [], 'question': '□/6 < 4 2/3 ÷ 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '□/6 < 4 2/3 ÷ 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '□/6 < 4 2/3 ÷ 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '1, 2, 3, 4, 5, 6', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '4 2/3 ÷ 4 = 14/3 × 1/4 = 7/6이므로 □/6 < 7/6에서 □ < 7입니다. 따라서 □ 안에 들어갈 수 있는 자연수는 1, 2, 3, 4, 5, 6입니다.'}, 'prompt': '□/6 < 4 2/3 ÷ 4일 때, □ 안에 들어갈 수 있는 자연수를 모두 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002780', 'problem_type': 'short_answer', 'inputs': {'target_label': '□ 안에 들어갈 수 있는 자연수', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '1, 2, 3, 4, 5, 6', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '4 2/3 ÷ 4 = 14/3 × 1/4 = 7/6이므로 □/6 < 7/6에서 □ < 7입니다. 따라서 □ 안에 들어갈 수 있는 자연수는 1, 2, 3, 4, 5, 6입니다.'}}
