"""Compare trusted DSL fixtures with the pre-refactor output, without rebuilding originals."""

import hashlib
import json
import shutil
from pathlib import Path

import pytest

from modu_math.pipeline.validate_contracts import validate_contract_bundle
from modu_math_web.editor.services.build import compile_problem_artifacts
from modu_math_web.editor.services.content_store import paths_for
from modu_math_web.learning.models import answer_matches

FIXTURES = Path(__file__).parent / "fixtures" / "problems" / "ko"
BASELINE = FIXTURES.parents[1] / "phase0.json"
LAYERS = ("semantic", "solvable", "layout", "renderer", "svg")


def compile_copy(filename, root):
    target = root / "ko" / filename
    target.parent.mkdir(exist_ok=True)
    shutil.copyfile(FIXTURES / filename, target)
    result = compile_problem_artifacts(paths_for(root, "ko/" + filename))
    validate_contract_bundle(result["semantic"], result["layout"], result["renderer"])
    return result


def fingerprints(result):
    # Object key order is immaterial. Slot, choice and drawing order must be preserved.
    return {
        layer: hashlib.sha256(
            json.dumps(result[layer], ensure_ascii=False, sort_keys=True,
                       separators=(",", ":"), allow_nan=False).encode("utf-8")
        ).hexdigest()
        for layer in LAYERS
    }


def test_fixture_inventory():
    expected = json.loads(BASELINE.read_text(encoding="utf-8"))
    assert expected and set(expected) == {p.name for p in FIXTURES.glob("*.dsl.py")}


@pytest.mark.parametrize("filename", sorted(p.name for p in FIXTURES.glob("*.dsl.py")))
def test_compiled_problem(filename, tmp_path):
    expected = json.loads(BASELINE.read_text(encoding="utf-8"))[filename]
    result = compile_copy(filename, tmp_path)
    assert fingerprints(result) == expected


@pytest.mark.parametrize(("filename", "correct", "wrong"), [
    ("P3_1_01_00040_07646.dsl.py", "소방서", "학교"),
    ("P3_1_01_00040_15472.dsl.py", ["334", "415"], ["334", "416"]),
    ("P3_1_01_00040_15621.dsl.py", [60, 2, 90, 7, 697], [60, 2, 90, 7, 696]),
    ("S3_elem_3_008751.dsl.py", "X", "○"),
])
def test_student_grading(filename, correct, wrong, tmp_path):
    answer = compile_copy(filename, tmp_path)["solvable"]["answer"]
    assert answer_matches(answer, correct)
    assert not answer_matches(answer, wrong)
    assert not answer_matches(answer, "")
