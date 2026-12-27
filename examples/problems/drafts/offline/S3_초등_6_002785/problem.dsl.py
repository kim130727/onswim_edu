from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=430,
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
            slot_ids=('paren_l', 'paren_r', 'slot.b_name', 'net_pent'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=80.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        InteractiveWidgetSlot(
            id='net_pent',
            prompt='',
            x=230.0,
            y=92.0,
            width=440.0,
            height=250.0,
            widget={'kind': 'solid_3d',
             'mode': 'sandbox',
             'props': {'allowOverlayCompare': False,
                       'allowUnfoldNet': False,
                       'allowUnitCubeFill': False,
                       'initialView': 'net',
                       'lockCamera': True,
                       'lockView': True,
                       'solids': [{'baseAttachIndex': 2,
                                   'baseSides': 5,
                                   'color': '#FBCFE8',
                                   'dimensions': {'d': 3, 'h': 3.6, 'unit': 'cm', 'w': 3},
                                   'id': 'p5_net',
                                   'shape': 'prism',
                                   'showDimensions': False,
                                   'showHiddenEdges': True}]},
             'version': 1},
        ),
        TextSlot(
            id='paren_l',
            prompt='',
            text='(',
            style_role='body',
            x=315.0,
            y=392.0,
            font_size=30,
            anchor='middle',
        ),
        BlankSlot(
            id='slot.b_name',
            prompt='',
            placeholder='',
            interaction={'group_id': 'final_answer',
             'include_in_submission': True,
             'role': 'answer',
             'type': 'input'},
            input_style={'font_size_adjust': 0,
             'font_size_mode': 'auto',
             'font_weight': 700,
             'height': 52.0,
             'horizontal_align': 'center',
             'max_font_size': 52,
             'min_font_size': 14,
             'text_color': '#222222',
             'vertical_align': 'middle',
             'width': 210.0},
            answer_key='오각기둥',
            x=345.0,
            y=356.0,
            width=210.0,
            height=52.0,
            fill='#ffffff',
            stroke='#111827',
            stroke_width=1.2,
        ),
        TextSlot(
            id='paren_r',
            prompt='',
            text=')',
            style_role='body',
            x=585.0,
            y=392.0,
            font_size=30,
            anchor='middle',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_6_002785',
        title='전개도로 입체도형의 이름 찾기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002785', 'problem_type': 'short_answer', 'metadata': {'title': '전개도로 입체도형의 이름 찾기', 'tags': [], 'question': '전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.', 'required_layout_ids': ['net_pent'], 'extraction_confidence': 1.0, 'presentation_prompt': '전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.'}, 'domain': {'objects': [{'id': 'net_pent', 'type': 'interactive_widget', 'properties': {'widget': {'kind': 'solid_3d', 'version': 1, 'mode': 'sandbox', 'props': {'solids': [{'id': 'p5_net', 'shape': 'prism', 'baseSides': 5, 'baseAttachIndex': 2, 'dimensions': {'w': 3, 'd': 3, 'h': 3.6, 'unit': 'cm'}, 'color': '#FBCFE8', 'showDimensions': False, 'showHiddenEdges': True}], 'initialView': 'net', 'lockView': True, 'lockCamera': True, 'allowOverlayCompare': False, 'allowUnitCubeFill': False, 'allowUnfoldNet': False}}}, 'refs': [{'kind': 'slot', 'id': 'net_pent'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'paren_l', 'type': 'text', 'properties': {'text': '('}, 'refs': [{'kind': 'slot', 'id': 'paren_l'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'paren_r', 'type': 'text', 'properties': {'text': ')'}, 'refs': [{'kind': 'slot', 'id': 'paren_r'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.b_name', 'type': 'blank', 'properties': {'prompt': '', 'placeholder': ''}, 'refs': [{'kind': 'slot', 'id': 'slot.b_name'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': {'slot.b_name': '오각기둥'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_name', 'value': '오각기둥'}], 'answer_key': [{'slot_id': 'slot.b_name', 'value': '오각기둥'}], 'presentation': {'mode': 'canvas_slots', 'canvas_bindings': {'slot.b_name.blank': 0}}, 'explanation': '밑면의 모양이 오각형이고 옆면의 모양이 직사각형이므로 오각기둥입니다.'}, 'prompt': '전개도를 접었을 때 만들어지는 입체도형의 이름을 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002785', 'problem_type': 'short_answer', 'inputs': {'target_label': '전개도로 입체도형의 이름 찾기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': {'slot.b_name': '오각기둥'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_name', 'value': '오각기둥'}], 'answer_key': [{'slot_id': 'slot.b_name', 'value': '오각기둥'}], 'presentation': {'mode': 'canvas_slots', 'canvas_bindings': {'slot.b_name.blank': 0}}, 'explanation': '밑면의 모양이 오각형이고 옆면의 모양이 직사각형이므로 오각기둥입니다.'}}
