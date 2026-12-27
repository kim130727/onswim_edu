import json

import pytest

from modu_math.layout.document import MathDocument


@pytest.fixture
def bundle():
    layout = {
        "schema": "modu.layout.v1", "problem_id": "p",
        "canvas": {"width": 900, "height": 450},
        "regions": [
            {"id": "q", "role": "stem", "flow": "vertical", "slot_ids": ["prompt"]},
            {"id": "g", "role": "diagram", "flow": "absolute", "slot_ids": ["w", "b", "box"]},
        ],
        "reading_order": ["q", "prompt", "g", "w", "b", "box"],
        "groups": [], "constraints": [], "diagrams": [],
        "slots": [
            {"id": "box", "kind": "blank", "prompt": "", "content": {"decorative": True}},
            {"id": "b", "kind": "blank", "prompt": "", "content": {
                "interaction": {"type": "input", "include_in_submission": True}}},
            {"id": "prompt", "kind": "text_box", "prompt": "", "content": {"text": "넓이?", "x": 0, "y": 0, "width": 300, "height": 40}},
            {"id": "w", "kind": "interactive_widget", "prompt": "", "source_ref": "solid",
             "content": {"x": 10, "y": 20, "width": 100, "height": 50, "widget": {"id": "solid"}}},
        ],
    }
    return layout, {"problem_id": "p", "problem_type": "short_answer",
                    "answer": {"blanks": [{"slot_id": "b", "value": "secret"}]}}


def test_document_roundtrip(bundle):
    layout, semantic = bundle
    doc = MathDocument(layout, semantic)
    assert [b.kind for b in doc.blocks] == ["paragraph", "graphic"]
    assert doc.blocks[1].slot_ids == ("w", "b", "box")
    assert doc.blocks[1].input_slots == ("b",)
    assert "secret" not in json.dumps(doc.describe())
    restored = json.loads(json.dumps(doc.to_layout()))
    assert restored == layout
    restored["slots"].clear()
    assert doc.to_layout() == layout
    assert doc.widget_patch("w", 1) == {}


def test_widget_edit(bundle):
    layout, semantic = bundle
    doc = MathDocument(layout, semantic)
    patch = doc.widget_patch("w", 2)
    assert patch == {"version": 1, "slots": {"w": {"width": 200, "height": 100}}}
    edited = doc.apply_patch(patch, semantic)
    assert edited.to_layout()["slots"][-1]["content"]["width"] == 200
    assert edited.describe() == doc.describe()
    assert layout["slots"][-1]["content"]["width"] == 100
    for bad in (0, -1, float("nan"), True, float("inf")):
        with pytest.raises(ValueError):
            doc.widget_patch("w", bad)
    for change in ({"width": 200}, {"widget": {}}, {"width": 200, "height": 50}):
        with pytest.raises(ValueError):
            doc.apply_patch({"version": 1, "slots": {"w": change}}, semantic)


@pytest.mark.parametrize("case", ["orphan", "duplicate", "order", "decorative", "deleted", "id", "unknown"])
def test_invalid_document(bundle, case):
    layout, semantic = bundle
    if case == "orphan":
        layout["regions"][1]["slot_ids"].remove("w")
    elif case == "duplicate":
        layout["regions"][0]["slot_ids"].append("w")
    elif case == "order":
        layout["reading_order"].reverse()
    elif case == "decorative":
        semantic["answer"]["blanks"][0]["slot_id"] = "box"
    elif case == "deleted":
        semantic["answer"]["blanks"].clear()
    elif case == "id":
        semantic["problem_id"] = "other"
    else:
        layout["regions"][0]["flow"] = "unknown"
    with pytest.raises(ValueError):
        MathDocument(layout, semantic)


def test_choices_and_external_answer(bundle):
    layout, semantic = bundle
    layout["slots"][1]["content"] = {"decorative": True}
    semantic["answer"] = {"value": "secret", "unit": "cm²"}
    assert MathDocument(layout, semantic).blocks[-1].kind == "answer_field"
    semantic["problem_type"] = "multiple_choice"
    semantic["answer"]["choices"] = [{"id": "a", "slot_id": "w"}, {"id": "c"}]
    doc = MathDocument(layout, semantic)
    assert doc.blocks[-1].kind == "choices"
    assert doc.choice_refs == (("a", "w"), ("c", None))
    semantic["answer"]["choices"][0]["slot_id"] = "missing"
    with pytest.raises(ValueError):
        MathDocument(layout, semantic)


def test_unlisted_graphic_edges_only(bundle):
    # S3_초등_6_005588 has 40 extra line objects after the final label.
    layout, semantic = bundle
    layout["regions"][1]["slot_ids"].append("edge")
    layout["slots"].append({"id": "edge", "kind": "line", "prompt": "",
                            "content": {"x1": 0, "y1": 0, "x2": 3, "y2": 4}})
    doc = MathDocument(layout, semantic)
    assert doc.to_layout() == layout
    assert doc.describe()["unlisted_edges"] == ["edge"]
    layout["slots"][-1].update(kind="path", content={"d": "M0 0 L1 1", "fill": "none"})
    assert MathDocument(layout, semantic).to_layout() == layout
    layout["slots"][-1]["content"]["fill"] = "red"
    with pytest.raises(ValueError):
        MathDocument(layout, semantic)
    layout["slots"][-1]["content"]["fill"] = "none"
    layout["reading_order"].remove("b")
    with pytest.raises(ValueError):
        MathDocument(layout, semantic)


