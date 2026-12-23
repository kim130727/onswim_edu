from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=420,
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
            slot_ids=('tbl_h1', 'tbl_h2', 'tbl_t1', 'tbl_t2', 'slot.b_base', 'slot.b_side', 'prism_3d'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.',
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=42.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
        InteractiveWidgetSlot(
            id='prism_3d',
            prompt='',
            x=40.0,
            y=105.0,
            width=300.0,
            height=250.0,
            widget={'kind': 'solid_3d',
             'mode': 'sandbox',
             'props': {'allowOverlayCompare': False,
                       'allowUnfoldNet': False,
                       'allowUnitCubeFill': False,
                       'cameraAngles': {'pitch': 24, 'yaw': 32},
                       'solids': [{'basePolygon': [[-1.0, -2.6],
                                                   [-1.6, 2.6],
                                                   [1.6, 2.6],
                                                   [1.0, -2.6]],
                                   'baseSides': 4,
                                   'color': '#A7F3D0',
                                   'dimensions': {'d': 5.2, 'h': 2.3, 'unit': 'cm', 'w': 3.2},
                                   'id': 'prism1',
                                   'label': '사각기둥',
                                   'shape': 'prism',
                                   'showDimensions': False,
                                   'showHiddenEdges': True,
                                   'vertexLabels': ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ']}]},
             'version': 1},
        ),
        RectSlot(
            id='tbl_h1',
            prompt='',
            x=365.0,
            y=140.0,
            width=100.0,
            height=70.0,
            stroke='#F472B6',
            stroke_width=1.5,
            fill='#FCE7F3',
        ),
        TextSlot(
            id='tbl_t1',
            prompt='',
            text='밑면',
            style_role='body',
            x=415.0,
            y=184.0,
            font_size=24,
            anchor='middle',
        ),
        BlankSlot(
            id='slot.b_base',
            prompt='',
            placeholder='',
            x=475.0,
            y=148.0,
            width=380.0,
            height=54.0,
        ),
        RectSlot(
            id='tbl_h2',
            prompt='',
            x=365.0,
            y=210.0,
            width=100.0,
            height=90.0,
            stroke='#F472B6',
            stroke_width=1.5,
            fill='#FCE7F3',
        ),
        TextSlot(
            id='tbl_t2',
            prompt='',
            text='옆면',
            style_role='body',
            x=415.0,
            y=264.0,
            font_size=24,
            anchor='middle',
        ),
        BlankSlot(
            id='slot.b_side',
            prompt='',
            placeholder='',
            x=475.0,
            y=218.0,
            width=380.0,
            height=74.0,
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_6_002782',
        title='각기둥의 밑면과 옆면 찾기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002782', 'problem_type': 'short_answer', 'metadata': {'title': '각기둥의 밑면과 옆면 찾기', 'tags': [], 'question': '각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.', 'required_layout_ids': ['prism_3d', 'tbl_h1', 'tbl_h2'], 'extraction_confidence': 1.0, 'presentation_prompt': '각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.'}, 'domain': {'objects': [{'id': 'prism_3d', 'type': 'interactive_widget', 'properties': {'widget': {'kind': 'solid_3d', 'version': 1, 'mode': 'sandbox', 'props': {'solids': [{'id': 'prism1', 'label': '사각기둥', 'shape': 'prism', 'baseSides': 4, 'basePolygon': [[-1.0, -2.6], [-1.6, 2.6], [1.6, 2.6], [1.0, -2.6]], 'vertexLabels': ['ㄱ', 'ㄴ', 'ㄷ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅅ', 'ㅇ'], 'dimensions': {'w': 3.2, 'd': 5.2, 'h': 2.3, 'unit': 'cm'}, 'color': '#A7F3D0', 'showDimensions': False, 'showHiddenEdges': True}], 'allowOverlayCompare': False, 'allowUnitCubeFill': False, 'allowUnfoldNet': False, 'cameraAngles': {'yaw': 32, 'pitch': 24}}}}, 'refs': [{'kind': 'slot', 'id': 'prism_3d'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'slot.b_base', 'type': 'blank', 'properties': {'prompt': '', 'placeholder': ''}, 'refs': [{'kind': 'slot', 'id': 'slot.b_base'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.b_side', 'type': 'blank', 'properties': {'prompt': '', 'placeholder': ''}, 'refs': [{'kind': 'slot', 'id': 'slot.b_side'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.', 'width': 852, 'height': 42}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}, {'id': 'tbl_h1', 'type': 'rect_slot', 'properties': {'x': 365.0, 'y': 140.0, 'width': 100.0, 'height': 70.0, 'stroke': '#F472B6', 'stroke_width': 1.5, 'rx': None, 'ry': None, 'fill': '#FCE7F3', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'tbl_h1'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'tbl_h2', 'type': 'rect_slot', 'properties': {'x': 365.0, 'y': 210.0, 'width': 100.0, 'height': 90.0, 'stroke': '#F472B6', 'stroke_width': 1.5, 'rx': None, 'ry': None, 'fill': '#FCE7F3', 'semantic_role': None}, 'refs': [{'kind': 'slot', 'id': 'tbl_h2'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'tbl_t1', 'type': 'text', 'properties': {'text': '밑면'}, 'refs': [{'kind': 'slot', 'id': 'tbl_t1'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'tbl_t2', 'type': 'text', 'properties': {'text': '옆면'}, 'refs': [{'kind': 'slot', 'id': 'tbl_t2'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': {'slot.b_base': '면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ', 'slot.b_side': '면 ㄴㅂㅅㄷ, 면 ㄷㅅㅇㄹ, 면 ㄹㅇㅁㄱ, 면 ㄱㅁㅂㄴ'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_base', 'value': '면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ'}, {'slot_id': 'slot.b_side', 'value': '면 ㄴㅂㅅㄷ, 면 ㄷㅅㅇㄹ, 면 ㄹㅇㅁㄱ, 면 ㄱㅁㅂㄴ'}], 'answer_key': [], 'explanation': '각기둥에서 밑면은 서로 평행하고 합동인 두 면(면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ)이고, 옆면은 두 밑면과 만나는 네 면입니다.'}, 'prompt': '각기둥을 보고 밑면과 옆면을 모두 찾아 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002782', 'problem_type': 'short_answer', 'inputs': {'target_label': '각기둥의 밑면과 옆면 찾기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': {'slot.b_base': '면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ', 'slot.b_side': '면 ㄴㅂㅅㄷ, 면 ㄷㅅㅇㄹ, 면 ㄹㅇㅁㄱ, 면 ㄱㅁㅂㄴ'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_base', 'value': '면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ'}, {'slot_id': 'slot.b_side', 'value': '면 ㄴㅂㅅㄷ, 면 ㄷㅅㅇㄹ, 면 ㄹㅇㅁㄱ, 면 ㄱㅁㅂㄴ'}], 'answer_key': [], 'explanation': '각기둥에서 밑면은 서로 평행하고 합동인 두 면(면 ㄱㄴㄷㄹ, 면 ㅁㅂㅅㅇ)이고, 옆면은 두 밑면과 만나는 네 면입니다.'}}
