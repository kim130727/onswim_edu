from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from modu_math.avatar import (
    encode_avatar_uri,
    parse_avatar_uri,
    render_avatar_data_uri,
    render_avatar_svg,
)
from modu_math.dsl import (
    AvatarSlot,
    Canvas,
    ProblemTemplate,
    Region,
    compile_problem_template_to_layout,
    compile_problem_template_to_semantic,
)
from modu_math.dsl.exporter import export_layout_to_dsl_source, problem_template_from_layout
from modu_math.renderer.compiler import compile_renderer_json


def test_avatar_slot_dsl_roundtrip_and_compactness():
    slot = AvatarSlot(
        id="slot.avatar.1",
        framing="upper",
        skin="golden_tan",
        hair="bob",
        hair_color="espresso",
        eyes="sparkle",
        eyebrows="raised",
        nose="dot",
        mouth="grin",
        glasses="round",
        accessory="star_pin",
        pose="cheering",
        cloth_color="rose",
        x=100,
        y=110,
        width=140,
        height=160,
    )
    tpl = ProblemTemplate(
        id="test_avatar",
        title="Avatar Test",
        canvas=Canvas(width=800, height=600),
        regions=(Region(id="region.diagram", role="diagram", slot_ids=("slot.avatar.1",)),),
        slots=(slot,),
    )

    layout = compile_problem_template_to_layout(tpl)
    assert layout["slots"][0]["kind"] == "avatar"

    dsl_code = export_layout_to_dsl_source(layout)
    assert "AvatarSlot(" in dsl_code
    assert "data:image" not in dsl_code
    assert len(dsl_code) < 2000

    semantic = compile_problem_template_to_semantic(tpl)
    assert semantic["domain"]["objects"][0]["type"] == "avatar_slot"

    tpl2 = problem_template_from_layout(layout)
    assert isinstance(tpl2.slots[0], AvatarSlot)
    assert tpl2.slots[0].hair == "bob"
    assert tpl2.slots[0].glasses == "round"
    assert tpl2.slots[0].accessory == "star_pin"

    draw = compile_renderer_json(layout)
    img_el = [e for e in draw["elements"] if e["type"] == "image"][0]
    spec = img_el["attributes"]["data-avatar-spec"]
    assert spec.startswith("avatar://v1?")
    assert len(spec) < 180
    assert img_el["attributes"]["href"].startswith("data:image/svg+xml;base64,")

    svg = render_avatar_svg(parse_avatar_uri(spec))
    assert svg.startswith("<svg ")
    assert len(svg) < 6000


def test_avatar_uri_encode_decode_minimal():
    uri = encode_avatar_uri({"hair": "spiky", "glasses": "sunglasses"})
    assert uri == "avatar://v1?hair=spiky&glasses=sunglasses"
    assert len(uri) < 50
    parsed = parse_avatar_uri(uri)
    assert parsed["hair"] == "spiky"
    assert parsed["glasses"] == "sunglasses"
    assert parsed["framing"] == "upper"
    assert render_avatar_data_uri(parsed).startswith("data:image/svg+xml;base64,")


def test_dsl_patch_inserts_avatar_slot_without_base64():
    import libcst as cst
    from modu_math_web.editor.services.dsl_patch import _ensure_dsl_import, _slot_call_from_value

    call = _slot_call_from_value(
        "slot.avatar.1",
        {
            "kind": "avatar",
            "prompt": "",
            "content": {
                "framing": "upper",
                "skin": "warm_peach",
                "hair": "bob",
                "hair_color": "espresso",
                "eyes": "sparkle",
                "eyebrows": "soft",
                "nose": "curve",
                "mouth": "smile",
                "pose": "thinking",
                "cloth_color": "rose",
                "x": 100,
                "y": 110,
                "width": 140,
                "height": 160,
            },
        },
    )
    mod = cst.parse_module("from modu_math.dsl import Canvas, TextSlot\n")
    mod = _ensure_dsl_import(mod, "AvatarSlot")
    code = mod.code + cst.Module(body=[cst.SimpleStatementLine([cst.Expr(call)])]).code
    assert "AvatarSlot" in code
    assert "data:image" not in code
