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
            text='나눗셈의 몫을 분수로 나타내었을 때 몫이 1보다 큰 것을 들고 있는 사람을 선택하세요.',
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
            text='민준',
            style_role='body',
            x=39.2,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
        ),
        TextSlot(
            id='slot.card_1.text',
            prompt='',
            text='7 ÷ 12',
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
            text='윤하',
            style_role='body',
            x=329.18,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
        ),
        TextSlot(
            id='slot.card_2.text',
            prompt='',
            text='12 ÷ 7',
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
            text='시원',
            style_role='body',
            x=619.15,
            y=139.31,
            font_size=24,
            anchor='start',
            fill='#475569',
        ),
        TextSlot(
            id='slot.card_3.text',
            prompt='',
            text='1 ÷ 3',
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
        id='S3_초등_6_010253',
        title='몫이 1보다 큰 사람',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_010253', 'problem_type': 'multiple_choice', 'metadata': {'title': '몫이 1보다 큰 사람', 'tags': [], 'question': '나눗셈의 몫을 분수로 나타내었을 때 몫이 1보다 큰 것을 들고 있는 사람을 선택하세요.', 'required_layout_ids': ['slot.card_1.box', 'slot.card_2.box', 'slot.card_3.box'], 'extraction_confidence': 1.0, 'presentation_prompt': '나눗셈의 몫을 분수로 나타내었을 때 몫이 1보다 큰 것을 들고 있는 사람을 선택하세요.'}, 'domain': {'objects': [{'id': 'slot.card_1.box', 'type': 'rect_slot', 'properties': {'x': 28.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_1.label', 'type': 'text', 'properties': {'text': '민준'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_1.text', 'type': 'text', 'properties': {'text': '7 ÷ 12'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.box', 'type': 'rect_slot', 'properties': {'x': 316.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_2.label', 'type': 'text', 'properties': {'text': '윤하'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.text', 'type': 'text', 'properties': {'text': '12 ÷ 7'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_3.box', 'type': 'rect_slot', 'properties': {'x': 604.0, 'y': 24.0, 'width': 268.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_3.label', 'type': 'text', 'properties': {'text': '시원'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_3.text', 'type': 'text', 'properties': {'text': '1 ÷ 3'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_3.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '나눗셈의 몫을 분수로 나타내었을 때 몫이 1보다 큰 것을 들고 있는 사람을 선택하세요.', 'width': 852, 'height': 76}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '윤하', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '민준', 'text': '7 ÷ 12', 'value': '민준'}, {'id': 'choice.2', 'label': '윤하', 'text': '12 ÷ 7', 'value': '윤하'}, {'id': 'choice.3', 'label': '시원', 'text': '1 ÷ 3', 'value': '시원'}], 'blanks': [], 'answer_key': []}, 'prompt': '나눗셈의 몫을 분수로 나타내었을 때 몫이 1보다 큰 것을 들고 있는 사람을 선택하세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_010253', 'problem_type': 'multiple_choice', 'inputs': {'target_label': '몫이 1보다 큰 사람', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'multiple_choice'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '윤하', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '민준', 'text': '7 ÷ 12', 'value': '민준'}, {'id': 'choice.2', 'label': '윤하', 'text': '12 ÷ 7', 'value': '윤하'}, {'id': 'choice.3', 'label': '시원', 'text': '1 ÷ 3', 'value': '시원'}], 'blanks': [], 'answer_key': []}}
