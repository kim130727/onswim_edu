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
            text=('은색 철사 4 m의 무게는 0.1 kg이고 금색 철사 5 m의 무게는 0.12 kg입니다. 두 철사 1 m의 무게를 비교하여 어느 철사가 얼마나 더 '
             '무거운지 구해 보세요.'),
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
        id='S3_초등_6_002811',
        title='두 철사 1 m의 무게 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002811', 'problem_type': 'short_answer', 'metadata': {'title': '두 철사 1 m의 무게 비교', 'tags': [], 'question': '은색 철사 4 m의 무게는 0.1 kg이고 금색 철사 5 m의 무게는 0.12 kg입니다. 두 철사 1 m의 무게를 비교하여 어느 철사가 얼마나 더 무거운지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '은색 철사 4 m의 무게는 0.1 kg이고 금색 철사 5 m의 무게는 0.12 kg입니다. 두 철사 1 m의 무게를 비교하여 어느 철사가 얼마나 더 무거운지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '은색 철사 4 m의 무게는 0.1 kg이고 금색 철사 5 m의 무게는 0.12 kg입니다. 두 철사 1 m의 무게를 비교하여 어느 철사가 얼마나 더 무거운지 구해 보세요.', 'width': 852, 'height': 156}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '은색 철사가 0.001 kg 더 무겁습니다', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '은색 철사 1 m의 무게는 0.1 ÷ 4 = 0.025 (kg)이고, 금색 철사 1 m의 무게는 0.12 ÷ 5 = 0.024 (kg)입니다. 따라서 은색 철사가 0.025 − 0.024 = 0.001 (kg) 더 무겁습니다.'}, 'prompt': '은색 철사 4 m의 무게는 0.1 kg이고 금색 철사 5 m의 무게는 0.12 kg입니다. 두 철사 1 m의 무게를 비교하여 어느 철사가 얼마나 더 무거운지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002811', 'problem_type': 'short_answer', 'inputs': {'target_label': '두 철사 1 m의 무게 비교', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '은색 철사가 0.001 kg 더 무겁습니다', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '은색 철사 1 m의 무게는 0.1 ÷ 4 = 0.025 (kg)이고, 금색 철사 1 m의 무게는 0.12 ÷ 5 = 0.024 (kg)입니다. 따라서 은색 철사가 0.025 − 0.024 = 0.001 (kg) 더 무겁습니다.'}}
