from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, InteractiveWidgetSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=860,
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
            slot_ids=('slot.answer_prompt',),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text=('딸기파이 한 판을 만드는 데 딸기 370 g이 필요합니다. 가게에서 딸기를 100 g 단위로 판매한다면 딸기파이 한 판을 만들기 위해 딸기를 최소 몇 '
             'g 사야 하는지 구해 보세요.'),
            style_role='body',
            x=40.0,
            y=20.0,
            width=820.0,
            height=120.0,
            font_size=22,
            semantic_role='question',
        ),
        TextBoxSlot(
            id='slot.answer_prompt',
            prompt='',
            text='(          )',
            style_role='body',
            x=289.75,
            y=158.0,
            width=280.5,
            height=62.7,
            font_size=36,
            align='right',
            valign='middle',
        ),
    )
    diagrams = (
    )
    groups = (
    )
    constraints = (
    )
    return ProblemTemplate(
        id='S3_초등_5_002866',
        title='S3_초등_5_002866',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_5_002866', 'problem_type': 'short_answer', 'metadata': {'title': 'S3_초등_5_002866', 'tags': [], 'question': '딸기파이 한 판을 만드는 데 딸기 370 g이 필요합니다. 가게에서 딸기를 100 g 단위로 판매한다면 딸기파이 한 판을 만들기 위해 딸기를 최소 몇 g 사야 하는지 구해 보세요.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '딸기파이 한 판을 만드는 데 딸기 370 g이 필요합니다. 가게에서 딸기를 100 g 단위로 판매한다면 딸기파이 한 판을 만들기 위해 딸기를 최소 몇 g 사야 하는지 구해 보세요.'}, 'domain': {'objects': [{'id': 'slot.answer_prompt', 'type': 'text', 'properties': {'text': '(          )', 'width': 170.0, 'height': 38.0}, 'refs': [{'kind': 'slot', 'id': 'slot.answer_prompt'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '딸기파이 한 판을 만드는 데 딸기 370 g이 필요합니다. 가게에서 딸기를 100 g 단위로 판매한다면 딸기파이 한 판을 만들기 위해 딸기를 최소 몇 g 사야 하는지 구해 보세요.', 'width': 820.0, 'height': 120.0}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '400', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': []}, 'prompt': '딸기파이 한 판을 만드는 데 딸기 370 g이 필요합니다. 가게에서 딸기를 100 g 단위로 판매한다면 딸기파이 한 판을 만들기 위해 딸기를 최소 몇 g 사야 하는지 구해 보세요.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_5_002866', 'problem_type': 'short_answer', 'inputs': {'target_label': 'S3_초등_5_002866', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '400', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': []}}
