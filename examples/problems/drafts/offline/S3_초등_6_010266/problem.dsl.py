from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=255,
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
            text='몫이 더 큰 나눗셈식을 만든 사람의 이름을 선택하세요.',
            style_role='body',
            x=24.0,
            y=14.0,
            width=852.0,
            height=52.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        RectSlot(
            id='slot.card_1.box',
            prompt='',
            x=25.11,
            y=85.11,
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
            text='송미',
            style_role='body',
            x=39.2,
            y=115.31,
            font_size=24,
            anchor='start',
            fill='#475569',
        ),
        TextSlot(
            id='slot.card_1.text',
            prompt='',
            text='39/5÷3',
            style_role='body',
            x=232.52,
            y=175.22,
            font_size=30,
            anchor='middle',
            fill='#1E293B',
        ),
        RectSlot(
            id='slot.card_2.box',
            prompt='',
            x=460.07,
            y=85.11,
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
            text='진욱',
            style_role='body',
            x=474.16,
            y=115.31,
            font_size=24,
            anchor='start',
            fill='#475569',
        ),
        TextSlot(
            id='slot.card_2.text',
            prompt='',
            text='44/9÷4',
            style_role='body',
            x=667.48,
            y=175.22,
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
        id='S3_초등_6_010266',
        title='몫이 더 큰 나눗셈식',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_010266', 'problem_type': 'multiple_choice', 'metadata': {'title': '몫이 더 큰 나눗셈식', 'tags': [], 'question': '몫이 더 큰 나눗셈식을 만든 사람의 이름을 선택하세요.', 'required_layout_ids': ['slot.card_1.box', 'slot.card_2.box'], 'extraction_confidence': 1.0, 'presentation_prompt': '몫이 더 큰 나눗셈식을 만든 사람의 이름을 선택하세요.'}, 'domain': {'objects': [{'id': 'slot.card_1.box', 'type': 'rect_slot', 'properties': {'x': 28.0, 'y': 24.0, 'width': 412.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_1.label', 'type': 'text', 'properties': {'text': '송미'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_1.text', 'type': 'text', 'properties': {'text': '39/5÷3'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_1.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.box', 'type': 'rect_slot', 'properties': {'x': 460.0, 'y': 24.0, 'width': 412.0, 'height': 150.0, 'stroke': '#CBD5E1', 'stroke_width': 2.2, 'rx': 16.0, 'ry': 16.0, 'fill': '#FFFFFF', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.box'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.card_2.label', 'type': 'text', 'properties': {'text': '진욱'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.label'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.card_2.text', 'type': 'text', 'properties': {'text': '44/9÷4'}, 'refs': [{'kind': 'slot', 'id': 'slot.card_2.text'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '몫이 더 큰 나눗셈식을 만든 사람의 이름을 선택하세요.', 'width': 852, 'height': 52}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '송미', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '송미', 'text': '39/5÷3', 'value': '송미'}, {'id': 'choice.2', 'label': '진욱', 'text': '44/9÷4', 'value': '진욱'}], 'blanks': [], 'answer_key': []}, 'prompt': '몫이 더 큰 나눗셈식을 만든 사람의 이름을 선택하세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_010266', 'problem_type': 'multiple_choice', 'inputs': {'target_label': '몫이 더 큰 나눗셈식', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'multiple_choice'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '송미', 'unit': '', 'choices': [{'id': 'choice.1', 'label': '송미', 'text': '39/5÷3', 'value': '송미'}, {'id': 'choice.2', 'label': '진욱', 'text': '44/9÷4', 'value': '진욱'}], 'blanks': [], 'answer_key': []}}
