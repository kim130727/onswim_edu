from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=240,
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
            slot_ids=('mm.option.pick.a.box',
             'mm.option.pick.b.box',
             'mm.option.pick.c.box',
             'mm.option.pick.a.label',
             'mm.option.pick.a.text',
             'mm.option.pick.b.label',
             'mm.option.pick.b.text',
             'mm.option.pick.c.label',
             'mm.option.pick.c.text'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='무게가 500 g 초과인 것을 찾아 기호를 써 보세요. (가 500 g, 나 497 g, 다 501 g)',
            style_role='body',
            x=24.0,
            y=14.0,
            width=852.0,
            height=76.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        RectSlot(
            id='mm.option.pick.a.box',
            prompt='',
            x=25.11,
            y=109.11,
            width=272.52,
            height=88.59,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=14.09,
            ry=14.09,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='mm.option.pick.a.label',
            prompt='',
            text='①',
            style_role='body',
            x=39.2,
            y=163.97,
            font_size=36,
            anchor='start',
            fill='#475569',
            semantic_role='choice_marker',
        ),
        TextSlot(
            id='mm.option.pick.a.text',
            prompt='',
            text='가',
            style_role='body',
            x=161.32,
            y=170.82,
            font_size=38,
            anchor='middle',
            fill='#1E293B',
            semantic_role='choice_marker',
        ),
        RectSlot(
            id='mm.option.pick.b.box',
            prompt='',
            x=313.74,
            y=109.11,
            width=272.52,
            height=88.59,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=14.09,
            ry=14.09,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='mm.option.pick.b.label',
            prompt='',
            text='②',
            style_role='body',
            x=327.83,
            y=163.97,
            font_size=36,
            anchor='start',
            fill='#475569',
            semantic_role='choice_marker',
        ),
        TextSlot(
            id='mm.option.pick.b.text',
            prompt='',
            text='나',
            style_role='body',
            x=449.95,
            y=170.82,
            font_size=38,
            anchor='middle',
            fill='#1E293B',
            semantic_role='choice_marker',
        ),
        RectSlot(
            id='mm.option.pick.c.box',
            prompt='',
            x=602.37,
            y=109.11,
            width=272.52,
            height=88.59,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=14.09,
            ry=14.09,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='mm.option.pick.c.label',
            prompt='',
            text='③',
            style_role='body',
            x=616.46,
            y=163.97,
            font_size=36,
            anchor='start',
            fill='#475569',
            semantic_role='choice_marker',
        ),
        TextSlot(
            id='mm.option.pick.c.text',
            prompt='',
            text='다',
            style_role='body',
            x=738.68,
            y=170.82,
            font_size=38,
            anchor='middle',
            fill='#1E293B',
            semantic_role='choice_marker',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_5_002859',
        title='S3_초등_5_002859',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_5_002859', 'problem_type': 'multiple_choice', 'metadata': {'title': 'S3_초등_5_002859', 'tags': [], 'question': '무게가 500 g 초과인 것을 찾아 기호를 써 보세요. (가 500 g, 나 497 g, 다 501 g)', 'required_layout_ids': ['mm.option.pick.a.box', 'mm.option.pick.b.box', 'mm.option.pick.c.box'], 'extraction_confidence': 1.0, 'presentation_prompt': '무게가 500 g 초과인 것을 찾아 기호를 써 보세요. (가 500 g, 나 497 g, 다 501 g)'}, 'domain': {'objects': [{'id': 'mm.option.pick.a.box', 'type': 'rect_slot', 'properties': {'x': 28.0, 'y': 20.0, 'width': 270.7, 'height': 88.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 14.0, 'ry': 14.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.a.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'mm.option.pick.a.label', 'type': 'choice_marker', 'properties': {'text': '①'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.a.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'mm.option.pick.a.text', 'type': 'choice_marker', 'properties': {'text': '가'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.a.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'mm.option.pick.b.box', 'type': 'rect_slot', 'properties': {'x': 314.7, 'y': 20.0, 'width': 270.7, 'height': 88.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 14.0, 'ry': 14.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.b.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'mm.option.pick.b.label', 'type': 'choice_marker', 'properties': {'text': '②'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.b.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'mm.option.pick.b.text', 'type': 'choice_marker', 'properties': {'text': '나'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.b.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'mm.option.pick.c.box', 'type': 'rect_slot', 'properties': {'x': 601.4, 'y': 20.0, 'width': 270.7, 'height': 88.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 14.0, 'ry': 14.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.c.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'mm.option.pick.c.label', 'type': 'choice_marker', 'properties': {'text': '③'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.c.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'mm.option.pick.c.text', 'type': 'choice_marker', 'properties': {'text': '다'}, 'refs': [{'kind': 'slot', 'id': 'mm.option.pick.c.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '무게가 500 g 초과인 것을 찾아 기호를 써 보세요. (가 500 g, 나 497 g, 다 501 g)', 'width': 852, 'height': 76}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '③', 'unit': '', 'choices': [{'id': 'a', 'label': '①', 'text': '가', 'value': '①'}, {'id': 'b', 'label': '②', 'text': '나', 'value': '②'}, {'id': 'c', 'label': '③', 'text': '다', 'value': '③'}], 'blanks': [], 'answer_key': [{'id': 'c', 'value': '③'}], 'presentation': {'mode': 'choice', 'review': {'mode': 'choice'}}}, 'prompt': '무게가 500 g 초과인 것을 찾아 기호를 써 보세요. (가 500 g, 나 497 g, 다 501 g)'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_5_002859', 'problem_type': 'multiple_choice', 'inputs': {'target_label': 'S3_초등_5_002859', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'multiple_choice'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '③', 'unit': '', 'choices': [{'id': 'a', 'label': '①', 'text': '가', 'value': '①'}, {'id': 'b', 'label': '②', 'text': '나', 'value': '②'}, {'id': 'c', 'label': '③', 'text': '다', 'value': '③'}], 'blanks': [], 'answer_key': [{'id': 'c', 'value': '③'}], 'presentation': {'mode': 'choice', 'review': {'mode': 'choice'}}}}