def test_flow_and_viewport(bundle):
    doc = MathDocument(*bundle)
    flow = doc.flow(360)
    assert flow[0]["paragraphs"] == [("prompt", "넓이?")]
    assert flow[1]["size"] == (360, 180)
    assert flow[1]["paint_order"] == ["box", "b", "w"]
    assert flow[1]["input_slots"] == ("b",)
    assert doc.flow(1200)[1]["size"] == (900, 450)
    with pytest.raises(ValueError):
        doc.flow(0)
    assert "secret" not in json.dumps(flow)
    assert doc.to_layout() == bundle[0]


def test_widget_move_and_svg_scene(bundle):
    layout, semantic = bundle
    doc = MathDocument(*bundle)
    assert doc.widget_move_patch("w", 0, 0) == {}
    move = doc.widget_move_patch("w", 15, -5)
    assert move == {"version": 1, "slots": {"w": {"x": 25, "y": 15}}}
    moved = doc.apply_patch(move, semantic)
    assert moved.to_layout()["slots"][-1]["content"]["x"] == 25
    assert moved.to_layout()["slots"][-1]["content"]["y"] == 15
    assert moved.describe() == doc.describe()
    assert layout["slots"][-1]["content"]["x"] == 10
    for bad in (float("nan"), float("inf"), True):
        with pytest.raises(ValueError):
            doc.widget_move_patch("w", bad, 0)
    with pytest.raises(ValueError):
        doc.apply_patch({"version": 1, "slots": {"w": {"x": 25}}}, semantic)

    scene = doc.svg_scene()
    assert scene["viewBox"] == "0 0 900 450"
    assert len(scene["layers"]) == 1
    assert scene["layers"][0]["paint_order"] == ["box", "b", "w"]
    assert scene["layers"][0]["reading_order"] == ["w", "b", "box"]
    assert [o["id"] for o in scene["layers"][0]["objects"]] == ["box", "b", "w"]
    assert "secret" not in json.dumps(scene)


def test_inventory_and_sample(tmp_path):
    from scripts.audit_math_documents import sample, survey
    from scripts.build_source_index import build_index

    for grade in (1, 2):
        folder = tmp_path / "ko" / f"TS_05.중학교 {grade}학년_02.주관식"
        folder.mkdir(parents=True)
        for n in range(3):
            (folder / f"{grade}{n}.png").write_bytes(b"example")
    build_index(tmp_path)
    orphan = tmp_path / "drafts/offline/orphan"
    orphan.mkdir(parents=True)
    result = survey(tmp_path, 2)
    assert result["summary"]["all"] == {"NOT_CHECKED": 7}
    assert result["summary"]["image_only"] == 6
    assert result["image_review_ids"] == ["10", "20"]
    assert result["records"][-1]["source_status"] == "missing"
    assert len(sample(result["records"], 100)) == 7


def test_bundle_answer_mismatch(tmp_path, bundle):
    from scripts.audit_math_documents import audit_bundle
    from modu_math.renderer import compile_renderer_json

    layout, semantic = bundle
    layout["regions"] = layout["regions"][:1]
    layout["reading_order"] = ["q", "prompt"]
    layout["slots"] = [layout["slots"][2]]
    semantic["answer"] = {"value": "secret", "explanation": "first"}
    (tmp_path / "problem.dsl.py").write_text("raise RuntimeError")
    for key, data in {"layout": layout, "semantic": semantic, "solvable": semantic,
                      "renderer": compile_renderer_json(layout)}.items():
        (tmp_path / f"problem.{key}.json").write_text(json.dumps(data))
    assert audit_bundle(tmp_path / "problem", "p")["status"] == "PASS"
    semantic["answer"]["explanation"] = "second"
    (tmp_path / "problem.solvable.v1.2.json").write_text(json.dumps(semantic))
    check = audit_bundle(tmp_path / "problem", "p")
    assert check["status"] == "FAIL"
    assert check["renderer"] == "PASS"
    assert check["answer_differences"] == ["explanation"]
    assert "secret" not in json.dumps(check)


def test_feature_registry_1000_integrity():
    from pathlib import Path

    base = Path("docs/core/document-engine")
    reg = json.loads((base / "FEATURE_REGISTRY.json").read_text(encoding="utf-8"))
    features = reg["features"]
    assert reg["total_features"] == 1000
    assert len(features) == 1000
    assert len({f["feature_id"] for f in features}) == 1000
    assert len({f["name"] for f in features}) == 1000
    for f in features:
        if f["verification_status"] == "PASS":
            assert f["tests"], f"{f['feature_id']} marked PASS without tests"
        assert f["requires"] and f["ensures"] and f["invariants"] and f["counterexamples"]
    assert (base / "FEATURE_SPEC_1000.md").stat().st_size > 50_000
    assert (base / "REPRESENTATIVE_PROBLEMS.md").stat().st_size > 2_000


def test_editor_next_feature_registry_1000_integrity():
    from pathlib import Path

    base = Path("docs/applications")
    reg = json.loads((base / "EDITOR_NEXT_FEATURE_REGISTRY.json").read_text(encoding="utf-8"))
    features = reg["features"]
    assert reg["total_features"] == 1000
    assert reg["observed_png_count"] == 40
    assert len(features) == 1000
    assert len({f["feature_id"] for f in features}) == 1000
    assert len({f["name"] for f in features}) == 1000
    for f in features:
        if f["verification_status"] == "PASS":
            assert f["tests"] and f["implementation_status"] == "implemented"
        assert f["spec_section"] and f["acceptance_ref"]
        assert f["requires"] and f["ensures"] and f["invariants"] and f["counterexamples"]
    assert (base / "EDITOR_NEXT_FEATURE_SPEC_1000.md").stat().st_size > 80_000
    assert (base / "EDITOR_NEXT_PNG_EVIDENCE.md").stat().st_size > 4_000



