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
            text=('예지네 반 학생들이 놀이동산에서 타고 싶어 하는 놀이 기구를 조사하여 나타낸 표입니다. 놀이 기구별 학생 수의 백분율을 구하여 표를 완성해 보세요. '
             '롤러코스터 10명(40%), 바이킹 7명, 회전목마 6명, 범퍼카 2명(8%), 합계 25명'),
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
        id='S3_초등_6_002838',
        title='놀이 기구별 학생 수의 백분율',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002838', 'problem_type': 'short_answer', 'metadata': {'title': '놀이 기구별 학생 수의 백분율', 'tags': [], 'question': '예지네 반 학생들이 놀이동산에서 타고 싶어 하는 놀이 기구를 조사하여 나타낸 표입니다. 놀이 기구별 학생 수의 백분율을 구하여 표를 완성해 보세요. 롤러코스터 10명(40%), 바이킹 7명, 회전목마 6명, 범퍼카 2명(8%), 합계 25명', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '예지네 반 학생들이 놀이동산에서 타고 싶어 하는 놀이 기구를 조사하여 나타낸 표입니다. 놀이 기구별 학생 수의 백분율을 구하여 표를 완성해 보세요. 롤러코스터 10명(40%), 바이킹 7명, 회전목마 6명, 범퍼카 2명(8%), 합계 25명'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '예지네 반 학생들이 놀이동산에서 타고 싶어 하는 놀이 기구를 조사하여 나타낸 표입니다. 놀이 기구별 학생 수의 백분율을 구하여 표를 완성해 보세요. 롤러코스터 10명(40%), 바이킹 7명, 회전목마 6명, 범퍼카 2명(8%), 합계 25명', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '28, 24, 100', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '바이킹: 7/25 × 100 = 28(%), 회전목마: 6/25 × 100 = 24(%), 합계: 100%입니다.'}, 'prompt': '예지네 반 학생들이 놀이동산에서 타고 싶어 하는 놀이 기구를 조사하여 나타낸 표입니다. 놀이 기구별 학생 수의 백분율을 구하여 표를 완성해 보세요. 롤러코스터 10명(40%), 바이킹 7명, 회전목마 6명, 범퍼카 2명(8%), 합계 25명'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002838', 'problem_type': 'short_answer', 'inputs': {'target_label': '놀이 기구별 학생 수의 백분율', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '28, 24, 100', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '바이킹: 7/25 × 100 = 28(%), 회전목마: 6/25 × 100 = 24(%), 합계: 100%입니다.'}}
