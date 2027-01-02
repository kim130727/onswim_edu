import base64
import json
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


@pytest.fixture
def mathmd():
    docs = Path(__file__).resolve().parents[2] / "docs/core"
    guide = next(docs.glob("*Markdown*MCP*.md")).read_text(encoding="utf8")
    example = guide.split("````markdown\n")[1].split("````")[0]
    return example.replace("P000001", "초등_테스트").replace('"15"', "null").replace("\n", "\r\n")


@pytest.fixture
def studio(tmp_path, monkeypatch):
    from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore

    path = tmp_path / "studio.sqlite3"
    # mathmd_snapshot requires inline snapshots even after storage adapter tests.
    monkeypatch.setenv("STORAGE_BACKEND", "local")
    monkeypatch.setenv("MODU_STUDIO_DB", str(path))
    return StudioRevisionStore(path, initialize=True)


STUDIO_ID = "ko/초등_테스트.dsl.py"


def _artifacts(result):
    from modu_math_web.editor.services.problems import ARTIFACT_FILES, read_problem_detail

    saved = read_problem_detail(result["editor_id"])
    return {key: saved[key] for key in ARTIFACT_FILES}


def test_sync_approval_change_and_pending(worker, studio, mathmd, tmp_path):
    from modu_math.pipeline.mathmd import base_revision

    big = mathmd.replace("value: 5", "value: 7").replace("correct: 25", "correct: 49")
    first = worker("author", mathmd=big, test_answer="49")
    seven = _artifacts(first)
    local = worker("author", mathmd=mathmd, test_answer="25",
                   draft_revision=first["mathmd_status"]["draft_revision"])
    five = _artifacts(local)
    rev = studio.seed_approved(STUDIO_ID, five, actor="test", reason="fixture")
    preview = worker("sync_mathmd", test_answer="25")
    assert preview["state"] == "ready" and preview["grading_checked"]
    assert worker("export_mathmd")["mathmd"] == mathmd
    with pytest.raises(ValueError, match="conflict"):
        worker("sync_mathmd", apply=True, test_answer="25")
    saved = worker("sync_mathmd", apply=True, review_token=preview["review_token"], test_answer="25")
    assert saved["state"] == "synced" and saved["applied"]
    original = worker("export_mathmd", reconstruct=True)["mathmd"]
    assert base_revision(original) == str(rev)
    current = worker("sync_mathmd", test_answer="25")
    assert not worker("sync_mathmd", apply=True, review_token=current["review_token"], test_answer="25")["applied"]

    version = studio.save_draft(STUDIO_ID, "author", parent_revision=rev, expected_version=None, artifacts=seven)
    pending = worker("sync_mathmd", test_answer="25")
    assert pending["pending"] and "review_token" not in pending
    new = studio.commit(STUDIO_ID, "author", expected_version=version, reason="7 cm")
    studio.submit_for_review(STUDIO_ID, new, author="author")
    with pytest.raises(ValueError, match="Pending"):
        worker("sync_mathmd", apply=True, review_token=current["review_token"], test_answer="25")
    studio.approve(STUDIO_ID, new, reviewer="other", expected_approved=rev, reason="checked")
    with pytest.raises(ValueError, match="conflict"):
        worker("sync_mathmd", apply=True, review_token=current["review_token"], test_answer="25")
    assert worker("export_mathmd")["mathmd"] == original
    next_preview = worker("sync_mathmd", test_answer="49")
    assert "correct: 49" in next_preview["diff"]
    worker("sync_mathmd", apply=True, review_token=next_preview["review_token"], test_answer="49")
    text = worker("export_mathmd", reconstruct=True)["mathmd"]
    assert base_revision(text) == str(new) and "원본의 길이" in text and "correct: 49" in text
    path = tmp_path / local["editor_id"] / "problem.mathmd"
    path.write_text("edited", encoding="utf8")
    with pytest.raises(ValueError, match="stale"):
        worker("sync_mathmd", test_answer="49")
    assert path.read_text("utf8") == "edited"


