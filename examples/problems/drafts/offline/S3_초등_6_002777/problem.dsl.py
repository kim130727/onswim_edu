from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=585,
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
            slot_ids=('rhombus',
             'dim_h.arc',
             'dim_v.arc',
             'diag_h',
             'diag_v',
             'ra1',
             'ra2',
             'dim_h.label',
             'dim_v.label'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='마름모의 넓이를 구해 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=42.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        PolygonSlot(
            id='rhombus',
            prompt='',
            points=((37.5, 317.31), (450.0, 69.81), (862.5, 317.31), (450.0, 564.82)),
            stroke='#579E33',
            stroke_width=2.83,
            fill='#B9DB87',
        ),
        LineSlot(
            id='diag_h',
            prompt='',
            x1=37.5,
            y1=317.31,
            x2=862.5,
            y2=317.31,
            stroke='#243441',
            stroke_width=2.57,
            stroke_dasharray='5 5',
        ),
        LineSlot(
            id='diag_v',
            prompt='',
            x1=450.0,
            y1=69.81,
            x2=450.0,
            y2=564.82,
            stroke='#243441',
            stroke_width=2.57,
            stroke_dasharray='5 5',
        ),
        LineSlot(
            id='ra1',
            prompt='',
            x1=418.65,
            y1=317.31,
            x2=418.65,
            y2=285.96,
            stroke='#DB2777',
            stroke_width=2.57,
        ),
        LineSlot(
            id='ra2',
            prompt='',
            x1=418.65,
            y1=285.96,
            x2=450.0,
            y2=285.96,
            stroke='#DB2777',
            stroke_width=2.57,
        ),
        PathSlot(
            id='dim_h.arc',
            prompt='',
            d='M 37.5 317.3 Q 450.0 449.3 862.5 317.3',
            stroke='#38BDF8',
            stroke_width=2.83,
            stroke_dasharray='5 4',
            fill='none',
        ),
        TextSlot(
            id='dim_h.label',
            prompt='',
            text='5 cm',
            style_role='body',
            x=334.5,
            y=395.52,
            font_size=50,
            anchor='middle',
            fill='#1E293B',
        ),
        PathSlot(
            id='dim_v.arc',
            prompt='',
            d='M 450.0 69.8 Q 588.6 317.3 450.0 564.8',
            stroke='#38BDF8',
            stroke_width=2.83,
            stroke_dasharray='5 4',
            fill='none',
        ),
        TextSlot(
            id='dim_v.label',
            prompt='',
            text='3 cm',
            style_role='body',
            x=515.34,
            y=275.24,
            font_size=50,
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
        id='S3_초등_6_002777',
        title='마름모의 넓이',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002777', 'problem_type': 'short_answer', 'metadata': {'title': '마름모의 넓이', 'tags': [], 'question': '마름모의 넓이를 구해 보세요.', 'required_layout_ids': ['rhombus', 'diag_h', 'diag_v', 'ra1', 'ra2', 'dim_h.arc', 'dim_v.arc'], 'extraction_confidence': 1.0, 'presentation_prompt': '마름모의 넓이를 구해 보세요.'}, 'domain': {'objects': [{'id': 'diag_h', 'type': 'line_slot', 'properties': {'x1': 200.0, 'y1': 246.0, 'x2': 700.0, 'y2': 246.0, 'stroke': '#243441', 'stroke_width': 2.0, 'stroke_dasharray': '5 5', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'diag_h'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'diag_v', 'type': 'line_slot', 'properties': {'x1': 450.0, 'y1': 96.0, 'x2': 450.0, 'y2': 396.0, 'stroke': '#243441', 'stroke_width': 2.0, 'stroke_dasharray': '5 5', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'diag_v'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'dim_h.arc', 'type': 'path_slot', 'properties': {'d': 'M 200.0 246.0 Q 450.0 326.0 700.0 246.0', 'stroke': '#38BDF8', 'stroke_width': 2.2, 'stroke_dasharray': '5 4', 'fill': 'none', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'dim_h.arc'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'dim_h.label', 'type': 'text', 'properties': {'text': '5 cm'}, 'refs': [{'kind': 'slot', 'id': 'dim_h.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'dim_v.arc', 'type': 'path_slot', 'properties': {'d': 'M 450.0 96.0 Q 534.0 246.0 450.0 396.0', 'stroke': '#38BDF8', 'stroke_width': 2.2, 'stroke_dasharray': '5 4', 'fill': 'none', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'dim_v.arc'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'dim_v.label', 'type': 'text', 'properties': {'text': '3 cm'}, 'refs': [{'kind': 'slot', 'id': 'dim_v.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'ra1', 'type': 'line_slot', 'properties': {'x1': 431.0, 'y1': 246.0, 'x2': 431.0, 'y2': 227.0, 'stroke': '#DB2777', 'stroke_width': 2.0, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'ra1'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'ra2', 'type': 'line_slot', 'properties': {'x1': 431.0, 'y1': 227.0, 'x2': 450.0, 'y2': 227.0, 'stroke': '#DB2777', 'stroke_width': 2.0, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'ra2'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'rhombus', 'type': 'polygon_slot', 'properties': {'points': [[200.0, 246.0], [450.0, 96.0], [700.0, 246.0], [450.0, 396.0]], 'stroke': '#579E33', 'stroke_width': 2.2, 'fill': '#B9DB87', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'rhombus'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '마름모의 넓이를 구해 보세요.', 'width': 852, 'height': 42}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '15/2', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [{'value': '7 1/2'}], 'explanation': '마름모의 넓이는 두 대각선의 길이를 곱한 값의 반입니다. 5 × 3 ÷ 2 = 15/2 = 7 1/2 (cm²)입니다.'}, 'prompt': '마름모의 넓이를 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002777', 'problem_type': 'short_answer', 'inputs': {'target_label': '마름모의 넓이', 'unit': 'cm²'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '15/2', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [{'value': '7 1/2'}], 'explanation': '마름모의 넓이는 두 대각선의 길이를 곱한 값의 반입니다. 5 × 3 ÷ 2 = 15/2 = 7 1/2 (cm²)입니다.'}}
