from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=428,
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
            slot_ids=('triangle',
             'dim_tri.arc',
             'slot.square',
             'dim_tri.frac.bar',
             'dim_tri.frac.num',
             'dim_tri.frac.den',
             'dim_tri.unit'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='길이가 같은 끈으로 정삼각형과 정사각형을 각각 만들었습니다. 정사각형의 한 변의 길이는 몇 m인지 구해 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=118.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        PolygonSlot(
            id='triangle',
            prompt='',
            points=((177.72, 146.07), (26.07, 408.01), (329.37, 408.01)),
            stroke='#2E7D32',
            stroke_width=3.52,
            fill='#FFFFFF',
        ),
        PathSlot(
            id='dim_tri.arc',
            prompt='',
            d='M 177.7 146.1 Q 358.6 216.2 329.4 408.0',
            stroke='#38BDF8',
            stroke_width=2.58,
            stroke_dasharray='5 4',
            fill='none',
        ),
        TextSlot(
            id='dim_tri.frac.num',
            prompt='',
            text='2',
            style_role='body',
            x=291.56,
            y=232.23,
            font_size=41,
            anchor='middle',
            fill='#1E293B',
        ),
        LineSlot(
            id='dim_tri.frac.bar',
            prompt='',
            x1=267.85,
            y1=246.65,
            x2=315.28,
            y2=246.65,
            stroke='#1E293B',
            stroke_width=2.58,
        ),
        TextSlot(
            id='dim_tri.frac.den',
            prompt='',
            text='7',
            style_role='body',
            x=291.56,
            y=286.0,
            font_size=41,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='dim_tri.unit',
            prompt='',
            text='m',
            style_role='body',
            x=330.89,
            y=259.94,
            font_size=41,
            anchor='start',
            fill='#1E293B',
        ),
        RectSlot(
            id='slot.square',
            prompt='',
            x=632.67,
            y=166.75,
            width=241.26,
            height=241.26,
            stroke='#7E57C2',
            stroke_width=3.52,
            fill='#FFFFFF',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_6_002778',
        title='정사각형의 한 변의 길이',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002778', 'problem_type': 'short_answer', 'metadata': {'title': '정사각형의 한 변의 길이', 'tags': [], 'question': '길이가 같은 끈으로 정삼각형과 정사각형을 각각 만들었습니다. 정사각형의 한 변의 길이는 몇 m인지 구해 보세요.', 'required_layout_ids': ['triangle', 'dim_tri.arc', 'dim_tri.frac.bar', 'slot.square'], 'extraction_confidence': 1.0, 'author_math': {'object': 'square', 'slot_id': 'slot.square'}, 'presentation_prompt': '길이가 같은 끈으로 정삼각형과 정사각형을 각각 만들었습니다. 정사각형의 한 변의 길이는 몇 m인지 구해 보세요.'}, 'domain': {'objects': [{'id': 'dim_tri.arc', 'type': 'path_slot', 'properties': {'d': 'M 250.0 155.0 Q 381.2 205.9 360.0 345.0', 'stroke': '#38BDF8', 'stroke_width': 2.2, 'stroke_dasharray': '5 4', 'fill': 'none', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'dim_tri.arc'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'dim_tri.frac.bar', 'type': 'line_slot', 'properties': {'x1': 315.37875656116955, 'y1': 227.95440409616498, 'x2': 349.77875656116953, 'y2': 227.95440409616498, 'stroke': '#1E293B', 'stroke_width': 2.2, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'dim_tri.frac.bar'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'dim_tri.frac.den', 'type': 'text', 'properties': {'text': '7'}, 'refs': [{'kind': 'slot', 'id': 'dim_tri.frac.den'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'dim_tri.frac.num', 'type': 'text', 'properties': {'text': '2'}, 'refs': [{'kind': 'slot', 'id': 'dim_tri.frac.num'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'dim_tri.unit', 'type': 'text', 'properties': {'text': 'm'}, 'refs': [{'kind': 'slot', 'id': 'dim_tri.unit'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '길이가 같은 끈으로 정삼각형과 정사각형을 각각 만들었습니다. 정사각형의 한 변의 길이는 몇 m인지 구해 보세요.', 'width': 852, 'height': 118}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}, {'id': 'slot.square', 'type': 'rect_slot', 'properties': {'x': 580.0, 'y': 170.0, 'width': 175.0, 'height': 175.0, 'stroke': '#7E57C2', 'stroke_width': 3.0, 'rx': None, 'ry': None, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.square'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'triangle', 'type': 'polygon_slot', 'properties': {'points': [[250.0, 155.0], [140.0, 345.0], [360.0, 345.0]], 'stroke': '#2E7D32', 'stroke_width': 3.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'triangle'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '3/14', 'unit': 'm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '정삼각형의 둘레는 2/7 × 3 = 6/7 (m)이므로 정사각형의 한 변의 길이는 6/7 ÷ 4 = 3/14 (m)입니다.'}, 'prompt': '길이가 같은 끈으로 정삼각형과 정사각형을 각각 만들었습니다. 정사각형의 한 변의 길이는 몇 m인지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002778', 'problem_type': 'short_answer', 'inputs': {'target_label': '정사각형의 한 변의 길이', 'unit': 'm'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '3/14', 'unit': 'm', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '정삼각형의 둘레는 2/7 × 3 = 6/7 (m)이므로 정사각형의 한 변의 길이는 6/7 ÷ 4 = 3/14 (m)입니다.'}}
