import base64
from pathlib import Path

import pytest


@pytest.fixture
def worker(tmp_path, monkeypatch):
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[2] / "scripts"))
    from build_source_index import build_index
    from offline_author import process
    from django.test import override_settings

    png = tmp_path / "ko/초등_테스트.png"
    png.parent.mkdir()
    png.write_bytes(b"test PNG bytes")
    build_index(tmp_path)
    with override_settings(PROBLEMS_ROOT=tmp_path):
        yield lambda action, **kwargs: process(action, {"problem_id": png.stem, **kwargs}, tmp_path)
    assert png.read_bytes() == b"test PNG bytes"


def test_author_reopen_and_preserve_edits(worker, tmp_path):
    assert worker("status")["indexed"] == 1
    context = worker("context")
    assert base64.b64decode(context["image"]) == b"test PNG bytes"
    spec = {"prompt": "2+3은 얼마인가요?", "answer": {"value": "5"}}
    out = worker("author", spec=spec, test_answer="5")
    assert "preview_png" not in out and out["preview"].endswith("problem.svg")
    assert out["grading_checked"] and out["auto_score"] >= 70
    assert out["editor_id"] == "drafts/offline/초등_테스트" and "version" not in out
    assert worker("context")["drafts"] == ["초등_테스트"]
    draft = tmp_path / out["editor_id"]
    assert "<svg" in (draft / "problem.svg").read_text(encoding="utf8")
    dsl = draft / "problem.dsl.py"
    with dsl.open("a", encoding="utf8") as stream:
        stream.write("# edited")
    reopened = worker("author", spec=spec, test_answer="5")
    assert out["contracts"]["checks"][-1]["phase"] == "invariants"
    assert reopened["contracts"]["checks"] == out["contracts"]["checks"][:-1]
    assert reopened == {**out, "created": False, "contracts": reopened["contracts"]}
    assert dsl.read_text(encoding="utf8").endswith("# edited")
    with pytest.raises(ValueError, match="answer"):
        worker("validate", test_answer="6")


