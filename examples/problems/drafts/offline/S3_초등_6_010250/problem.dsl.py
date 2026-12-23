from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=355,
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
             'slot.card_1.label',
             'slot.card_1.text',
             'slot.card_2.label',
             'slot.card_2.text'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text=('주스 1 L는 병 3개에, 주스 2 L는 병 5개에 남김없이 똑같이 나누어 담으려고 합니다. 나누어 담는 병의 모양과 크기가 같다면 가와 나 중 어느 '
             '병에 주스가 더 많을까요?'),
            style_role='body',
            x=24.0,
            y=14.0,
            width=852.0,
            height=152.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        RectSlot(
            id='slot.card_1.box',
            prompt='',
            x=25.11,
            y=185.11,
            width=414.82,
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
            text='가',
            style_role='body',
            x=39.2,
            y=215.31,
            font_size=24,
            anchor='start',
            fill='#475569',
            semantic_role='symbol_label',
        ),
        TextSlot(
            id='slot.card_1.text',
            prompt='',
            text='1 L ÷ 3',
            style_role='body',
            x=232.52,
            y=275.22,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        RectSlot(
            id='slot.card_2.box',
            prompt='',
            x=460.07,
            y=185.11,
            width=414.82,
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
            text='나',
            style_role='body',
            x=474.16,
            y=215.31,
            font_size=24,
            anchor='start',
            fill='#475569',
            semantic_role='symbol_label',
        ),
        TextSlot(
            id='slot.card_2.text',
            prompt='',
            text='2 L ÷ 5',
            style_role='body',
            x=667.48,
            y=275.22,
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
        id='S3_초등_6_010250',
        title='주스가 더 많은 병',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_010250', 'problem_type': 'multiple_choice', 'metadata': {'title': '주스가 더 많은 병', 'tags': [], 'question': '주스 1 L는 병 3개에, 주스 2 L는 병 5개에 남김없이 똑같이 나누어 담으려고 합니다. 나누어 담는 병의 모양과 크기가 같다면 가와 나 중 어느 병에 주스가 더 많을까요?', 'required_layout_ids': ['slot.card_1.box', 'slot.card_2.box'], 'extraction_confidence': 1.0, 'presentation_prompt': '주스 1 L는 병 3개에, 주스 2 L는 병 5개에 남김없이 똑같이 나누어 담으려고 합니다. 나누어 담는 병의 모양과 크기가 같다면 가와 나 중 어느 병에 주스가 더 많을까요?'}, 'domain': {'objects': [{'id': 'slot.card_1.box', 'type': 'rect_slot', 'properties': {'x': 28.0, 'y': 24.0, 'width': 412.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_1.label', 'type': 'symbol_label', 'properties': {'text': '가'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_1.text', 'type': 'text', 'properties': {'text': '1 L ÷ 3'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.box', 'type': 'rect_slot', 'properties': {'x': 460.0, 'y': 24.0, 'width': 412.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_2.label', 'type': 'symbol_label', 'properties': {'text': '나'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.text', 'type': 'text', 'properties': {'text': '2 L ÷ 5'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '주스 1 L는 병 3개에, 주스 2 L는 병 5개에 남김없이 똑같이 나누어 담으려고 합니다. 나누어 담는 병의 모양과 크기가 같다면 가와 나 중 어느 병에 주스가 더 많을까요?', 'width': 852, 'height': 152}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '나', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '가', 'text': '1 L ÷ 3', 'value': '가'}, {'id': 'choice.2', 'label': '나', 'text': '2 L ÷ 5', 'value': '나'}], 'blanks': [], 'answer_key': []}, 'prompt': '주스 1 L는 병 3개에, 주스 2 L는 병 5개에 남김없이 똑같이 나누어 담으려고 합니다. 나누어 담는 병의 모양과 크기가 같다면 가와 나 중 어느 병에 주스가 더 많을까요?'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_010250', 'problem_type': 'multiple_choice', 'inputs': {'target_label': '주스가 더 많은 병', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'multiple_choice'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '나', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '가', 'text': '1 L ÷ 3', 'value': '가'}, {'id': 'choice.2', 'label': '나', 'text': '2 L ÷ 5', 'value': '나'}], 'blanks': [], 'answer_key': []}}
