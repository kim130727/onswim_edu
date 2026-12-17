"""Tests for deterministic Studio revision scoring, improvement examples, and MCP benchmark freezing."""

from __future__ import annotations

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from modu_math_web.problem_bank.scoring import compute_human_score, score_artifacts
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore
from tools.batch_score_problems import batch_score_problem_dir, batch_score_studio_db
from tools.mcp_eval_benchmark import evaluate_benchmark, freeze_benchmark


def _sample_artifacts(*, overlap: bool = False, out_of_bounds: bool = False) -> dict:
    slot_a = {
        "id": "text_1",
        "kind": "text",
        "content": {"x": 40, "y": 40, "width": 200, "height": 40, "text": "3 + 5 = ?", "font_size": 18},
    }
    slot_b = {
        "id": "text_2",
        "kind": "text",
        "content": {
            "x": 45 if overlap else (620 if out_of_bounds else 40),
            "y": 42 if overlap else 140,
            "width": 200,
            "height": 40,
            "text": "답을 구하세요.",
            "font_size": 18,
        },
    }
    return {
        "semantic": {"problem_id": "p1", "answer": {"value": "8"}},
        "solvable": {"problem_id": "p1", "answer": {"value": "8"}},
        "layout": {
            "canvas": {"width": 640, "height": 640},
            "slots": [slot_a, slot_b],
        },
        "renderer": {"version": 1},
    }


def test_compute_human_score():
    assert compute_human_score(None) is None
    assert compute_human_score({}) is None
    assert compute_human_score({"content_accuracy": 5, "visual_layout": 5, "mobile_ux": 5, "answer_grading": 5}) == 100
    assert compute_human_score({"content_accuracy": 3, "visual_layout": 4, "mobile_ux": 3, "answer_grading": 2}) == 60


def test_score_artifacts_detects_overlap_and_bounds():
    clean = score_artifacts(_sample_artifacts())
    overlapped = score_artifacts(_sample_artifacts(overlap=True))
    oob = score_artifacts(_sample_artifacts(out_of_bounds=True))

    assert clean["auto_score"] > overlapped["auto_score"]
    assert any(d["code"] == "slot_overlap" for d in overlapped["deductions"])
    assert clean["auto_score"] > oob["auto_score"]
    assert any(d["code"] == "out_of_bounds" for d in oob["deductions"])


def test_studio_scores_and_improvement_benchmark(tmp_path: Path):
    db_path = tmp_path / "studio.sqlite3"
    store = StudioRevisionStore(db_path, initialize=True)

    before_art = _sample_artifacts(overlap=True)
    after_art = _sample_artifacts(overlap=False)

    rev_before = store.seed_approved("ko/test/p1", before_art, actor="admin", reason="initial")
    before_score = score_artifacts(before_art)
    store.record_revision_score(
        rev_before,
        auto_score=before_score["auto_score"],
        auto_breakdown=before_score,
        human_score=55,
        human_rubric={"content_accuracy": 4, "visual_layout": 1, "mobile_ux": 2, "answer_grading": 4},
        issue_tags=["overlap"],
        actor_type="human",
    )

    draft_ver = store.save_draft(
        "ko/test/p1",
        "teacher1",
        parent_revision=rev_before,
        expected_version=None,
        artifacts=after_art,
    )
    rev_after = store.commit("ko/test/p1", "teacher1", expected_version=draft_ver, reason="fix overlap")
    after_score = score_artifacts(after_art)
    store.record_revision_score(
        rev_after,
        auto_score=after_score["auto_score"],
        auto_breakdown=after_score,
        human_score=95,
        human_rubric={"content_accuracy": 5, "visual_layout": 5, "mobile_ux": 4, "answer_grading": 5},
        issue_tags=["overlap"],
        actor_type="mcp",
    )

    history = store.revision_history("ko/test/p1", author="teacher1")
    by_rev = {item["revision"]: item for item in history}
    assert by_rev[rev_after]["auto_score"] == after_score["auto_score"]
    assert by_rev[rev_after]["human_score"] == 95
    assert by_rev[rev_after]["actor_type"] == "mcp"
    assert by_rev[rev_after]["issue_tags"] == ["overlap"]

    examples = store.find_improvement_examples(issue_tag="overlap", min_delta=20, limit=10)
    assert len(examples) == 1
    assert examples[0]["before_revision"] == rev_before
    assert examples[0]["after_revision"] == rev_after
    assert examples[0]["score_delta"] == 40
    assert examples[0]["diff"] is not None

    bench_path = tmp_path / "mcp_benchmark_v1.json"
    frozen = freeze_benchmark(db_path, bench_path, min_delta=20, limit=10)
    assert frozen["case_count"] == 1
    report = evaluate_benchmark(bench_path)
    assert report["case_count"] == 1
    assert report["avg_delta"] > 0
    assert report["regression_count"] == 0


def test_batch_score_studio_db_and_problem_dir(tmp_path: Path):
    db_path = tmp_path / "batch_studio.sqlite3"
    store = StudioRevisionStore(db_path, initialize=True)
    store.seed_approved("ko/g3/clean", _sample_artifacts(), actor="admin", reason="seed clean")
    store.seed_approved("ko/g3/broken", _sample_artifacts(overlap=True, out_of_bounds=True), actor="admin", reason="seed broken")

    first = batch_score_studio_db(db_path, threshold=90)
    assert first["total_problems"] == 2
    assert first["newly_scored"] == 2
    assert first["skipped_already_scored"] == 0
    # Lowest score first
    assert first["items"][0]["editor_id"] == "ko/g3/broken"
    assert first["items"][0]["auto_score"] < first["items"][1]["auto_score"]

    # Second run skips already-scored items unless rescore=True
    second = batch_score_studio_db(db_path, threshold=90)
    assert second["newly_scored"] == 0
    assert second["skipped_already_scored"] == 2

    rescored = batch_score_studio_db(db_path, rescore=True, threshold=90)
    assert rescored["newly_scored"] == 2

    # Directory scanning mode
    root = tmp_path / "problems"
    for name, art in [("p_clean", _sample_artifacts()), ("p_overlap", _sample_artifacts(overlap=True))]:
        folder = root / name
        folder.mkdir(parents=True)
        for key, val in art.items():
            (folder / f"{key}.json").write_text(json.dumps(val), encoding="utf-8")

    dir_report = batch_score_problem_dir(root, threshold=90)
    assert dir_report["total_problems"] == 2
    assert dir_report["items"][0]["problem_path"] == "p_overlap"
    assert dir_report["items"][0]["auto_score"] < dir_report["items"][1]["auto_score"]