def test_sync_blocks_unapproved_and_loss(worker, studio, mathmd):
    with pytest.raises(ValueError, match="No Studio approval"):
        worker("sync_mathmd", test_answer="25")
    artifacts = _artifacts(worker("author", mathmd=mathmd, test_answer="25"))
    artifacts["layout"]["slots"][1]["content"]["x"] += 10
    studio.seed_approved(STUDIO_ID, artifacts, actor="test", reason="unsupported layout")
    with pytest.raises(ValueError, match="dimension_label"):
        worker("sync_mathmd", test_answer="25")
    assert worker("export_mathmd")["mathmd"] == mathmd


def test_sync_review_choices_is_read_only(worker, studio, tmp_path):
    from modu_math_web.problem_bank.editor_core import compile_author_spec

    options = [{"id": f"choice.{i}", "label": name, "text": name} for i, name in enumerate("가나다", 1)]
    artifacts = compile_author_spec("초등_테스트", {
        "prompt": "가와 다를 고르세요.", "problem_type": "multiple_choice",
        "answer": {"choices": options, "value": "가, 다",
                   "answer_key": [{"id": "choice.1", "value": "가"}, {"id": "choice.3", "value": "다"}]},
    })
    studio.seed_approved(STUDIO_ID, artifacts, actor="test", reason="fixture")
    answer = ["choice.3", "choice.1"]
    report = worker("sync_mathmd", test_answer=answer)
    assert report["state"] == "read_only" and "review_token" not in report
    assert "mode: review" in report["review_document"] and "svg" in report["roundtrip"]
    with pytest.raises(ValueError, match="test_answer"):
        worker("sync_mathmd", test_answer=["choice.3"])
    with pytest.raises(ValueError):
        worker("sync_mathmd", apply=True, test_answer=answer)
    assert not (tmp_path / "drafts").exists()


def test_sync_restores_local_on_approval_race(worker, studio, mathmd, monkeypatch):
    from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore

    artifacts = _artifacts(worker("author", mathmd=mathmd, test_answer="25"))
    studio.seed_approved(STUDIO_ID, artifacts, actor="test", reason="fixture")
    token = worker("sync_mathmd", test_answer="25")["review_token"]
    original = worker("export_mathmd")
    read = StudioRevisionStore.mathmd_snapshot
    calls = 0

    def race(self, editor_id):
        nonlocal calls
        calls += 1
        revision, fingerprint, pending, data = read(self, editor_id)
        return revision, fingerprint, pending or calls == 3, data

    monkeypatch.setattr(StudioRevisionStore, "mathmd_snapshot", race)
    with pytest.raises(ValueError, match="changed during sync"):
        worker("sync_mathmd", apply=True, review_token=token, test_answer="25")
    assert worker("export_mathmd") == original


@pytest.mark.parametrize("kind,correct,wrong,labels", [
    ("rectangle", "40", "26", {"width": "8 cm", "height": "5 cm"}),
    ("triangle", "7.5", "15", {"base": "5 cm", "height": "3 cm"}),
    ("circle", "78.5", "31.4", {"radius": "5 cm"}),
])
def test_area_mathmd_roundtrip_and_sync(worker, studio, kind, correct, wrong, labels):
    from modu_math.pipeline.mathmd import to_spec
    from modu_math_web.learning.models import answer_matches

    guide = worker("context")["authoring"]
    text = guide["mathmd_examples"][kind].replace("EXAMPLE", "초등_테스트")
    text += "\n\n## 작성자 메모\n\n교사용 검산"
    if "." in correct:
        bare = text.replace(f"'{correct}'", correct)
        assert to_spec(bare, "초등_테스트") == to_spec(text, "초등_테스트")
    result = worker("author", mathmd=text, test_answer=correct)
    bundle = _artifacts(result)
    assert answer_matches(bundle["solvable"]["answer"], correct)
    assert not answer_matches(bundle["solvable"]["answer"], wrong)
    assert worker("export_mathmd", reconstruct=True)["mathmd"] == text
    assert "교사용 검산" not in json.dumps(bundle["renderer"], ensure_ascii=False)
    intent = bundle["semantic"]["metadata"]["author_math"]
    slots = {s["id"]: s["content"] for s in bundle["layout"]["slots"]}
    for field, display in labels.items():
        assert slots[intent["dimension_ids"][field] + ".label"]["text"] == display
    with pytest.raises(ValueError, match="answer"):
        worker("author", mathmd=text, test_answer=wrong)
    studio.seed_approved(STUDIO_ID, bundle, actor="test", reason="fixture")
    review = worker("sync_mathmd", test_answer=correct)
    assert review["state"] == "ready"
    applied = worker("sync_mathmd", apply=True, review_token=review["review_token"], test_answer=correct)
    assert applied["applied"] and _artifacts(applied) == bundle
    assert "교사용 검산" in worker("export_mathmd", reconstruct=True)["mathmd"]


