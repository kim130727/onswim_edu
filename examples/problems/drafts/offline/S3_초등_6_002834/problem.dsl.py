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
            text=('어느 제과점에서 하루 동안 만들어서 판매한 빵의 수를 조사하여 표로 정리한 것입니다. 판매율이 높은 빵부터 차례대로 써 보세요. 식빵: 만든 개수 '
             '50개, 판매한 개수 43개 / 카스텔라: 만든 개수 20개, 판매한 개수 18개 / 단팥빵: 만든 개수 25개, 판매한 개수 20개'),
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
        id='S3_초등_6_002834',
        title='빵의 판매율 비교',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_6_002834', 'problem_type': 'short_answer', 'metadata': {'title': '빵의 판매율 비교', 'tags': [], 'question': '어느 제과점에서 하루 동안 만들어서 판매한 빵의 수를 조사하여 표로 정리한 것입니다. 판매율이 높은 빵부터 차례대로 써 보세요. 식빵: 만든 개수 50개, 판매한 개수 43개 / 카스텔라: 만든 개수 20개, 판매한 개수 18개 / 단팥빵: 만든 개수 25개, 판매한 개수 20개', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '어느 제과점에서 하루 동안 만들어서 판매한 빵의 수를 조사하여 표로 정리한 것입니다. 판매율이 높은 빵부터 차례대로 써 보세요. 식빵: 만든 개수 50개, 판매한 개수 43개 / 카스텔라: 만든 개수 20개, 판매한 개수 18개 / 단팥빵: 만든 개수 25개, 판매한 개수 20개'}, 'domain': {'objects': [{'id': 'slot.question', 'type': 'question', 'properties': {'text': '어느 제과점에서 하루 동안 만들어서 판매한 빵의 수를 조사하여 표로 정리한 것입니다. 판매율이 높은 빵부터 차례대로 써 보세요. 식빵: 만든 개수 50개, 판매한 개수 43개 / 카스텔라: 만든 개수 20개, 판매한 개수 18개 / 단팥빵: 만든 개수 25개, 판매한 개수 20개', 'width': 852, 'height': 232}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '카스텔라, 식빵, 단팥빵', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '판매율 = (판매한 개수) ÷ (만든 개수) × 100입니다. 식빵: 43/50 × 100 = 86%, 카스텔라: 18/20 × 100 = 90%, 단팥빵: 20/25 × 100 = 80%이므로 판매율이 높은 순서는 카스텔라, 식빵, 단팥빵입니다.'}, 'prompt': '어느 제과점에서 하루 동안 만들어서 판매한 빵의 수를 조사하여 표로 정리한 것입니다. 판매율이 높은 빵부터 차례대로 써 보세요. 식빵: 만든 개수 50개, 판매한 개수 43개 / 카스텔라: 만든 개수 20개, 판매한 개수 18개 / 단팥빵: 만든 개수 25개, 판매한 개수 20개'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_6_002834', 'problem_type': 'short_answer', 'inputs': {'target_label': '빵의 판매율 비교', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '카스텔라, 식빵, 단팥빵', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': [], 'explanation': '판매율 = (판매한 개수) ÷ (만든 개수) × 100입니다. 식빵: 43/50 × 100 = 86%, 카스텔라: 18/20 × 100 = 90%, 단팥빵: 20/25 × 100 = 80%이므로 판매율이 높은 순서는 카스텔라, 식빵, 단팥빵입니다.'}}
