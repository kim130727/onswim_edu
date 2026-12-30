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


def test_mathmd_v02_example_includes_valid_dialogue_slot(monkeypatch):
    """MCP mathmd_v02_example documents dialogue and compiles avatar + speech bubble slots."""
    monkeypatch.syspath_prepend(str(Path("scripts").resolve()))
    from offline_author import AUTHORING
    from modu_math.pipeline.mathmd_v02_compiler import build_author_spec_from_v02
    from modu_math.pipeline.mathmd_v02_contract import parse_and_validate_mathmd_v02
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    example = AUTHORING["mathmd_v02_example"]
    assert "`dialogue`" in example
    parsed = parse_and_validate_mathmd_v02(example)
    spec = build_author_spec_from_v02(parsed)
    dialogue_slots = [s for s in spec["slots"] if s.get("kind") == "dialogue"]
    assert len(dialogue_slots) == 1
    assert dialogue_slots[0]["speakers"][0]["text"]

    compiled = compile_author_spec("EXAMPLE_DIALOGUE", spec)
    renderer_ids = {el["id"] for el in compiled["renderer"]["elements"]}
    assert any("sp0.avatar" in eid for eid in renderer_ids)
    assert any("sp0.balloon.body" in eid for eid in renderer_ids)
    assert any("sp0.balloon.text" in eid for eid in renderer_ids)


def test_offline_author_failure_hints_and_cheatsheet(monkeypatch):
    """Actionable failure hints and v0.2 cheatsheet cover choice/section/overlap/retry cases."""
    monkeypatch.syspath_prepend(str(Path("scripts").resolve()))
    from offline_author import AUTHORING, _failure_hint

    assert "보기 ID" in AUTHORING["mathmd_v02_cheatsheet"]
    assert "dialogue" in AUTHORING["mathmd_v02_cheatsheet"]
    assert "## 5." in _failure_hint("MathMD X: missing required section: ## 4.", 1)
    assert "보기 ID" in _failure_hint("unsupported answer_mode: single_choice", 1)
    assert "y=395" in _failure_hint("slot_overlap", 1)
    assert "skip(" in _failure_hint("some error", 3)


def test_offline_author_serve_loop_handles_multiple_requests(monkeypatch):
    """Persistent --serve worker handles sequential ok/error/ok JSONL requests on one process."""
    import io
    import json

    monkeypatch.syspath_prepend(str(Path("scripts").resolve()))
    import offline_author

    calls = []

    def fake_process(action, payload, root=offline_author.ROOT):
        calls.append((action, payload))
        if action == "boom":
            raise ValueError("synthetic failure")
        return {"echo": action, "n": payload.get("n")}

    monkeypatch.setattr(offline_author, "setup", lambda root: None)
    monkeypatch.setattr(offline_author, "process", fake_process)
    monkeypatch.setattr(offline_author, "_log_timing", lambda *a, **k: None)

    requests = "\n".join([
        json.dumps({"id": 1, "action": "status", "args": {"n": 1}}),
        json.dumps({"id": 2, "action": "boom", "args": {}}),
        json.dumps({"id": 3, "action": "status", "args": {"n": 3}}),
    ]) + "\n"
    out = io.StringIO()
    err = io.StringIO()
    monkeypatch.setattr(offline_author.sys, "stdin", io.StringIO(requests))
    monkeypatch.setattr(offline_author.sys, "stdout", out)
    monkeypatch.setattr(offline_author.sys, "stderr", err)

    offline_author._serve_loop()

    responses = [json.loads(line) for line in out.getvalue().splitlines() if line.strip()]
    assert len(responses) == 3
    assert responses[0] == {"id": 1, "ok": True, "result": {"echo": "status", "n": 1}}
    assert responses[1]["id"] == 2 and responses[1]["ok"] is False and "synthetic failure" in responses[1]["error"]
    assert responses[2] == {"id": 3, "ok": True, "result": {"echo": "status", "n": 3}}


