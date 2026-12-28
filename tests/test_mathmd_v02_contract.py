from pathlib import Path
import pytest

from modu_math.pipeline.mathmd_v02_contract import parse_and_validate_mathmd_v02

EXAMPLE_DIR = Path("examples/mathmd-example/v0.2")


@pytest.mark.parametrize(
    ("filename", "expected_mode", "expected_answer_mode"),
    [
        ("voxel-multi-select.mathmd.md", "author", "multi_select"),
        ("multi-select-solids.mathmd.md", "patch", "multi_select"),
        ("canvas-blank-vertical-add.mathmd.md", "author", "canvas_blank"),
        ("short-answer-tally.mathmd.md", "author", "short_answer"),
    ],
)
def test_mathmd_v02_examples_pass_editor_contracts(filename, expected_mode, expected_answer_mode):
    path = EXAMPLE_DIR / filename
    doc = parse_and_validate_mathmd_v02(path.read_text(encoding="utf-8"))
    assert doc.meta["mode"] == expected_mode
    assert doc.meta["answer_mode"] == expected_answer_mode
    assert doc.prompt
    assert len(doc.elements) >= 2
    assert len(doc.commands) >= 3
    assert len(doc.verifications) >= 2


def test_mathmd_v02_rejects_contract_counterexamples():
    base = (EXAMPLE_DIR / "multi-select-solids.mathmd.md").read_text(encoding="utf-8")

    # Counterexample 1: studio_draft patch without expected_version (ED-10)
    no_ver = base.replace('expected_version: "rev1_demo_token"', "expected_version: null")
    with pytest.raises(ValueError, match="expected_version"):
        parse_and_validate_mathmd_v02(no_ver)

    # Counterexample 2: unknown editor op
    bad_op = base.replace("| `layer` |", "| `hack_dom` |")
    with pytest.raises(ValueError, match="unsupported editor command op"):
        parse_and_validate_mathmd_v02(bad_op)

    # Counterexample 3: choice referencing missing canvas element
    bad_ref = base.replace("`group.solid_3`", "`group.missing_99`", 1)
    with pytest.raises(ValueError, match="unknown canvas element"):
        parse_and_validate_mathmd_v02(bad_ref)

    # Counterexample 4: duplicate Tab order in canvas_blank
    blank_md = (EXAMPLE_DIR / "canvas-blank-vertical-add.mathmd.md").read_text(encoding="utf-8")
    dup_tab = blank_md.replace("| 2 | `1` |", "| 1 | `1` |")
    with pytest.raises(ValueError, match="Tab 순서"):
        parse_and_validate_mathmd_v02(dup_tab)


@pytest.mark.parametrize(
    ("filename", "min_slots"),
    [
        ("voxel-multi-select.mathmd.md", 90),
        ("multi-select-solids.mathmd.md", 40),
        ("canvas-blank-vertical-add.mathmd.md", 12),
        ("short-answer-tally.mathmd.md", 25),
    ],
)
def test_mathmd_v02_compiles_via_editor_api_to_valid_svg(filename, min_slots):
    import xml.etree.ElementTree as ET
    from modu_math.pipeline.mathmd_v02_compiler import compile_mathmd_v02_to_artifacts

    md_path = EXAMPLE_DIR / filename
    artifacts = compile_mathmd_v02_to_artifacts(md_path)
    svg = artifacts["svg"]
    assert "<svg" in svg and svg.strip().endswith("</svg>")
    root = ET.fromstring(svg)
    assert root.tag.endswith("svg")
    assert len(artifacts["layout"]["slots"]) >= min_slots

    svg_file = md_path.with_name(filename.replace(".mathmd.md", ".svg"))
    assert svg_file.is_file()
    assert svg_file.read_text(encoding="utf-8") == svg

    if filename == "multi-select-solids.mathmd.md":
        assert [p["op"] for p in artifacts["applied"]] == ["group", "update", "layer"]
        assert any(g.get("id") == "group.solid_1" for g in artifacts["layout"].get("groups", []))
        lbl = next(s for s in artifacts["layout"]["slots"] if s["id"] == "slot.label_1")
        assert lbl["content"]["x"] == 40.0 and lbl["content"]["y"] == 50.0


