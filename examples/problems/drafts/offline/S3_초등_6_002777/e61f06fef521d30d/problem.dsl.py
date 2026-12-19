from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=460,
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
            slot_ids=('slot.rhombus',
             'slot.line0',
             'slot.line1',
             'slot.line2',
             'slot.line3',
             'slot.length0',
             'slot.length1'),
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
            id='slot.rhombus',
            prompt='',
            points=((200.0, 246.0), (450.0, 96.0), (700.0, 246.0), (450.0, 396.0)),
            stroke='#579E33',
            stroke_width=2.0,
            fill='#B9DB87',
        ),
        LineSlot(
            id='slot.line0',
            prompt='',
            x1=200.0,
            y1=246.0,
            x2=700.0,
            y2=246.0,
            stroke='#243441',
            stroke_width=2.0,
            stroke_dasharray='5 5',
        ),
        LineSlot(
            id='slot.line1',
            prompt='',
            x1=450.0,
            y1=96.0,
            x2=450.0,
            y2=396.0,
            stroke='#243441',
            stroke_width=2.0,
            stroke_dasharray='5 5',
        ),
        LineSlot(
            id='slot.line2',
            prompt='',
            x1=431.0,
            y1=246.0,
            x2=431.0,
            y2=227.0,
            stroke='#B52460',
            stroke_width=2.0,
        ),
        LineSlot(
            id='slot.line3',
            prompt='',
            x1=431.0,
            y1=227.0,
            x2=450.0,
            y2=227.0,
            stroke='#B52460',
            stroke_width=2.0,
        ),
        TextSlot(
            id='slot.length0',
            prompt='',
            text='5 cm',
            style_role='body',
            x=325.0,
            y=284.0,
            font_size=28,
            fill='#1B2E22',
        ),
        TextSlot(
            id='slot.length1',
            prompt='',
            text='3 cm',
            style_role='body',
            x=483.0,
            y=195.0,
            font_size=28,
            fill='#1B2E22',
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

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002777', 'problem_type': 'short_answer', 'metadata': {'title': '마름모의 넓이', 'tags': [], 'question': '마름모의 넓이를 구해 보세요.', 'required_layout_ids': ['slot.rhombus', 'slot.line0', 'slot.line1', 'slot.line2', 'slot.line3'], 'extraction_confidence': 1.0, 'presentation_prompt': '마름모의 넓이를 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.length0', 'type': 'text', 'properties': {'text': '5 cm'}, 'refs': [{'kind': 'slot', 'id': 'slot.length0'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.length1', 'type': 'text', 'properties': {'text': '3 cm'}, 'refs': [{'kind': 'slot', 'id': 'slot.length1'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.line0', 'type': 'line_slot', 'properties': {'x1': 200.0, 'y1': 246.0, 'x2': 700.0, 'y2': 246.0, 'stroke': '#243441', 'stroke_width': 2.0, 'stroke_dasharray': '5 5', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.line0'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.line1', 'type': 'line_slot', 'properties': {'x1': 450.0, 'y1': 96.0, 'x2': 450.0, 'y2': 396.0, 'stroke': '#243441', 'stroke_width': 2.0, 'stroke_dasharray': '5 5', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.line1'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.line2', 'type': 'line_slot', 'properties': {'x1': 431.0, 'y1': 246.0, 'x2': 431.0, 'y2': 227.0, 'stroke': '#B52460', 'stroke_width': 2.0, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.line2'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.line3', 'type': 'line_slot', 'properties': {'x1': 431.0, 'y1': 227.0, 'x2': 450.0, 'y2': 227.0, 'stroke': '#B52460', 'stroke_width': 2.0, 'stroke_dasharray': None, 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.line3'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '마름모의 넓이를 구해 보세요.', 'width': 852, 'height': 42}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}, {'id': 'slot.rhombus', 'type': 'polygon_slot', 'properties': {'points': [[200.0, 246.0], [450.0, 96.0], [700.0, 246.0], [450.0, 396.0]], 'stroke': '#579E33', 'stroke_width': 2.0, 'fill': '#B9DB87', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.rhombus'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '15/2', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [{'value': '7 1/2'}], 'explanation': '마름모의 넓이는 두 대각선의 길이를 곱한 값의 반입니다. 5 × 3 ÷ 2 = 15/2 = 7과 1/2 (cm²)입니다.'}, 'prompt': '마름모의 넓이를 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002777', 'problem_type': 'short_answer', 'inputs': {'target_label': '마름모의 넓이', 'unit': 'cm²'}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '15/2', 'unit': 'cm²', 'choices': [], 'blanks': [], 'answer_key': [{'value': '7 1/2'}], 'explanation': '마름모의 넓이는 두 대각선의 길이를 곱한 값의 반입니다. 5 × 3 ÷ 2 = 15/2 = 7과 1/2 (cm²)입니다.'}}