def test_mathmd_v02_multi_table_layout_avoids_overlap_and_fits_decimals():
    """Two stacked data tables auto-size columns/font, space titles cleanly, and place answer_prompt below."""
    from modu_math.pipeline.mathmd_v02_compiler import build_author_spec_from_v02
    from modu_math.pipeline.mathmd_v02_contract import parse_and_validate_mathmd_v02
    from modu_math_web.problem_bank.editor_core import compile_author_spec
    from modu_math_web.problem_bank.scoring import score_artifacts

    md = (
        '---\nmathmd_version: "0.2"\nid: "TABLE_LAYOUT_TEST"\nbase_revision: null\nexpected_version: null\n'
        'mode: "author"\ntarget_api: "offline"\nanswer_mode: "short_answer"\ncanvas_mode: "hybrid"\n---\n\n'
        "## 1. 에디터 실행 분류\n| 항목 | 값 |\n| --- | --- |\n| mode | `author` |\n\n"
        "## 2. 문제 및 캔버스 구성\n> 2등급에 속하는 학생의 이름을 모두 써 보세요.\n\n"
        "| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |\n| --- | --- | --- | --- | --- |\n"
        "| `slot.question` | `text_box` | 발문 | `x: 40, y: 20, width: 820, height: 64` | 이동 |\n"
        '| `slot.t1` | `table` | 기록 표 | `title: "제자리멀리뛰기 기록", rows: [["이름","시우","태오","정민","현준","영후","서준"],["기록(cm)",110,181.9,163.5,155,137,179.1]], x: 60, y: 150` | 이동 |\n'
        '| `slot.t2` | `table` | 등급 표 | `title: "등급별 제자리멀리뛰기 기록", rows: [["등급","기록(cm)"],[1,"180 초과"],[2,"159 초과 180 이하"],[3,"141 초과 159 이하"],[4,"111 초과 141 이하"],[5,"111 이하"]], x: 160, y: 310, width: 540` | 이동 |\n\n'
        "## 3. 응답·채점 계약\n| 응답 ID | 입력 위치 | 앞/뒤 고정 텍스트 | 정답 | 허용 동치 |\n| --- | --- | --- | --- | --- |\n"
        "| `ans.1` | 문서 흐름 (`document`) | `( {{ans.1}} )` | `정민, 서준` | `정민, 서준` |\n\n"
        "## 4. 에디터 실행 명령\n| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 |\n| ---: | --- | --- | --- | --- |\n"
        '| 1 | `verify` | `TABLE_LAYOUT_TEST` | `test_answer: "정민, 서준"` | 채점 확인 |\n\n'
        "## 5. 검증 사례\n| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |\n| --- | --- | --- | --- |\n"
        "| 정답 | `정민, 서준` | `PASS` | 정답 |\n| 오답 반례 | `태오` | `FAIL` | 오답 |"
    )

    parsed = parse_and_validate_mathmd_v02(md)
    spec = build_author_spec_from_v02(parsed)

    by_id = {s["id"]: s for s in spec["slots"]}
    # Title has >= 12px gap above table top border.
    assert by_id["slot.t1.title"]["y"] + by_id["slot.t1.title"]["height"] <= 150.0 - 12.0
    # Decimal column width and font fit comfortably on one line.
    dec_cell = by_id["slot.t1.r1c2_tx"]
    assert dec_cell["font_size"] <= 17
    assert dec_cell["width"] >= 90.0
    # Answer prompt sits strictly below the bottom of Table 2 (y=310 + 6*48 = 598) and inside canvas.
    ans = by_id["slot.answer_prompt"]
    assert ans["y"] >= 598.0 + 20.0
    assert ans["y"] + ans["height"] <= spec["canvas"]["height"]

    compiled = compile_author_spec("TABLE_LAYOUT_TEST", spec)
    score = score_artifacts(compiled)
    assert score["passed"] is True
    assert score["metrics"]["out_of_bounds_count"] == 0
    assert not any(d.get("code") == "slot_overlap" for d in score["deductions"])


