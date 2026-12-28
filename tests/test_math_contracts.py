import pytest

from modu_math_web.problem_bank.editor_core import compile_author_spec, compile_layout_patches


def make(slots, value="12", **kwargs):
    return compile_author_spec("test", {"prompt": "Area?", "slots": slots, "auto_fit": False,
                                       "answer": {"value": value, "unit": "cm²"}, **kwargs})


RECT = dict(id="figure", kind="rect", x=60, y=150, width=120, height=160)
AREA = dict(object="rectangle", slot_id="figure", operation="area", width=3, height=4, unit="cm")


@pytest.mark.parametrize("slot,code", [
    (dict(RECT, width=0), "INVALID_SIZE"),
    (dict(RECT, semantic_role="square"), "SQUARE_DISTORTED"),
    (dict(kind="circle", r=-1), "INVALID_SIZE"),
    (dict(kind="polygon", points=[[0, 0], [1, 1], [2, 2]]), "DEGENERATE_POLYGON"),
    (dict(kind="line", x1=20, y1=20, x2=20, y2=20), "ZERO_LENGTH"),
])
def test_invalid_geometry(slot, code):
    with pytest.raises(ValueError, match=code):
        make([slot])


def test_selection_and_independent_area():
    make([RECT], math=AREA)
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        make([RECT], "13", math=AREA)
    with pytest.raises(ValueError, match="UNIT_MISMATCH"):
        make([RECT], math=dict(AREA, unit="m"))
    lines = [dict(kind="line", id=f"edge{i}", x1=10, y1=20+i, x2=20, y2=20+i) for i in range(4)]
    with pytest.raises(ValueError, match="COMPONENT_REQUIRED"):
        make(lines, math=AREA)
    make(lines, math=dict(AREA, mode="construction", reason="draw edges separately"))


@pytest.mark.parametrize("shape,dimensions,correct,wrong", [
    (dict(kind="polygon", points=[[100, 100], [100, 220], [300, 220]]),
     dict(object="triangle", base=5, height=3), "7.5", "15"),
    (dict(kind="circle", cx=200, cy=200, r=100),
     dict(object="circle", radius=5, pi="3.14"), "78.5", "25"),
])
def test_area_measurements_use_declared_lengths(shape, dimensions, correct, wrong):
    intent = dict(dimensions, slot_id="figure", unit="cm", operation="area")
    slots = [dict(shape, id="figure")]
    make(slots, correct, math=intent)
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        make(slots, wrong, math=intent)
    with pytest.raises(ValueError, match="UNIT_MISMATCH"):
        make(slots, correct, math=dict(intent, unit="m"))
    with pytest.raises(ValueError, match="UNSUPPORTED_OPERATION"):
        make(slots, correct, math=dict(intent, operation="perimeter"))
    if intent["object"] == "circle":
        with pytest.raises(ValueError, match="INVALID_PI"):
            make(slots, correct, math=dict(intent, pi="3.141"))


def test_overlapping_inputs():
    blank = dict(kind="blank", x=150, y=150, width=100, height=50)
    with pytest.raises(ValueError, match="INPUT_OVERLAP"):
        make([blank, dict(blank, x=160)])


def test_distorted_square_edit_rejected():
    base = make([dict(RECT, height=120)], math=dict(object="square", slot_id="figure"))
    patch = {"op": "update", "target": "figure", "value": {"width": 170}}
    with pytest.raises(ValueError, match="SQUARE_DISTORTED"):
        compile_layout_patches(base, [patch])


def test_shape_normalization_and_translation():
    shape = {"id": "s", "kind": "square", "side": 50, "x": 90, "y": 180}
    base = make([shape])
    assert shape["kind"] == "square"
    moved, _ = compile_layout_patches(base, [{"op": "update", "target": "s", "value": {"x": 150}}])
    slot = next(s for s in moved["layout"]["slots"] if s["id"] == "s")
    assert slot["kind"] == "rect" and slot["content"]["width"] == slot["content"]["height"] == 50
    with pytest.raises(ValueError, match="CONFLICTING_SIZE"):
        make([dict(shape, height=100)])


def test_safe_alias_repair_rechecks_geometry():
    from modu_math.pipeline.author_contracts import prepare_slots
    slots = [{"kind": "circle", "radius": 5},
             {"kind": "polygon", "points": [[0, 0], [2, 0], [2, 3], [0, 0]]}]
    normalized, report = prepare_slots(slots)
    assert len(report["repairs"]) == 2
    assert normalized[0]["r"] == 5 and len(normalized[1]["points"]) == 3
    assert "r" not in slots[0] and len(slots[1]["points"]) == 4
    assert prepare_slots(normalized)[1]["repairs"] == []
    with pytest.raises(ValueError, match="CONFLICTING_SIZE"):
        prepare_slots([dict(slots[0], r=6)])