@pytest.mark.parametrize("kind,old,new", [
    ("rectangle", "value: 8", "value: 0"),
    ("rectangle", "shape_01.height", "shape_01.width"),
    ("rectangle", "edge: left", "edge: bottom"),
    ("rectangle", "correct: 40", "correct: 26"),
    ("triangle", "variant: right", "variant: scalene"),
    ("triangle", "correct: '7.5'", "correct: 15"),
    ("circle", "원주율 3.14", "원주율 3.141"),
    ("circle", "pi: '3.14'", "pi: '3.1'"),
    ("circle", "correct: '78.5'", "correct: 31.4"),
    ("circle", "shape_01.radius", "shape_01.diameter"),
])
def test_area_mathmd_rejects_inconsistent_dimensions(kind, old, new):
    from modu_math.pipeline.mathmd import example, to_spec

    text = example(kind)
    assert old in text
    with pytest.raises(ValueError, match="MathMD EXAMPLE"):
        to_spec(text.replace(old, new), "EXAMPLE")


def test_area_mathmd_preserves_edge_identity_with_equal_lengths(worker):
    from modu_math.pipeline.mathmd import example, from_artifacts

    text = (example("rectangle").replace("EXAMPLE", "초등_테스트")
            .replace("value: 8", "value: 5").replace("correct: 40", "correct: 25"))
    artifacts = _artifacts(worker("author", mathmd=text, test_answer="25"))
    slots = {s["id"]: s["content"] for s in artifacts["layout"]["slots"]}
    slots["label_01.arc"]["d"] = slots["label_02.arc"]["d"]
    with pytest.raises(ValueError, match="shape_01.width"):
        from_artifacts(text, "초등_테스트", artifacts)


def test_area_mathmd_rejects_unreadable_ratio_even_with_correct_answer():
    from modu_math.pipeline.mathmd import example, to_spec

    text = example("triangle").replace("value: 5", "value: 999").replace("'7.5'", "'1498.5'")
    with pytest.raises(ValueError, match="dimension ratio"):
        to_spec(text, "EXAMPLE")


@pytest.mark.parametrize("kind,submitted,wrong", [
    ("fraction", {"result_num": "7", "result_den": "3"}, [["3", "7"], ["14", "6"], ["7"]]),
    ("mixed_fraction", {"result_whole": "2", "result_num": "3", "result_den": "4"},
     [["2", "4", "3"], ["3", "2", "4"], ["2", "3", "0"]]),
    ("single_choice", "b", ["a", "c", ["b", "c"]]),
    ("multiple_choice", ["c", "a"], [["c"], ["a", "a"], ["a", "c", "d"], ["a", "b"]]),
    ("multiple_inputs", {"remainder": "2", "quotient": "3"},
     [{"quotient": "2", "remainder": "3"}, ["2", "3"], ["3"]]),
])
def test_mathmd_responses_roundtrip_and_sync(worker, studio, kind, submitted, wrong):
    from modu_math_web.learning.models import answer_matches

    source = worker("context")["authoring"]["mathmd_examples"][kind]
    text = source.replace("EXAMPLE", "초등_테스트") + "\n\n## 작성자 메모\n\n교사용 검산"
    saved = worker("author", mathmd=text, test_answer=submitted)
    bundle = _artifacts(saved)
    answer = bundle["solvable"]["answer"]
    assert saved["grading_checked"] and answer_matches(answer, submitted)
    assert not any(answer_matches(answer, value) for value in wrong)
    assert "교사용 검산" not in json.dumps(bundle["renderer"], ensure_ascii=False)
    exported = worker("export_mathmd", reconstruct=True)
    assert exported["mathmd"] == text
    with pytest.raises(ValueError, match="answer"):
        worker("author", mathmd=text, test_answer=wrong[0])
    assert worker("export_mathmd")["mathmd"] == text
    studio.seed_approved(STUDIO_ID, bundle, actor="test", reason="fixture")
    review = worker("sync_mathmd", test_answer=submitted)
    assert review["state"] == "ready" and not review["applied"]
    applied = worker("sync_mathmd", apply=True, review_token=review["review_token"], test_answer=submitted)
    assert applied["applied"] and _artifacts(applied) == bundle
    assert "교사용 검산" in worker("export_mathmd", reconstruct=True)["mathmd"]


