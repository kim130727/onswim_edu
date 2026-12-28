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
            text='빈칸 안에 알맞은 자연수를 써넣으세요. 빈칸에 들어갈 자연수 이하인 두 자리 수는 모두 8개야.',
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
        id='S3_초등_5_002861',
        title='S3_초등_5_002861',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()

SEMANTIC_OVERRIDE = {'problem_id': 'S3_초등_5_002861', 'problem_type': 'short_answer', 'metadata': {'title': 'S3_초등_5_002861', 'tags': [], 'question': '빈칸 안에 알맞은 자연수를 써넣으세요. 빈칸에 들어갈 자연수 이하인 두 자리 수는 모두 8개야.', 'required_layout_ids': [], 'extraction_confidence': 1.0, 'presentation_prompt': '빈칸 안에 알맞은 자연수를 써넣으세요. 빈칸에 들어갈 자연수 이하인 두 자리 수는 모두 8개야.'}, 'domain': {'objects': [{'id': 'slot.answer_prompt', 'type': 'text', 'properties': {'text': '(          )', 'width': 170.0, 'height': 38.0}, 'refs': [{'kind': 'slot', 'id': 'slot.answer_prompt'}, {'kind': 'region', 'id': 'region.diagram'}], 'confidence': 1.0}, {'id': 'slot.question', 'type': 'question', 'properties': {'text': '빈칸 안에 알맞은 자연수를 써넣으세요. 빈칸에 들어갈 자연수 이하인 두 자리 수는 모두 8개야.', 'width': 820.0, 'height': 120.0}, 'refs': [{'kind': 'slot', 'id': 'slot.question'}, {'kind': 'region', 'id': 'region.stem'}], 'confidence': 1.0}], 'relations': [], 'confidence': 1.0}, 'answer': {'value': '17', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': []}, 'prompt': '빈칸 안에 알맞은 자연수를 써넣으세요. 빈칸에 들어갈 자연수 이하인 두 자리 수는 모두 8개야.'}
SOLVABLE = {'schema': 'modu.solvable.v1.2', 'problem_id': 'S3_초등_5_002861', 'problem_type': 'short_answer', 'inputs': {'target_label': 'S3_초등_5_002861', 'unit': ''}, 'given': [], 'target': {'ref': 'answer', 'type': 'short_answer'}, 'method': 'authored', 'plan': [], 'steps': [], 'checks': [], 'answer': {'value': '17', 'unit': '', 'choices': [], 'blanks': [], 'answer_key': []}}