@pytest.mark.parametrize("prompt,answer", [("1+2", "3"), ("4−7", "-3"), ("1.2×5", "6"), ("1÷2", "1/2")])
def test_arithmetic(prompt, answer):
    make([], answer, prompt=prompt)
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        make([], "999", prompt=prompt)


def test_number_line_edit():
    base = make([dict(id="n", kind="number_line", divisions=3)])
    with pytest.raises(ValueError, match="UNEVEN_TICKS"):
        compile_layout_patches(base, [{"op": "update", "target": "n.tick_1", "value": {"x1": 120}}])


def test_correct_ratio_and_declared_transforms():
    from modu_math.pipeline.math_contracts import layout_math

    base = make([dict(RECT, height=120)], math=dict(object="square", slot_id="figure"))
    square = next(s["content"] for s in base["layout"]["slots"] if s["id"] == "figure")
    square["transform"] = "translate(10 20) rotate(35) scale(2)"
    layout_math(base["semantic"], base["layout"])
    square["transform"] = "scale(2,3)"
    with pytest.raises(ValueError, match="INVALID_TRANSFORM"):
        layout_math(base["semantic"], base["layout"])


def test_independent_perimeter_and_korean_question():
    make([RECT], math=dict(AREA, width="1/2", operation="perimeter"),
         answer={"value": "9", "unit": "cm"})
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        make([], "3", prompt="2 + 2는 얼마인가요?")


@pytest.mark.parametrize("kind,props", [
    ("graph_2d", {"yAxis": {"min": 8, "max": 2}}),
    ("graph_2d", {"xAxis": {"categories": ["a", "b"]}, "series": [{"values": [1]}]}),
    ("geometry_2d", {"preset": "circle", "points": [{"x": 2, "y": 2}, {"x": 2, "y": 2}]}),
    ("voxel_3d", {"baseBlocks": [[0, 0, 0], [0, 0, 0]]}),
    ("solid_3d", {"solids": [{"shape": "cube", "dimensions": {"w": 2, "h": 3, "d": 2}}]}),
    ("protractor_2d", {"protractor": {"radius": 0}}),
])
def test_invalid_widget_properties(kind, props):
    from modu_math.pipeline.math_contracts import layout_math

    widget = {"kind": kind, "props": {}}
    layout = {"slots": [{"id": "w", "kind": "interactive_widget", "content": {"widget": widget}}]}
    layout_math({}, layout)
    widget["props"] = props
    with pytest.raises(ValueError, match="INVALID_WIDGET"):
        layout_math({}, layout)


@pytest.mark.parametrize("kind,props", [
    ("graph_2d", {"xAxis": {"categories": ["a", "b"]}, "series": [{"values": [1, None]}]}),
    ("geometry_2d", {"preset": "circle", "points": [{"x": 2, "y": 2}, {"x": 3, "y": 2}]}),
    ("voxel_3d", {"gridCols": 3, "maxLayers": 1, "gridRows": 2, "baseBlocks": [[2, 0, 1]]}),
    ("solid_3d", {"solids": [{"shape": "cube", "dimensions": {"w": 2, "h": 2, "d": 2}}]}),
    ("protractor_2d", {"protractor": {"radius": 80}}),
])
def test_nested_widget(kind, props):
    from modu_math.pipeline.widget_contracts import renderer_widgets

    widget = {"type": "interactive_widget", "widget": {"kind": kind, "props": props}}
    renderer_widgets({"elements": [{"type": "group", "elements": [widget]}]})


@pytest.mark.parametrize("prompt,expected", [
    ("사과가 한 상자에 6개씩 4상자 있습니다. 5개를 먹었습니다. 남은 사과는 몇 개인가요?", "19"),
    ("연필 15자루와 9자루를 4명에게 똑같이 나누어 주면 한 명당 몇 자루인가요?", "6"),
    ("한 개에 1,200원인 공책을 3개 사고 5,000원을 냈습니다. 거스름돈은 얼마인가요?", "1400"),
])
def test_two_step_word_problem(prompt, expected):
    from modu_math.pipeline.math_contracts import independent_answer
    assert independent_answer({"prompt": prompt, "answer": {"value": expected}}) == "word_template"
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        independent_answer({"prompt": prompt, "answer": {"value": "9999"}})


def test_word_expression_bound_to_prompt():
    prompt = "물 1.5 L가 든 병 4개 중 2 L를 마시고 남은 물을 5명이 똑같이 나누면?"
    spec = {"operation": "word_problem", "expression": ["/", ["-", ["*", 0, 1], 2], 3], "unit": "L"}
    make([], prompt=prompt, math=spec, answer={"value": "4/5", "unit": "L"})
    with pytest.raises(ValueError, match="ANSWER_MISMATCH"):
        make([], prompt=prompt.replace("5명이", "4명이"), math=spec, answer={"value": "4/5", "unit": "L"})
    with pytest.raises(ValueError, match="INVALID_EXPRESSION"):
        make([], prompt=prompt, math=dict(spec, expression=["+", 0, 100]))