def test_mathmd_four_labeled_inputs_do_not_overlap(worker):
    from modu_math.pipeline.mathmd_responses import _body

    fields = [dict(id=k, label=f"{i}번째 자리 값", correct=str(i))
              for i, k in enumerate("abcd", 1)]
    header = '---\nmathmd_version: "0.1"\nid: "초등_테스트"\nbase_revision: null\n---\n\n'
    text = header + _body("각 자리의 숫자를 쓰세요.", None, dict(type="multiple_inputs", fields=fields))
    result = worker("author", mathmd=text, test_answer={f["id"]: f["correct"] for f in fields})
    assert not any(d["code"] == "slot_overlap" for d in result["deductions"])
    assert worker("export_mathmd", reconstruct=True)["mathmd"] == text


def test_mathmd_choice_reorder_preserves_ids(worker):
    from modu_math.pipeline.mathmd import from_artifacts
    from modu_math_web.learning.models import answer_matches

    text = worker("context")["authoring"]["mathmd_examples"]["multiple_choice"].replace("EXAMPLE", "초등_테스트")
    first = worker("author", mathmd=text, test_answer=["a", "c"])
    before = _artifacts(first)
    a, b = text.index("- id: a"), text.index("- id: b")
    c = text.index("- id: c")
    reordered = text[:a] + text[b:c] + text[a:b] + text[c:]
    with pytest.raises(ValueError, match="lossy"):
        from_artifacts(reordered, "초등_테스트", before)
    second = worker("author", mathmd=reordered, draft_revision=first["mathmd_status"]["draft_revision"],
                    test_answer=["a", "c"])
    answer = _artifacts(second)["solvable"]["answer"]
    assert [k["id"] for k in answer["choices"]] == ["b", "a", "c", "d"]
    assert answer_matches(answer, ["c", "a"]) and not answer_matches(answer, ["b", "c"])
    assert answer["value"] == "②, ③"


@pytest.mark.parametrize("kind,old,new", [
    ("fraction", "den: 3", "den: 0"),
    ("fraction", "num: 7", "num: 6"),
    ("fraction", "{{result_den}}", "{{result_num}}"),
    ("mixed_fraction", "num: 3", "num: 4"),
    ("mixed_fraction", "whole: 2", "whole: 0"),
    ("single_choice", "correct: b", "correct: unknown"),
    ("single_choice", "id: c", "id: a"),
    ("single_choice", "den: 2", "den: 0"),
    ("multiple_choice", "- c", "- a"),
    ("multiple_choice", "text: '9'", "text: '2'"),
    ("multiple_inputs", "id: remainder", "id: quotient"),
    ("multiple_inputs", "{{quotient}}", "{{remainder}}"),
    ("multiple_inputs", "correct: '2'", "correct: bad"),
])
def test_mathmd_invalid_responses(kind, old, new):
    from modu_math.pipeline.mathmd import example, to_spec

    text = example(kind)
    assert old in text
    with pytest.raises(ValueError, match="MathMD EXAMPLE"):
        to_spec(text.replace(old, new), "EXAMPLE")


