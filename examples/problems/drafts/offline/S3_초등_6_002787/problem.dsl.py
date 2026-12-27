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
            slot_ids=('paren_l', 'paren_r', 'slot.b_faces', 'net_tri'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='전개도를 접었을 때 면 ㅈㅊㅇ과 만나는 면을 모두 찾아 써 보세요.',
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
            id='net_tri',
            prompt='',
            x=210.0,
            y=92.0,
            width=480.0,
            height=260.0,
            widget={'kind': 'solid_3d',
             'mode': 'sandbox',
             'props': {'allowOverlayCompare': False,
                       'allowUnfoldNet': False,
                       'allowUnitCubeFill': False,
                       'initialView': 'net',
                       'lockCamera': True,
                       'lockView': True,
                       'solids': [{'baseAttachIndex': 1,
                                   'baseSides': 3,
                                   'color': '#C7D9EC',
                                   'dimensions': {'d': 3.0, 'h': 3.8, 'unit': 'cm', 'w': 5.0},
                                   'id': 'p3_net',
                                   'lateralWidths': [3.0, 5.0, 4.0],
                                   'netVertexLabels': ['ㄱ',
                                                       'ㅊ',
                                                       'ㅇ',
                                                       'ㅅ',
                                                       'ㄴ',
                                                       'ㄷ',
                                                       'ㅁ',
                                                       'ㅂ',
                                                       'ㅈ',
                                                       'ㄹ'],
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
            x=155.0,
            y=396.0,
            font_size=30,
            anchor='middle',
        ),
        BlankSlot(
            id='slot.b_faces',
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
             'width': 530.0},
            answer_key='면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ',
            x=185.0,
            y=360.0,
            width=530.0,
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
            x=745.0,
            y=396.0,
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
        id='S3_초등_6_002787',
        title='전개도에서 만나는 면 찾기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002787', 'problem_type': 'short_answer', 'metadata': {'title': '전개도에서 만나는 면 찾기', 'tags': [], 'question': '전개도를 접었을 때 면 ㅈㅊㅇ과 만나는 면을 모두 찾아 써 보세요.', 'required_layout_ids': ['net_tri'], 'extraction_confidence': 1.0, 'presentation_prompt': '전개도를 접었을 때 면 ㅈㅊㅇ과 만나는 면을 모두 찾아 써 보세요.'}, 'domain': {'objects': [{'id': 'net_tri', 'type': 'interactive_widget', 'properties': {'widget': {'kind': 'solid_3d', 'version': 1, 'mode': 'sandbox', 'props': {'solids': [{'id': 'p3_net', 'shape': 'prism', 'baseSides': 3, 'baseAttachIndex': 1, 'lateralWidths': [3.0, 5.0, 4.0], 'netVertexLabels': ['ㄱ', 'ㅊ', 'ㅇ', 'ㅅ', 'ㄴ', 'ㄷ', 'ㅁ', 'ㅂ', 'ㅈ', 'ㄹ'], 'dimensions': {'w': 5.0, 'd': 3.0, 'h': 3.8, 'unit': 'cm'}, 'color': '#C7D9EC', 'showDimensions': False, 'showHiddenEdges': True}], 'initialView': 'net', 'lockView': True, 'lockCamera': True, 'allowOverlayCompare': False, 'allowUnitCubeFill': False, 'allowUnfoldNet': False}}}, 'refs': [{'kind': 'slot', 'id': 'net_tri'}, {'kind': 'region', 'id': 'region.diagram'}], 'layout_required': True, 'confidence': 1.0}, {'id': 'paren_l', 'type': 'text', 'properties': {'text': '('}, 'refs': [{'kind': 'slot', 'id': 'paren_l'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'paren_r', 'type': 'text', 'properties': {'text': ')'}, 'refs': [{'kind': 'slot', 'id': 'paren_r'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.b_faces', 'type': 'blank', 'properties': {'prompt': '', 'placeholder': ''}, 'refs': [{'kind': 'slot', 'id': 'slot.b_faces'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '전개도를 접었을 때 면 ㅈㅊㅇ과 만나는 면을 모두 찾아 써 보세요.', 'width': 852, 'height': 80}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': {'slot.b_faces': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_faces', 'value': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}], 'answer_key': [{'slot_id': 'slot.b_faces', 'value': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}], 'presentation': {'mode': 'canvas_slots', 'canvas_bindings': {'slot.b_faces.blank': 0}}, 'explanation': '면 ㅈㅊㅇ은 삼각기둥의 밑면이고, 밑면과 만나는 면은 옆면이므로 전개도에서 옆면이 되는 면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ입니다.'}, 'prompt': '전개도를 접었을 때 면 ㅈㅊㅇ과 만나는 면을 모두 찾아 써 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002787', 'problem_type': 'short_answer', 'inputs': {'target_label': '전개도에서 만나는 면 찾기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': {'slot.b_faces': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}, 'unit': '', 'choices': [], 'blanks': [{'slot_id': 'slot.b_faces', 'value': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}], 'answer_key': [{'slot_id': 'slot.b_faces', 'value': '면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ'}], 'presentation': {'mode': 'canvas_slots', 'canvas_bindings': {'slot.b_faces.blank': 0}}, 'explanation': '면 ㅈㅊㅇ은 삼각기둥의 밑면이고, 밑면과 만나는 면은 옆면이므로 전개도에서 옆면이 되는 면 ㄱㄴㄷㅊ, 면 ㅊㄷㅁㅇ, 면 ㅇㅁㅂㅅ입니다.'}}