def test_offline_mcp_author_accepts_mathmd_v02_and_builds_svg(tmp_path, monkeypatch):
    """End-to-end MCP offline_author path: MathMD v0.2 -> compile -> grade -> save -> reopen SVG."""
    from django.conf import settings

    monkeypatch.setattr(settings, "PROBLEMS_ROOT", tmp_path)
    monkeypatch.syspath_prepend(str(Path("scripts").resolve()))
    from build_source_index import build_index
    from offline_author import process

    pid = "S3_초등_6_002835"
    ko_dir = tmp_path / "ko" / "TS_04.초등학교 6학년_02.주관식" / "1학기_05단원_여러 가지 그래프"
    ko_dir.mkdir(parents=True)
    # Minimal valid 1x1 PNG
    (ko_dir / f"{pid}.png").write_bytes(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    build_index(tmp_path)

    md_text = (EXAMPLE_DIR / "short-answer-tally.mathmd.md").read_text(encoding="utf-8")
    out = process("author", {"problem_id": pid, "mathmd": md_text, "test_answer": "50"}, root=tmp_path)
    assert out["created"] is True
    assert out["grading_checked"] is True
    assert out["mathmd_status"]["stale"] is False

    draft_dir = tmp_path / "drafts" / "offline" / pid
    assert (draft_dir / "problem.mathmd").read_text(encoding="utf-8") == md_text
    svg_text = (draft_dir / "problem.svg").read_text(encoding="utf-8")
    assert "<svg" in svg_text and svg_text.strip().endswith("</svg>")

    exported = process("export_mathmd", {"problem_id": pid}, root=tmp_path)
    assert exported["mathmd"] == md_text


def test_batch_author_problems_accepts_mathmd_v02_and_outputs_full_bundle(tmp_path, monkeypatch):
    """batch_author_problems submit with MathMD v0.2 writes problem.mathmd, dsl.py, JSONs, and SVG."""
    from django.conf import settings

    monkeypatch.setattr(settings, "PROBLEMS_ROOT", tmp_path)
    monkeypatch.syspath_prepend(str(Path("scripts").resolve()))
    from build_source_index import build_index
    from offline_author import batch

    pid = "S3_초등_6_002835"
    ko_dir = tmp_path / "ko" / "TS_04.초등학교 6학년_02.주관식" / "1학기_05단원_여러 가지 그래프"
    ko_dir.mkdir(parents=True)
    (ko_dir / f"{pid}.png").write_bytes(
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    build_index(tmp_path)

    started = batch({"batch_id": "v02-batch", "operation": "start", "problem_ids": [pid]}, tmp_path)
    assert started["id"] == pid
    assert "mathmd_v02_example" in started["authoring"]

    md_text = (EXAMPLE_DIR / "short-answer-tally.mathmd.md").read_text(encoding="utf-8")
    submitted = batch(
        {
            "batch_id": "v02-batch",
            "operation": "submit",
            "problem_id": pid,
            "mathmd": md_text,
            "test_answer": "50",
        },
        tmp_path,
    )
    assert "authoring" not in submitted and "contracts" not in submitted
    assert submitted["last"]["state"] == "draft"
    assert submitted["last"]["grading_checked"] is True
    assert submitted["last"]["timing"]["mcp_ms"] >= 0
    assert submitted.get("preview_png")

    report = batch({"batch_id": "v02-batch", "operation": "report"}, tmp_path)
    assert report["timing_summary"]["items_measured"] == 1
    assert report["timing_summary"]["avg_mcp_ms"] >= 0

    draft_dir = tmp_path / "drafts" / "offline" / pid
    for fname in (
        "problem.mathmd",
        "problem.dsl.py",
        "problem.layout.json",
        "problem.semantic.json",
        "problem.solvable.v1.2.json",
        "problem.renderer.json",
        "problem.svg",
    ):
        assert (draft_dir / fname).is_file(), f"missing {fname}"