def test_mathmd_roundtrip_and_conflict(worker, tmp_path, mathmd):
    from modu_math_web.learning.models import answer_matches

    assert worker("context")["mathmd_status"] == {}
    result = worker("author", mathmd=mathmd, test_answer="25")
    folder = tmp_path / result["editor_id"]
    assert (folder / "problem.mathmd").read_bytes() == mathmd.encode()
    renderer = (folder / "problem.renderer.json").read_text("utf8")
    assert all(token not in renderer for token in ("원본의 길이", '"25"', "answer.matches_area"))
    answer = json.loads(next(folder.glob("problem.solvable.*.json")).read_text("utf8"))["answer"]
    assert answer_matches(answer, "25") and not answer_matches(answer, "20")
    assert "5 cm" in (folder / "problem.svg").read_text("utf8")
    layout = json.loads((folder / "problem.layout.json").read_text("utf8"))
    content = {s["id"]: s["content"] for s in layout["slots"]}
    arc = content["label_01.arc"]["d"].split()
    midpoint_y = (float(arc[2]) + 2 * float(arc[5]) + float(arc[7])) / 4
    label = content["label_01.label"]
    assert label["y"] - label["font_size"] >= midpoint_y
    exported = worker("export_mathmd")
    assert exported["mathmd"] == mathmd
    reconstructed = worker("export_mathmd", reconstruct=True)["mathmd"]
    assert "원본의 길이" in reconstructed and "correct: 25" in reconstructed
    assert not worker("author", mathmd=exported["mathmd"], test_answer="25")["created"]
    revision = exported["draft_revision"]
    updated = mathmd.replace("value: 5", "value: 7").replace("correct: 25", "correct: 49")
    with pytest.raises(ValueError, match="conflict"):
        worker("author", mathmd=updated, test_answer="49")
    with pytest.raises(ValueError, match="answer"):
        worker("author", mathmd=updated, draft_revision=revision, test_answer="25")
    assert worker("export_mathmd") == exported
    worker("author", mathmd=updated, draft_revision=revision, test_answer="49")
    assert "7 cm" in (folder / "problem.svg").read_text("utf8")
    answer = json.loads(next(folder.glob("problem.solvable.*.json")).read_text("utf8"))["answer"]
    assert answer_matches(answer, "49") and not answer_matches(answer, "25")
    with pytest.raises(ValueError, match="conflict"):
        worker("author", mathmd=mathmd, draft_revision=revision, test_answer="25")
    (folder / "problem.dsl.py").write_text("# edited")
    assert worker("context")["mathmd_status"] == {"stale": True}
    with pytest.raises(ValueError, match="stale"):
        worker("export_mathmd")
    with pytest.raises(ValueError, match="stale"):
        worker("author", mathmd=updated, test_answer="49")
    assert (folder / "problem.mathmd").read_bytes() == updated.encode()


def test_mathmd_example_rebuild_and_memo_only_change(worker, tmp_path, monkeypatch):
    example = worker("context")["authoring"]["mathmd_example"].replace("EXAMPLE", "초등_테스트")
    saved = worker("author", mathmd=example, test_answer="25")
    folder = tmp_path / saved["editor_id"]
    source = worker("export_mathmd", reconstruct=True)
    assert source["mathmd"] == example
    revision = source["draft_revision"]
    updated = example + "\n\n## 작성자 메모\n\n교사용"
    before = {p.name: p.read_bytes() for p in folder.iterdir()}
    write_bytes = Path.write_bytes

    def fail_source_write(path, data):
        if path.name == "problem.mathmd":
            raise OSError("write failed")
        return write_bytes(path, data)

    with monkeypatch.context() as patch:
        patch.setattr(Path, "write_bytes", fail_source_write)
        with pytest.raises(OSError, match="write failed"):
            worker("author", mathmd=updated, draft_revision=revision, test_answer="25")
    assert {p.name: p.read_bytes() for p in folder.iterdir()} == before
    worker("author", mathmd=updated, draft_revision=revision, test_answer="25")
    assert worker("export_mathmd", reconstruct=True)["mathmd"] == updated
    changed = worker("author", spec={"prompt": "2+3", "answer": {"value": "5"}}, test_answer="5")
    assert changed["mathmd_status"] == {"stale": True}
    assert (folder / "problem.mathmd").read_text("utf8") == updated


@pytest.mark.parametrize("old,new", [
    ("value: 5", "value: 0"), ("value: 5", "value: 7"), ("type: square", "type: line"),
    ("shape_01.side", "unknown.side"), ("label_01", "shape_01"), ("{{answer_01}}", "{{x}}"),
    ("cm²\r\n\r\n## 답안", "cm² cm²\r\n\r\n## 답안"), ("square.valid", "unknown"),
    ("align: center", "align: center\n  drag: true"), ("grade: 4", "grade: 4\ngrade: 3"),
    ("grade: 4", "grade: &a 4"), ("grade: 4", "grade: !!int 4"), ("null", '"15"'),
    ("## 답안", "## 답안\n## 답안"), ("초등_테스트", "other"),
    ("value: 5", "value: -1"), ("value: 5", "value: 1000"),
    ("grade: 4", "grade: *unknown"), ("0.1", "0.2"),
])
def test_mathmd_rejects_loss(mathmd, old, new):
    from modu_math.pipeline.mathmd import to_spec

    assert old in mathmd
    with pytest.raises(ValueError, match="MathMD 초등_테스트"):
        to_spec(mathmd.replace(old, new), "초등_테스트")


