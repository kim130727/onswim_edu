from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=279,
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
            slot_ids=('slot.card_1.box',
             'slot.card_2.box',
             'slot.card_3.box',
             'slot.card_1.label',
             'slot.card_1.text',
             'slot.card_2.label',
             'slot.card_2.text',
             'slot.card_3.label',
             'slot.card_3.text'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='어림한 나눗셈의 몫으로 가장 적절한 것에 ○표 하세요. 28.21 ÷ 7',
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
            id='slot.card_1.box',
            prompt='',
            x=25.11,
            y=109.11,
            width=269.84,
            height=151.03,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=16.11,
            ry=16.11,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='slot.card_1.label',
            prompt='',
            text='①',
            style_role='body',
            x=39.2,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
            semantic_role='symbol_label',
        ),
        TextSlot(
            id='slot.card_1.text',
            prompt='',
            text='0.403',
            style_role='body',
            x=160.03,
            y=199.22,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        RectSlot(
            id='slot.card_2.box',
            prompt='',
            x=315.08,
            y=109.11,
            width=269.84,
            height=151.03,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=16.11,
            ry=16.11,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='slot.card_2.label',
            prompt='',
            text='②',
            style_role='body',
            x=329.18,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
            semantic_role='symbol_label',
        ),
        TextSlot(
            id='slot.card_2.text',
            prompt='',
            text='4.03',
            style_role='body',
            x=450.0,
            y=199.22,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        RectSlot(
            id='slot.card_3.box',
            prompt='',
            x=605.06,
            y=109.11,
            width=269.84,
            height=151.03,
            stroke='#CBD5E1',
            stroke_width=2.21,
            rx=16.11,
            ry=16.11,
            fill='#FFFFFF',
        ),
        TextSlot(
            id='slot.card_3.label',
            prompt='',
            text='③',
            style_role='body',
            x=619.15,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
            semantic_role='symbol_label',
        ),
        TextSlot(
            id='slot.card_3.text',
            prompt='',
            text='40.3',
            style_role='body',
            x=739.97,
            y=199.22,
            font_size=30,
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
        id='S3_초등_6_002809',
        title='어림한 나눗셈의 몫',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002809', 'problem_type': 'multiple_choice', 'metadata': {'title': '어림한 나눗셈의 몫', 'tags': [], 'question': '어림한 나눗셈의 몫으로 가장 적절한 것에 ○표 하세요. 28.21 ÷ 7', 'required_layout_ids': ['slot.card_1.box', 'slot.card_2.box', 'slot.card_3.box'], 'extraction_confidence': 1.0, 'presentation_prompt': '어림한 나눗셈의 몫으로 가장 적절한 것에 ○표 하세요. 28.21 ÷ 7'}, 'domain': {'objects': [{'id': 'slot.card_1.box', 'type': 'rect_slot', 'properties': {'x': 28.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_1.label', 'type': 'symbol_label', 'properties': {'text': '①'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_1.text', 'type': 'text', 'properties': {'text': '0.403'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.box', 'type': 'rect_slot', 'properties': {'x': 316.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_2.label', 'type': 'symbol_label', 'properties': {'text': '②'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.text', 'type': 'text', 'properties': {'text': '4.03'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_3.box', 'type': 'rect_slot', 'properties': {'x': 604.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_3.label', 'type': 'symbol_label', 'properties': {'text': '③'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_3.text', 'type': 'text', 'properties': {'text': '40.3'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '어림한 나눗셈의 몫으로 가장 적절한 것에 ○표 하세요. 28.21 ÷ 7', 'width': 852, 'height': 76}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '②', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '①', 'text': '0.403', 'value': '①'}, {'id': 'choice.2', 'label': '②', 'text': '4.03', 'value': '②'}, {'id': 'choice.3', 'label': '③', 'text': '40.3', 'value': '③'}], 'blanks': [], 'answer_key': [], 'explanation': '28.21을 반올림하여 일의 자리까지 나타내면 28이고 28 ÷ 7 = 4이므로 28.21 ÷ 7의 몫으로 적절한 것은 4.03입니다.'}, 'prompt': '어림한 나눗셈의 몫으로 가장 적절한 것에 ○표 하세요. 28.21 ÷ 7'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002809', 'problem_type': 'multiple_choice', 'inputs': {'target_label': '어림한 나눗셈의 몫', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'multiple_choice'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '②', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '①', 'text': '0.403', 'value': '①'}, {'id': 'choice.2', 'label': '②', 'text': '4.03', 'value': '②'}, {'id': 'choice.3', 'label': '③', 'text': '40.3', 'value': '③'}], 'blanks': [], 'answer_key': [], 'explanation': '28.21을 반올림하여 일의 자리까지 나타내면 28이고 28 ÷ 7 = 4이므로 28.21 ÷ 7의 몫으로 적절한 것은 4.03입니다.'}}
