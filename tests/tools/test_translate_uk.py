import json

import pytest

from tools import translate_uk as uk


def test_math_symbols_and_lines_survive():
    text = "  계산하세요 $1/2$ × □\n3 + 5\n"
    assert uk.translate(text, lambda s: s.replace("계산하세요", "Обчисліть")) == text.replace(
        "계산하세요", "Обчисліть"
    )


@pytest.mark.parametrize("output", ["", "한국어", "Знайдіть 999", "Знайдіть ZXQ2XZ ZXQ1XZ"])
def test_corrupt_translation_rejected(output):
    with pytest.raises(ValueError):
        uk.translate("찾으세요 ○ ×", lambda s: output)


def test_numeric_change_retried_with_placeholders():
    def send(text):
        return "Усього 42" if "12" in text else "Усього ZXQ1XZ"
    assert uk.translate("합계 12", send) == "Усього 12"


def test_existing_correction_preserved_and_source_change_blocked():
    original = {"k": {"source": "문제", "translation": "Задача"}}
    assert uk.fill(original, original, pytest.fail) == original
    with pytest.raises(ValueError, match="Source changed"):
        uk.fill({"k": {"source": "질문"}}, original, pytest.fail)


def test_draft_isolated_and_reopened(tmp_path, monkeypatch):
    monkeypatch.setattr(uk, "ROOT", tmp_path)
    dsl = tmp_path / "examples/problems/ko/unit/p.dsl.py"
    dsl.parent.mkdir(parents=True)
    source = 'from modu_math.dsl import Canvas, ProblemTemplate, TextSlot\n' \
             'PROBLEM_TEMPLATE=ProblemTemplate("p","문제",Canvas(640,640),(),(TextSlot(id="q",text="문제"),))'
    dsl.write_text(source, encoding="utf8")
    folder = tmp_path / "draft"
    folder.mkdir()
    (folder / "pyproject.toml").touch()
    key = uk.draft(folder, "p", dsl, lambda _: "Задача")
    assert key == "uk/unit/p.dsl.py"
    target = folder / "locales/uk/unit/p.json"
    assert json.loads(target.read_bytes())["strings"]["template.title"]["translation"] == "Задача"
    assert uk.draft(folder, "p", dsl, pytest.fail) == key
    assert not (tmp_path / "locales").exists()
    assert dsl.read_text(encoding="utf8") == source
