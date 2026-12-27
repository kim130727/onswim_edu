from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=360,
        coordinate_mode='logical',
    )
    regions = (
        Region(
            id='region.stem',
            role='stem',
            flow='vertical',
            slot_ids=('slot.question',),
        ),
        Region(
            id='region.diagram',
            role='diagram',
            flow='absolute',
            slot_ids=('ineq.t0.bar',
             'ineq.t2.bar',
             'ineq.t0.den',
             'ineq.t1',
             'ineq.t2.whole',
             'ineq.t2.num',
             'ineq.t2.den',
             'ineq.t3',
             'ineq.t4',
             'box_num'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=42.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        LineSlot(
            id='ineq.t0.bar',
            prompt='',
            x1=230.0,
            y1=200.0,
            x2=298.0,
            y2=200.0,
            stroke='#1E293B',
            stroke_width=2.2,
        ),
        BlankSlot(
            id='box_num',
            prompt='',
            placeholder='',
            x=235.0,
            y=146.0,
            width=58.0,
            height=46.0,
            fill='#FFFFFF',
            stroke='#38BDF8',
            stroke_width=2.0,
            decorative=True,
        ),
        TextSlot(
            id='ineq.t0.den',
            prompt='',
            text='6',
            style_role='body',
            x=264.0,
            y=236.0,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='ineq.t1',
            prompt='',
            text='<',
            style_role='body',
            x=322.7,
            y=212.2,
            font_size=36,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='ineq.t2.whole',
            prompt='',
            text='4',
            style_role='body',
            x=364.4,
            y=211.6,
            font_size=34,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='ineq.t2.num',
            prompt='',
            text='2',
            style_role='body',
            x=411.2,
            y=189.5,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        LineSlot(
            id='ineq.t2.bar',
            prompt='',
            x1=394.0,
            y1=200.0,
            x2=428.4,
            y2=200.0,
            stroke='#1E293B',
            stroke_width=2.2,
        ),
        TextSlot(
            id='ineq.t2.den',
            prompt='',
            text='3',
            style_role='body',
            x=411.2,
            y=228.5,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='ineq.t3',
            prompt='',
            text='÷',
            style_role='body',
            x=453.1,
            y=212.2,
            font_size=36,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='ineq.t4',
            prompt='',
            text='4',
            style_role='body',
            x=489.5,
            y=212.2,
            font_size=36,
            anchor='middle',
            fill='#1E293B',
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
        title='분수 부등식의 자연수 구하기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002780', 'problem_type': 'short_answer', 'metadata': {'title': '분수 부등식의 자연수 구하기', 'tags': [], 'question': '□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.', 'required_layout_ids': ['ineq.t0.bar', 'ineq.t2.bar'], 'extraction_confidence': 1.0, 'presentation_prompt': '□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.'}, 'domain': {'objects': [{'id': 'box_num', 'type': 'blank', 'properties': {'prompt': '', 'placeholder': ''}, 'refs': [{'kind': 'slot', 'id': 'box_num'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t0.bar', 'type': 'line_slot', 'properties': {'x1': 230.0, 'y1': 200.0, 'x2': 298.0, 'y2': 200.0, 'stroke': '#1E293B', 'stroke_width': 2.2, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'ineq.t0.bar'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'ineq.t0.den', 'type': 'text', 'properties': {'text': '6'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t0.den'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t1', 'type': 'text', 'properties': {'text': '<'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t1'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t2.bar', 'type': 'line_slot', 'properties': {'x1': 394.0, 'y1': 200.0, 'x2': 428.4, 'y2': 200.0, 'stroke': '#1E293B', 'stroke_width': 2.2, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'ineq.t2.bar'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'ineq.t2.den', 'type': 'text', 'properties': {'text': '3'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t2.den'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t2.num', 'type': 'text', 'properties': {'text': '2'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t2.num'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t2.whole', 'type': 'text', 'properties': {'text': '4'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t2.whole'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t3', 'type': 'text', 'properties': {'text': '÷'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t3'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ineq.t4', 'type': 'text', 'properties': {'text': '4'}, 'refs': [{'kind': 'slot', 'id': 'ineq.t4'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.', 'width': 852, 'height': 42}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '1, 2, 3, 4, 5, 6', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '4 2/3 ÷ 4 = 14/3 × 1/4 = 7/6이므로 □/6 < 7/6에서 자연수는 1, 2, 3, 4, 5, 6입니다.'}, 'prompt': '□ 안에 들어갈 수 있는 자연수를 모두 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002780', 'problem_type': 'short_answer', 'inputs': {'target_label': '분수 부등식의 자연수 구하기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '1, 2, 3, 4, 5, 6', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '4 2/3 ÷ 4 = 14/3 × 1/4 = 7/6이므로 □/6 < 7/6에서 자연수는 1, 2, 3, 4, 5, 6입니다.'}}
