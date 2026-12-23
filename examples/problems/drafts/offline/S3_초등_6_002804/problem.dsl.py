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
            text='그림을 보고 사과 한 개의 평균 무게를 구해 보세요. 사과 8개를 담은 상자의 무게는 3.24 kg이고 빈 상자의 무게는 0.2 kg입니다.',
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
        id='S3_초등_6_002804',
        title='사과 한 개의 평균 무게',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002804', 'problem_type': 'short_answer', 'metadata': {'title': '사과 한 개의 평균 무게', 'tags': [], 'question': '그림을 보고 사과 한 개의 평균 무게를 구해 보세요. 사과 8개를 담은 상자의 무게는 3.24 kg이고 빈 상자의 무게는 0.2 kg입니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '그림을 보고 사과 한 개의 평균 무게를 구해 보세요. 사과 8개를 담은 상자의 무게는 3.24 kg이고 빈 상자의 무게는 0.2 kg입니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '그림을 보고 사과 한 개의 평균 무게를 구해 보세요. 사과 8개를 담은 상자의 무게는 3.24 kg이고 빈 상자의 무게는 0.2 kg입니다.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '0.38', 'unit': 'kg', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '사과 8개의 무게는 3.24 − 0.2 = 3.04 (kg)이므로 사과 한 개의 평균 무게는 3.04 ÷ 8 = 0.38 (kg)입니다.'}, 'prompt': '그림을 보고 사과 한 개의 평균 무게를 구해 보세요. 사과 8개를 담은 상자의 무게는 3.24 kg이고 빈 상자의 무게는 0.2 kg입니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002804', 'problem_type': 'short_answer', 'inputs': {'target_label': '사과 한 개의 평균 무게', 'unit': 'kg'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '0.38', 'unit': 'kg', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '사과 8개의 무게는 3.24 − 0.2 = 3.04 (kg)이므로 사과 한 개의 평균 무게는 3.04 ÷ 8 = 0.38 (kg)입니다.'}}