def test_openpeeps_dialogue_and_illustration_use_clean_semantic_uris():
    """Dialogue uses avatar://peeps?... and illustration uses illus://... in layout without base64 bloat."""
    from modu_math.pipeline.mathmd_v02_compiler import build_author_spec_from_v02
    from modu_math.pipeline.mathmd_v02_contract import parse_and_validate_mathmd_v02
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    md = (
        '---\nmathmd_version: "0.2"\nid: "PEEPS_ILLUS_TEST"\nbase_revision: null\nexpected_version: null\n'
        'mode: "author"\ntarget_api: "offline"\nanswer_mode: "short_answer"\ncanvas_mode: "hybrid"\n---\n\n'
        "## 1. 에디터 실행 분류\n| 항목 | 값 |\n| --- | --- |\n| mode | `author` |\n\n"
        "## 2. 문제 및 캔버스 구성\n> 딸기를 최소 몇 g 사야 하는지 구해 보세요.\n\n"
        "| 요소 ID | 에디터 종류 | 역할 | 핵심 속성 / 파라미터 | 편집·잠금 |\n| --- | --- | --- | --- | --- |\n"
        "| `slot.question` | `text_box` | 발문 | `x: 40, y: 20, width: 820, height: 64` | 이동 |\n"
        '| `slot.dialogue` | `dialogue` | 캐릭터·말풍선 | `speakers: [{"name": "태오", "gender": "boy", "text": "딸기 370 g이 필요해."}]` | 이동 |\n'
        '| `slot.illus` | `illustration` | 딸기 상자 | `asset: "딸기", x: 560, y: 310, width: 180` | 이동 |\n\n'
        "## 3. 응답·채점 계약\n| 응답 ID | 입력 위치 | 앞/뒤 고정 텍스트 | 정답 | 허용 동치 |\n| --- | --- | --- | --- | --- |\n"
        "| `ans.1` | 문서 흐름 (`document`) | `( {{ans.1}} )` | `400` | `400` |\n\n"
        "## 4. 에디터 실행 명령\n| # | 명령 (`op`) | 대상 (`target`) | 변경 내용 (`value`) | 의도 |\n| ---: | --- | --- | --- | --- |\n"
        '| 1 | `verify` | `PEEPS_ILLUS_TEST` | `test_answer: "400"` | 채점 확인 |\n\n'
        "## 5. 검증 사례\n| 구분 | 제출 답안 | 기대 판정 | 검증 사유 |\n| --- | --- | --- | --- |\n"
        "| 정답 | `400` | `PASS` | 정답 |\n| 오답 반례 | `300` | `FAIL` | 오답 |"
    )

    parsed = parse_and_validate_mathmd_v02(md)
    spec = build_author_spec_from_v02(parsed)
    compiled = compile_author_spec("PEEPS_ILLUS_TEST", spec)

    layout_slots = {s["id"]: s for s in compiled["layout"]["slots"]}
    avatar_slot = layout_slots["slot.dialogue.sp0.avatar"]
    assert avatar_slot["content"]["href"].startswith("avatar://peeps?")
    assert "data:image/" not in avatar_slot["content"]["href"]

    illus_slot = layout_slots["slot.illus.img"]
    assert illus_slot["content"]["href"] == "illus://props/strawberry_crate"

    renderer_els = {e["id"]: e for e in compiled["renderer"]["elements"]}
    assert renderer_els["slot.dialogue.sp0.avatar.image"]["attributes"]["data-avatar-spec"].startswith("avatar://peeps?")
    assert renderer_els["slot.dialogue.sp0.avatar.image"]["attributes"]["href"].startswith("data:image/svg+xml;base64,")
    assert renderer_els["slot.illus.img.image"]["attributes"]["data-illustration-spec"] == "illus://props/strawberry_crate"
    assert renderer_els["slot.illus.img.image"]["attributes"]["href"].startswith("data:image/webp;base64,")