def test_replace_keeps_one_uploadable_draft_and_stable_url(worker, tmp_path):
    first = worker("author", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    folder = tmp_path / first["editor_id"]
    (folder / "note.txt").write_text("preserve")
    spec = {"prompt": "2+2", "answer": {"value": "4"}}
    latest = worker("author", spec=spec, test_answer="4")
    assert latest["url"] == first["url"] and not latest["created"]
    assert worker("context")["drafts"] == ["초등_테스트"]
    assert list(tmp_path.rglob("problem.dsl.py")) == [folder / "problem.dsl.py"]
    assert "2+2" in (folder / "author.json").read_text()
    assert (folder / "note.txt").read_text() == "preserve"
    with pytest.raises(ValueError, match="answer"):
        worker("author", spec={"prompt": "3+3", "answer": {"value": "6"}}, test_answer="7")
    assert worker("validate", test_answer="4")["grading_checked"]


def test_failed_reopen_restores_last_good_draft(worker, tmp_path, monkeypatch):
    from modu_math_web.editor.services import problems

    first = worker("author", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    folder = tmp_path / first["editor_id"]
    before = {p.name: p.read_bytes() for p in folder.iterdir()}

    def fail_reopen(_):
        raise ValueError("reopen failed")

    monkeypatch.setattr(problems, "read_problem_detail", fail_reopen)
    with pytest.raises(ValueError, match="reopen failed"):
        worker("author", spec={"prompt": "2+2", "answer": {"value": "4"}}, test_answer="4")
    assert {p.name: p.read_bytes() for p in folder.iterdir()} == before
    assert list(folder.parent.iterdir()) == [folder]


def test_offline_rejects_bad_input(worker, tmp_path):
    with pytest.raises(ValueError):
        worker("context", problem_id="../outside")
    with pytest.raises(ValueError):
        worker("validate", version="../outside", test_answer="3")
    with pytest.raises(ValueError, match="answer"):
        worker("author", spec={"prompt": "2+2", "answer": {"value": "5"}}, test_answer="4")
    assert not list(tmp_path.rglob("*.dsl.py"))


@pytest.mark.parametrize("slot,code", [
    ({"kind": "fraction", "num": 1, "den": "0"}, "ZERO_DENOMINATOR"),
    ({"kind": "number_line", "divisions": 0}, "INVALID_DIVISIONS"),
])
def test_invalid_inputs_never_replace_a_draft(worker, tmp_path, slot, code):
    spec = {"prompt": "1+1", "answer": {"value": "2"}}
    first = worker("author", spec=spec, test_answer="2")
    path = tmp_path / first["editor_id"] / "author.json"
    before = path.read_bytes()
    with pytest.raises(ValueError, match=code):
        worker("author", spec=dict(spec, slots=[slot]), test_answer="2")
    assert path.read_bytes() == before


def test_zero_numerator_alias_is_repaired_and_rechecked(worker):
    spec = {"prompt": "0/3", "answer": {"value": "0"},
            "slots": [{"kind": "fraction", "numerator": 0, "denominator": 3, "x": 200, "y": 200}]}
    result = worker("author", spec=spec, test_answer="0")
    assert result["contracts"]["repairs"]
    assert result["contracts"]["status"] == "PASS"
    assert "num" not in spec["slots"][0]


def test_math_intent_survives_offline_build_and_audit(worker, tmp_path):
    from audit_author_contracts import audit

    spec = {"prompt": "넓이를 구하세요.", "answer": {"value": "9", "unit": "cm²"},
            "math": {"object": "square", "slot_id": "s", "operation": "area", "side": 3, "unit": "cm"},
            "slots": [{"kind": "square", "id": "s", "side": 90, "x": 140, "y": 150}]}
    report = worker("author", spec=spec, test_answer="9")
    assert report["contracts"]["repairs"] == ["slots[0] square -> rect"]
    assert next(audit(tmp_path))["status"] == "PASS"
    assert "author_math" in (tmp_path / report["editor_id"] / "problem.semantic.json").read_text(encoding="utf8")


def test_changed_json_on_reopen_rolls_back(worker, tmp_path, monkeypatch):
    from modu_math_web.editor.services import problems

    first = worker("author", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    path = tmp_path / first["editor_id"] / "author.json"
    before = path.read_bytes()
    read = problems.read_problem_detail

    def changed(pid):
        detail = read(pid)
        detail["layout"]["canvas"]["width"] += 1
        return detail

    monkeypatch.setattr(problems, "read_problem_detail", changed)
    with pytest.raises(ValueError, match="ROUNDTRIP_CHANGED layout"):
        worker("author", spec={"prompt": "2+2", "answer": {"value": "4"}}, test_answer="4")
    assert path.read_bytes() == before


def test_contract_audit_is_read_only_and_continues_after_errors(worker, tmp_path):
    from audit_author_contracts import audit

    worker("author", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    (tmp_path / "broken.layout.json").write_text("{")
    (tmp_path / "missing.dsl.py").write_text("raise AssertionError()")
    before = {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}
    assert sorted(row["status"] for row in audit(tmp_path)) == ["ERROR", "NOT_CHECKED", "PASS"]
    assert before == {p: p.read_bytes() for p in tmp_path.rglob("*") if p.is_file()}


def test_batch_reports_contract_failure_and_retries_only_failed_input(worker):
    context = worker("context")
    assert "fraction.denominator.v1" in {rule["id"] for rule in context["contracts"]}
    pid = context["id"]

    def step(operation, **kwargs):
        return worker("batch", batch_id="contracts", operation=operation, **kwargs)

    step("start", problem_ids=[pid])
    spec = {"layout_preset": "choice_grid_2x2", "cards": [{"fraction": {"num": 1, "den": 0}}],
            "prompt": "1+1", "answer": {"value": "2"}}
    failed = step("submit", spec=spec, test_answer="2")["last"]
    assert failed["state"] == "failed"
    assert failed["contracts"]["status"] == "FAIL"
    assert "ZERO_DENOMINATOR" in failed["error"]
    assert step("report")["items"][0]["contracts"] == failed["contracts"]
    assert step("retry")["id"] == pid
    fixed = step("submit", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    assert fixed["last"]["contracts"]["status"] == "PASS"


def test_batch_queue_100(worker, tmp_path):
    from build_source_index import build_index

    folder = tmp_path / "ko/TS_04.초등학교 6학년_02.주관식/1학기_01단원_덧셈"
    folder.mkdir(parents=True)
    for n in range(101):
        (folder / f"P{n:03}.png").write_bytes(b"fixture")
    (folder / "P100.dsl.py").touch()
    build_index(tmp_path)

    def step(operation, **kwargs):
        return worker("batch", batch_id="test100", operation=operation, **kwargs)

    filters = dict(grade="초등학교 6학년", semester=1, unit="덧셈", problem_type="주관식")
    first = step("start", filters=filters)
    assert first["counts"] == {"pending": 100}
    assert first["id"] == step("next")["id"] == "P000"
    with pytest.raises(ValueError, match="already exists"):
        step("start", filters=filters)
    with pytest.raises(ValueError, match="Stale"):
        step("submit", problem_id="P001")
    for n in range(100):
        spec = {"prompt": f"{n}+1은 얼마인가요?", "answer": {"value": str(n + 1)}}
        result = step("submit", problem_id=f"P{n:03}", spec=spec, test_answer=str(n + 1 if n else 9))
        if n == 49:
            assert step("next")["id"] == "P050"
    assert result["counts"] == {"draft": 99, "failed": 1}
    assert "image" not in result
    assert len(step("report", offset=90)["items"]) == 10
    assert step("retry")["id"] == "P000"
    corrected = step("submit", problem_id="P000", spec={"prompt": "0+1", "answer": {"value": "1"}},
                     test_answer="1")
    assert corrected["counts"] == {"draft": 100}
    assert step("report")["items"][0]["attempts"] == 2
    assert len(list(tmp_path.rglob("problem.dsl.py"))) == 100


def test_batch_missing_source_and_skip(worker):
    def step(operation, **kwargs):
        return worker("batch", batch_id="missing", operation=operation, **kwargs)

    assert step("start", problem_ids=["unknown", "초등_테스트"])["id"] == "초등_테스트"
    assert step("skip", reason="unreadable")["counts"] == {"failed": 2}
    assert step("report")["items"][1]["error"] == "unreadable"
