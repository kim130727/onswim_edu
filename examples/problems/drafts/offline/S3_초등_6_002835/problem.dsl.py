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
            text='재이네 반 학급 회장 선거 결과입니다. 학급 회장으로 당선된 학생의 득표율은 몇 %인지 구해 보세요. 감채민 7표, 이재윤 12표, 정소희 5표',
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
        id='S3_초등_6_002835',
        title='학급 회장 당선자의 득표율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002835', 'problem_type': 'short_answer', 'metadata': {'title': '학급 회장 당선자의 득표율', 'tags': [], 'question': '재이네 반 학급 회장 선거 결과입니다. 학급 회장으로 당선된 학생의 득표율은 몇 %인지 구해 보세요. 감채민 7표, 이재윤 12표, 정소희 5표', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '재이네 반 학급 회장 선거 결과입니다. 학급 회장으로 당선된 학생의 득표율은 몇 %인지 구해 보세요. 감채민 7표, 이재윤 12표, 정소희 5표'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '재이네 반 학급 회장 선거 결과입니다. 학급 회장으로 당선된 학생의 득표율은 몇 %인지 구해 보세요. 감채민 7표, 이재윤 12표, 정소희 5표', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '50', 'unit': '%', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '전체 투표수는 7 + 12 + 5 = 24표이고, 학급 회장으로 당선된 학생은 12표를 얻었으므로 득표율은 12/24 × 100 = 50(%)입니다.'}, 'prompt': '재이네 반 학급 회장 선거 결과입니다. 학급 회장으로 당선된 학생의 득표율은 몇 %인지 구해 보세요. 감채민 7표, 이재윤 12표, 정소희 5표'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002835', 'problem_type': 'short_answer', 'inputs': {'target_label': '학급 회장 당선자의 득표율', 'unit': '%'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '50', 'unit': '%', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '전체 투표수는 7 + 12 + 5 = 24표이고, 학급 회장으로 당선된 학생은 12표를 얻었으므로 득표율은 12/24 × 100 = 50(%)입니다.'}}
