from __future__ import annotations

from modu_math.dsl import Arrow, AvatarSlot, BlankSlot, Canvas, ChoiceSlot, Circle, CircleSlot, Constraint, Cube, DiagramTemplate, FractionAreaModel, Grid, Group, IconSlot, ImageSlot, LabelSlot, LineSlot, PathSlot, PolygonSlot, ProblemTemplate, RectSlot, Region, ShapeObject, TextBoxSlot, TextSlot, Triangle

def build_problem_template() -> ProblemTemplate:
    canvas = Canvas(
        width=640,
        height=316,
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
            slot_ids=('slot.expr_card',
             'slot.expr_mf.bar',
             'slot.expr_mf.whole',
             'slot.expr_mf.num',
             'slot.expr_mf.den',
             'slot.expr_op',
             'slot.expr_rhs'),
        ),
    )
    slots = (
        TextBoxSlot(
            id='slot.question',
            prompt='',
            text='다음 식과 계산한 값이 다른 것은 어느 것인가요?',
            style_role='body',
            x=24.0,
            y=16.0,
            width=592.0,
            height=54.0,
            font_size=26,
            line_height=1.35,
            semantic_role='question',
        ),
        RectSlot(
            id='slot.expr_card',
            prompt='',
            x=29.56,
            y=89.56,
            width=580.87,
            height=201.07,
            stroke='#22C55E',
            stroke_width=2.96,
            rx=24.58,
            ry=24.58,
            fill='#F0FDF4',
        ),
        TextSlot(
            id='slot.expr_mf.whole',
            prompt='',
            text='9',
            style_role='body',
            x=217.12,
            y=209.09,
            font_size=44,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='slot.expr_mf.num',
            prompt='',
            text='3',
            style_role='body',
            x=288.5,
            y=173.68,
            font_size=44,
            anchor='middle',
            fill='#1E293B',
        ),
        LineSlot(
            id='slot.expr_mf.bar',
            prompt='',
            x1=264.71,
            y1=190.1,
            x2=312.29,
            y2=190.1,
            stroke='#1E293B',
            stroke_width=2.33,
        ),
        TextSlot(
            id='slot.expr_mf.den',
            prompt='',
            text='4',
            style_role='body',
            x=288.5,
            y=234.67,
            font_size=44,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='slot.expr_op',
            prompt='',
            text='÷',
            style_role='body',
            x=371.38,
            y=205.74,
            font_size=44,
            anchor='middle',
            fill='#1E293B',
        ),
        TextSlot(
            id='slot.expr_rhs',
            prompt='',
            text='3',
            style_role='body',
            x=449.58,
            y=210.21,
            font_size=44,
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
        id='S3_초등_6_005543',
        title='대분수의 나눗셈과 같은 식 찾기',
        canvas=canvas,
        regions=regions,
        slots=slots,
        diagrams=diagrams,
        groups=groups,
        constraints=constraints,
    )

PROBLEM_TEMPLATE = build_problem_template()
