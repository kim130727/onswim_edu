import pytest

from modu_math.dsl import (
    Arrow, Circle, Cube, FractionAreaModel, Grid, Triangle, circle_paper_slot,
    compass_on_ruler_slots, compass_slots, fraction_slots, ruler_slots, table_slots,
)
from modu_math.dsl.compiler_to_layout import _normalize_shape_object


@pytest.mark.parametrize("obj", [
    Arrow("a", direction="diagonal"), Circle("c", mark_center=1), Cube("b", perspective="unknown"),
    Triangle("t", variant="square"), Grid("g", rows=0), FractionAreaModel("f", shaded=4, partitions=3),
])
def test_invalid_diagram_object(obj):
    with pytest.raises(ValueError, match="INVALID_"):
        _normalize_shape_object(obj)


@pytest.mark.parametrize("factory,kwargs", [
    (ruler_slots, dict(x=0, y=0, units=0)),
    (ruler_slots, dict(x=0, y=0, unit_width=float("nan"))),
    (compass_on_ruler_slots, dict(x=0, y=0, pencil_mark=4)),
    (compass_slots, dict(hinge_x=0, hinge_y=0, needle_x=3, needle_y=3, pencil_x=3, pencil_y=3)),
    (table_slots, dict(x=0, y=0, col_widths=[10], row_heights=[20], cells=[["a", "lost"]])),
    (circle_paper_slot, dict(cx=0, cy=0, r=0)),
])
def test_invalid_tool_input(factory, kwargs):
    with pytest.raises(ValueError, match="INVALID_"):
        factory("tool", **kwargs)


def test_fraction_dsl_rejects_zero_denominator():
    with pytest.raises(ValueError, match="ZERO_DENOMINATOR"):
        fraction_slots(id_prefix="f", x=40, numerator_y=10, denominator_y=50,
                       numerator="1", denominator="0")