def test_mathmd_exclusive_and_rollback(worker, mathmd, tmp_path, monkeypatch):
    from modu_math_web.editor.services import problems

    for args in ({}, {"spec": {}, "mathmd": mathmd}):
        with pytest.raises(ValueError, match="exactly one"):
            worker("author", test_answer="25", **args)
    def fail(_):
        raise ValueError("reopen failed")

    monkeypatch.setattr(problems, "read_problem_detail", fail)
    with pytest.raises(ValueError, match="reopen failed"):
        worker("author", mathmd=mathmd, test_answer="25")
    assert not list((tmp_path / "drafts/offline").iterdir())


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


def test_region_guide_is_available_on_context_and_batch_resume(worker):
    context = worker("context")
    guide = context["authoring"]["region_guide"]
    assert guide["version"] == 1
    assert set(guide["checks"]) == {
        "prompt.stem_canvas_split.v1", "prompt.math_diagram.v1", "answer.canvas_blank_binding.v1",
    }
    assert set(guide["checks"]) <= {rule["id"] for rule in context["contracts"]}
    assert "slot.question" in guide["question"]
    assert "slot.answer_prompt" in guide["response"]
    assert "별도 입력칸을 만들지" in guide["canvas"]
    assert "둘 다" in guide["canvas"]
    for operation in ("start", "next"):
        args = {"problem_ids": [context["id"]]} if operation == "start" else {}
        result = worker("batch", batch_id="regions", operation=operation, **args)
        assert result["authoring"]["region_guide"] == guide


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

def test_feedback_preview_and_revision_guard(worker, tmp_path):
    spec = {"prompt": "2+3", "answer": {"value": "5"}}
    saved = worker("author", spec=spec, test_answer="5")
    folder = tmp_path / saved["editor_id"]
    snapshot = lambda: {p.name: p.read_bytes() for p in folder.iterdir()}
    before = snapshot()
    review = worker("review")
    assert review["spec"] == spec and review["image"]
    assert review["diagnostics"]["status"] == "PASS" and review["quality"]["passed"]
    args = dict(changes={"prompt": "2+3은 얼마인가요?"}, test_answer="5",
                draft_revision=review["draft_revision"])
    with pytest.raises(ValueError, match="test_answer"):
        worker("improve", **{**args, "test_answer": "6"})
    preview = worker("improve", **args)
    assert preview["changed_fields"] == ["prompt"] and not preview["applied"]
    apply = dict(apply=True, review_token=preview["review_token"])
    with pytest.raises(ValueError, match="token"):
        worker("improve", **apply, **{**args, "changes": {"prompt": "2+3=?"}})
    assert snapshot() == before
    result = worker("improve", **args, **apply)
    assert result["applied"] and result["grading_checked"]
    assert worker("review")["spec"] == {**spec, **args["changes"]}
    with pytest.raises(ValueError, match="conflict"):
        worker("improve", **args, **apply)
    feedback = dict(draft_revision=result["draft_revision"], category="prompt",
                    feedback="지시가 빠져 있음", guidance="무엇을 구하는지 확인한다.")
    worker("feedback", **feedback)
    worker("feedback", **feedback)
    assert len(worker("review")["feedback"]) == 1
    assert not worker("context")["review_guidance"]
    with pytest.raises(ValueError, match="conflict"):
        worker("feedback", **{**feedback, "draft_revision": args["draft_revision"]})


def test_improve_mathmd_preserves_source(worker, mathmd):
    worker("author", mathmd=mathmd, test_answer="25")
    review = worker("review")
    assert review["mathmd"] == mathmd
    args = dict(draft_revision=review["draft_revision"], test_answer="25")
    with pytest.raises(ValueError, match="MathMD"):
        worker("improve", changes={"prompt": "x"}, **args)
    args["mathmd"] = mathmd.replace("value: 5", "value: 7").replace("correct: 25", "correct: 49")
    args["test_answer"] = "49"
    preview = worker("improve", **args)
    assert worker("export_mathmd")["mathmd"] == mathmd
    worker("improve", **args, apply=True, review_token=preview["review_token"])
    assert worker("export_mathmd")["mathmd"] == args["mathmd"]


