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
    assert out["grading_checked"] and out["auto_score"] >= 70
    assert worker("context")["drafts"] == [out["version"]]
    draft = tmp_path / out["editor_id"]
    assert "<svg" in (draft / "problem.svg").read_text(encoding="utf8")
    dsl = draft / "problem.dsl.py"
    with dsl.open("a", encoding="utf8") as stream:
        stream.write("# edited")
    assert worker("author", spec=spec, test_answer="5") == {**out, "created": False}
    assert dsl.read_text(encoding="utf8").endswith("# edited")
    with pytest.raises(ValueError, match="answer"):
        worker("validate", version=out["version"], test_answer="6")


def test_replace_keeps_one_uploadable_draft_and_stable_url(worker, tmp_path):
    first = worker("author", spec={"prompt": "1+1", "answer": {"value": "2"}}, test_answer="2")
    folder = tmp_path / first["editor_id"]
    (folder / "note.txt").write_text("preserve")
    spec = {"prompt": "2+2", "answer": {"value": "4"}}
    latest = worker("author", spec=spec, test_answer="4")
    assert latest["url"] == first["url"] and not latest["created"]
    assert worker("context")["drafts"] == [first["version"]]
    assert list(tmp_path.rglob("problem.dsl.py")) == [folder / "problem.dsl.py"]
    assert "2+2" in (folder / "author.json").read_text()
    assert (folder / "note.txt").read_text() == "preserve"
    with pytest.raises(ValueError, match="answer"):
        worker("author", spec={"prompt": "3+3", "answer": {"value": "6"}}, test_answer="7")
    assert worker("validate", version=first["version"], test_answer="4")["grading_checked"]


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
