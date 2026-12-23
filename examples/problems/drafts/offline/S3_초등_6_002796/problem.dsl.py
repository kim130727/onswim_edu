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
            text=('6.93 ÷ 3을 계산한 것입니다. □ 안에 알맞은 수를 써넣으세요. 방법 1: 6.93 ÷ 3 = □/100 ÷ 3 = (□ ÷ 3)/100 = '
             '□/100 = □. 방법 2: 693 ÷ 3 = □이고, 6.93은 693의 1/100배이므로 6.93 ÷ 3 = □이며, 몫도 1/100배, 즉 '
             '□배가 됩니다.'),
            style_role='body',
            x=24.0,
            y=8.0,
            width=852.0,
            height=232.0,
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
        id='S3_초등_6_002796',
        title='6.93 ÷ 3 계산하기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002796', 'problem_type': 'short_answer', 'metadata': {'title': '6.93 ÷ 3 계산하기', 'tags': [], 'question': '6.93 ÷ 3을 계산한 것입니다. □ 안에 알맞은 수를 써넣으세요. 방법 1: 6.93 ÷ 3 = □/100 ÷ 3 = (□ ÷ 3)/100 = □/100 = □. 방법 2: 693 ÷ 3 = □이고, 6.93은 693의 1/100배이므로 6.93 ÷ 3 = □이며, 몫도 1/100배, 즉 □배가 됩니다.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '6.93 ÷ 3을 계산한 것입니다. □ 안에 알맞은 수를 써넣으세요. 방법 1: 6.93 ÷ 3 = □/100 ÷ 3 = (□ ÷ 3)/100 = □/100 = □. 방법 2: 693 ÷ 3 = □이고, 6.93은 693의 1/100배이므로 6.93 ÷ 3 = □이며, 몫도 1/100배, 즉 □배가 됩니다.'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '6.93 ÷ 3을 계산한 것입니다. □ 안에 알맞은 수를 써넣으세요. 방법 1: 6.93 ÷ 3 = □/100 ÷ 3 = (□ ÷ 3)/100 = □/100 = □. 방법 2: 693 ÷ 3 = □이고, 6.93은 693의 1/100배이므로 6.93 ÷ 3 = □이며, 몫도 1/100배, 즉 □배가 됩니다.', 'width': 852, 'height': 232}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '693, 693, 231, 2.31, 231, 2.31, 1/100', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '방법 1: 6.93 = 693/100이므로 6.93 ÷ 3 = 693/100 ÷ 3 = (693 ÷ 3)/100 = 231/100 = 2.31입니다. 방법 2: 693 ÷ 3 = 231이고 6.93은 693의 1/100배이므로 몫도 1/100배가 되어 6.93 ÷ 3 = 2.31입니다.'}, 'prompt': '6.93 ÷ 3을 계산한 것입니다. □ 안에 알맞은 수를 써넣으세요. 방법 1: 6.93 ÷ 3 = □/100 ÷ 3 = (□ ÷ 3)/100 = □/100 = □. 방법 2: 693 ÷ 3 = □이고, 6.93은 693의 1/100배이므로 6.93 ÷ 3 = □이며, 몫도 1/100배, 즉 □배가 됩니다.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002796', 'problem_type': 'short_answer', 'inputs': {'target_label': '6.93 ÷ 3 계산하기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '693, 693, 231, 2.31, 231, 2.31, 1/100', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '방법 1: 6.93 = 693/100이므로 6.93 ÷ 3 = 693/100 ÷ 3 = (693 ÷ 3)/100 = 231/100 = 2.31입니다. 방법 2: 693 ÷ 3 = 231이고 6.93은 693의 1/100배이므로 몫도 1/100배가 되어 6.93 ÷ 3 = 2.31입니다.'}}
