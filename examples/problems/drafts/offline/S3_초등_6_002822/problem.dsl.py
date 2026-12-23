from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=900,
        height=600,
        coordinate_mode='logical',
    )
    regions = (
        Region(
            id='region.stem',
            role='stem',
            flow='vertical',
            slot_ids=('slot.question',),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text=('탕수육 만드는 방법과 튀김옷 재료입니다. 돼지고기는 400 g이고, 녹말가루는 고구마 녹말가루 140 g, 감자 녹말가루 40 g, 옥수수 녹말가루 '
             '20 g입니다. 돼지고기의 양에 대한 녹말가루의 양의 비를 구해 보세요.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=194.0,
            font_size=28,
            line_height=1.35,
            semantic_role='question',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_6_002822',
        title='돼지고기의 양에 대한 녹말가루의 양의 비',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002822', 'problem_type': 'short_answer', 'metadata': {'title': '돼지고기의 양에 대한 녹말가루의 양의 비', 'tags': [], 'question': '탕수육 만드는 방법과 튀김옷 재료입니다. 돼지고기는 400 g이고, 녹말가루는 고구마 녹말가루 140 g, 감자 녹말가루 40 g, 옥수수 녹말가루 20 g입니다. 돼지고기의 양에 대한 녹말가루의 양의 비를 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '탕수육 만드는 방법과 튀김옷 재료입니다. 돼지고기는 400 g이고, 녹말가루는 고구마 녹말가루 140 g, 감자 녹말가루 40 g, 옥수수 녹말가루 20 g입니다. 돼지고기의 양에 대한 녹말가루의 양의 비를 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '탕수육 만드는 방법과 튀김옷 재료입니다. 돼지고기는 400 g이고, 녹말가루는 고구마 녹말가루 140 g, 감자 녹말가루 40 g, 옥수수 녹말가루 20 g입니다. 돼지고기의 양에 대한 녹말가루의 양의 비를 구해 보세요.', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '200 : 400', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '튀김옷을 만드는 데 필요한 녹말가루의 양은 140 + 40 + 20 = 200 (g)이므로 돼지고기의 양에 대한 녹말가루의 양의 비는 200 : 400입니다.'}, 'prompt': '탕수육 만드는 방법과 튀김옷 재료입니다. 돼지고기는 400 g이고, 녹말가루는 고구마 녹말가루 140 g, 감자 녹말가루 40 g, 옥수수 녹말가루 20 g입니다. 돼지고기의 양에 대한 녹말가루의 양의 비를 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002822', 'problem_type': 'short_answer', 'inputs': {'target_label': '돼지고기의 양에 대한 녹말가루의 양의 비', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '200 : 400', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '튀김옷을 만드는 데 필요한 녹말가루의 양은 140 + 40 + 20 = 200 (g)이므로 돼지고기의 양에 대한 녹말가루의 양의 비는 200 : 400입니다.'}}
