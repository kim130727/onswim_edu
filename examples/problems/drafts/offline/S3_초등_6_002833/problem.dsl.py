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
            text=('여러 가지 공을 할인하여 팔고 있습니다. 빈칸에 알맞은 할인율을 써넣으세요. 축구공: 원래 가격 20000원, 판매 가격 16000원 / 배구공: 원래 '
             '가격 16000원, 판매 가격 12000원 / 농구공: 원래 가격 25000원, 판매 가격 17500원'),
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
        id='S3_초등_6_002833',
        title='공의 할인율 구하기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002833', 'problem_type': 'short_answer', 'metadata': {'title': '공의 할인율 구하기', 'tags': [], 'question': '여러 가지 공을 할인하여 팔고 있습니다. 빈칸에 알맞은 할인율을 써넣으세요. 축구공: 원래 가격 20000원, 판매 가격 16000원 / 배구공: 원래 가격 16000원, 판매 가격 12000원 / 농구공: 원래 가격 25000원, 판매 가격 17500원', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '여러 가지 공을 할인하여 팔고 있습니다. 빈칸에 알맞은 할인율을 써넣으세요. 축구공: 원래 가격 20000원, 판매 가격 16000원 / 배구공: 원래 가격 16000원, 판매 가격 12000원 / 농구공: 원래 가격 25000원, 판매 가격 17500원'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '여러 가지 공을 할인하여 팔고 있습니다. 빈칸에 알맞은 할인율을 써넣으세요. 축구공: 원래 가격 20000원, 판매 가격 16000원 / 배구공: 원래 가격 16000원, 판매 가격 12000원 / 농구공: 원래 가격 25000원, 판매 가격 17500원', 'width': 852, 'height': 194}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '20, 25, 30', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '할인율 = (할인 금액) ÷ (원래 가격) × 100입니다. 축구공: 4000/20000 × 100 = 20%, 배구공: 4000/16000 × 100 = 25%, 농구공: 7500/25000 × 100 = 30%입니다.'}, 'prompt': '여러 가지 공을 할인하여 팔고 있습니다. 빈칸에 알맞은 할인율을 써넣으세요. 축구공: 원래 가격 20000원, 판매 가격 16000원 / 배구공: 원래 가격 16000원, 판매 가격 12000원 / 농구공: 원래 가격 25000원, 판매 가격 17500원'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002833', 'problem_type': 'short_answer', 'inputs': {'target_label': '공의 할인율 구하기', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '20, 25, 30', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '할인율 = (할인 금액) ÷ (원래 가격) × 100입니다. 축구공: 4000/20000 × 100 = 20%, 배구공: 4000/16000 × 100 = 25%, 농구공: 7500/25000 × 100 = 30%입니다.'}}