def test_related_audit_scopes_and_feedback(worker, tmp_path):
    from build_source_index import build_index
    from offline_author import process

    with pytest.raises(ValueError, match="classification"):
        worker("audit")
    for pid, unit in [("A", "덧셈"), ("B", "덧셈"), ("C", "뺄셈"), ("D", "덧셈")]:
        folder = tmp_path / f"ko/초등학교 1학년_01.주관식/1학기_01단원_{unit}"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"{pid}.png").write_bytes(b"fixture")
    build_index(tmp_path)

    def call(action, pid="A", **args):
        return process(action, dict(problem_id=pid, **args), tmp_path)

    for pid in "ABC":
        call("author", pid, spec={"prompt": "2+3", "answer": {"value": "5"}}, test_answer="5")
    note = dict(feedback="개별 의견", category="prompt", draft_revision=call("review")["draft_revision"])
    call("feedback", **note, guidance="식 확인")
    assert call("context", "B")["review_guidance"][0]["guidance"] == "식 확인"
    assert not call("context", "C")["review_guidance"]
    result = call("audit")
    assert [row["problem_id"] for row in result["items"]] == ["B"]
    assert result["items"][0]["status"] == "PASS"
    assert result["visual_review_required"]
    call("feedback", **note)
    assert not call("context", "B")["review_guidance"]


def test_author_and_improve_sync_to_master_sqlite(worker, tmp_path, monkeypatch):
    from modu_math_web.problem_bank.repository import Repository

    db_path = tmp_path / "master.sqlite"
    repo = Repository(db_path, initialize=True)
    monkeypatch.setenv("MODU_PROBLEM_BANK_DB", str(db_path))

    spec = {"prompt": "2+3", "answer": {"value": "5"}}
    saved = worker("author", spec=spec, test_answer="5")
    assert saved["sqlite_sync"]["synced"] is True
    assert saved["sqlite_sync"]["action"] == "created"
    assert saved["sqlite_sync"]["revision"] == 1
    draft_dir = tmp_path / saved["editor_id"]
    assert sorted(p.name for p in draft_dir.iterdir()) == ["problem.svg"]

    review = worker("review")
    assert sorted(p.name for p in draft_dir.iterdir()) == ["problem.svg"]
    args = dict(
        changes={"prompt": "2+3은 얼마인가요?"},
        test_answer="5",
        draft_revision=review["draft_revision"],
    )
    preview = worker("improve", **args)
    improved = worker("improve", **args, apply=True, review_token=preview["review_token"])
    assert improved["sqlite_sync"]["synced"] is True
    assert improved["sqlite_sync"]["action"] == "updated"
    assert improved["sqlite_sync"]["revision"] == 2
    assert sorted(p.name for p in draft_dir.iterdir()) == ["problem.svg"]

    loaded = repo.get(saved["sqlite_sync"]["editor_id"])
    assert loaded["revision"] == 2
    assert "2+3은 얼마인가요?" in json.dumps(loaded["artifacts"], ensure_ascii=False)


def test_review_omits_static_guides_and_show_canvas_false_skips_preview(worker, tmp_path):
    worker("author", spec={"prompt": "1+2", "answer": {"value": "3"}}, test_answer="3")
    review = worker("review")
    assert "authoring" not in review
    assert "contracts" not in review
    assert "spec" in review and "draft_revision" in review

    block = {
        "id": "blk_arith_1",
        "type": "vertical_arithmetic",
        "operator": "+",
        "top": "12",
        "bottom": "34",
        "result": "46",
        "format": "vertical",
        "carryMode": "none",
        "resultDisplay": "blanks",
        "showGridLines": True,
        "blankSlots": [
            {"key": "res:1", "fieldIndex": 0, "answer": "4", "maxLength": 1},
            {"key": "res:0", "fieldIndex": 1, "answer": "6", "maxLength": 1},
        ],
    }
    changes = {
        "prompt": "다음을 계산하세요.",
        "slots": [],
        "answer": {
            "value": ["4", "6"],
            "values": ["4", "6"],
            "blanks": [{"id": "r1", "expected": "4"}, {"id": "r0", "expected": "6"}],
            "answer_key": [{"id": "r1", "value": "4"}, {"id": "r0", "value": "6"}],
            "presentation": {
                "mode": "panel_input",
                "show_canvas": False,
                "panel_blocks": [block],
            },
        },
    }
    args = dict(changes=changes, test_answer=["4", "6"], draft_revision=review["draft_revision"])
    preview = worker("improve", **args)
    assert preview["grading_checked"] is True
    assert preview["visual_review_required"] is False
    assert preview["visual_comparison"]["status"] == "SKIPPED"
    assert "preview_png" not in preview

    applied = worker("improve", **args, apply=True, review_token=preview["review_token"])
    assert applied["applied"] is True
    assert applied["visual_review_required"] is False
    assert applied["visual_comparison"]["status"] == "SKIPPED"
    assert "preview_png" not in applied


def test_review_and_improve_support_sqlite_subproblem_without_local_png(worker, tmp_path, monkeypatch):
    from modu_math_web.problem_bank.repository import Repository
    from offline_author import process

    db_path = tmp_path / "master.sqlite"
    repo = Repository(db_path, initialize=True)
    monkeypatch.setenv("MODU_PROBLEM_BANK_DB", str(db_path))

    # Create a problem in master.sqlite whose problem_id is NOT in source-index.sqlite3.
    seed = worker("author", spec={"prompt": "2+3", "answer": {"value": "5"}}, test_answer="5")
    seed_detail = repo.get(seed["sqlite_sync"]["editor_id"])
    sub_pid = "P3_1_01_00040_99999_1"
    repo.create_problem(
        editor_id=f"ko/TS_01/{sub_pid}.dsl.py",
        problem_id=sub_pid,
        language="ko",
        source_path=f"examples/problems/ko/TS_01/{sub_pid}.dsl.py",
        title=sub_pid,
        problem_type="short_answer",
        artifacts=seed_detail["artifacts"],
        dsl_source="# seeded",
        actor="test",
        reason="seed subproblem without png",
    )

    rev = process("review", {"problem_id": sub_pid}, tmp_path)
    assert rev["id"] == sub_pid
    assert "image" not in rev
    args = dict(
        problem_id=sub_pid,
        changes={"prompt": "2+3은?"},
        test_answer="5",
        draft_revision=rev["draft_revision"],
    )
    prev = process("improve", args, tmp_path)
    assert prev["grading_checked"] is True
    saved = process("improve", {**args, "apply": True, "review_token": prev["review_token"]}, tmp_path)
    assert saved["applied"] is True
    assert saved["sqlite_sync"]["synced"] is True
    assert saved["sqlite_sync"]["editor_id"] == f"ko/TS_01/{sub_pid}.dsl.py"
    assert saved["sqlite_sync"]["revision"] == 2


def test_panel_blocks_shorthand_expands_answer_and_skips_canvas_preview(worker):
    worker("author", spec={"prompt": "296 + 638 =", "answer": {"value": "934"}}, test_answer="934")
    review = worker("review")
    args = dict(
        changes={
            "prompt": "다음을 계산하세요.",
            "panel_blocks": [
                {
                    "id": "blk_arith_1",
                    "type": "vertical_arithmetic",
                    "operator": "+",
                    "top": "296",
                    "bottom": "638",
                    "result": "934",
                    "format": "horizontal",
                    "carryMode": "none",
                    "resultDisplay": "blanks",
                    "blankSlots": [
                        {"key": "res:2", "fieldIndex": 0, "answer": "9", "maxLength": 1},
                        {"key": "res:1", "fieldIndex": 1, "answer": "3", "maxLength": 1},
                        {"key": "res:0", "fieldIndex": 2, "answer": "4", "maxLength": 1},
                    ],
                }
            ],
        },
        test_answer=["9", "3", "4"],
        draft_revision=review["draft_revision"],
    )
    prev = worker("improve", **args)
    assert prev["grading_checked"] is True
    assert prev["visual_comparison"]["status"] == "SKIPPED"
    saved = worker("improve", **args, apply=True, review_token=prev["review_token"])
    assert saved["applied"] is True
    assert saved["visual_comparison"]["status"] == "SKIPPED"
