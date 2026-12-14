"""Freeze and evaluate Before(low-score) -> After(high-score) MCP benchmark sets."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from modu_math_web.problem_bank.scoring import score_artifacts
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


def freeze_benchmark(
    studio_db: Path,
    output_path: Path,
    *,
    min_delta: int = 10,
    limit: int = 50,
    issue_tag: str | None = None,
) -> dict:
    store = StudioRevisionStore(studio_db)
    examples = store.find_improvement_examples(issue_tag=issue_tag, min_delta=min_delta, limit=limit)
    cases = []
    for ex in examples:
        before_art = store.get_revision(ex["editor_id"], ex["before_revision"])
        after_art = store.get_revision(ex["editor_id"], ex["after_revision"])
        cases.append({
            **ex,
            "before_artifacts": before_art,
            "after_artifacts": after_art,
        })
    payload = {
        "schema_version": 1,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "source_db": str(studio_db),
        "min_delta": min_delta,
        "issue_tag": issue_tag,
        "case_count": len(cases),
        "cases": cases,
    }
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def evaluate_benchmark(benchmark_path: Path, candidates_dir: Path | None = None) -> dict:
    data = json.loads(benchmark_path.read_text(encoding="utf-8"))
    cases = data.get("cases", [])
    results = []
    regressions = 0
    passed = 0
    for idx, case in enumerate(cases):
        before_score = score_artifacts(case["before_artifacts"])["auto_score"]
        ref_after_score = score_artifacts(case["after_artifacts"])["auto_score"]
        candidate_art = case["after_artifacts"]
        if candidates_dir is not None:
            cand_file = candidates_dir / f"{case['before_revision']}_{case['after_revision']}.json"
            if cand_file.exists():
                candidate_art = json.loads(cand_file.read_text(encoding="utf-8"))
        cand_eval = score_artifacts(candidate_art)
        cand_score = cand_eval["auto_score"]
        delta = cand_score - before_score
        if delta < 0:
            regressions += 1
        if cand_eval["passed"] and cand_score >= before_score:
            passed += 1
        results.append({
            "index": idx,
            "editor_id": case["editor_id"],
            "before_revision": case["before_revision"],
            "after_revision": case["after_revision"],
            "before_auto_score": before_score,
            "reference_after_auto_score": ref_after_score,
            "candidate_auto_score": cand_score,
            "delta": delta,
            "passed": cand_eval["passed"],
            "issue_tags": case.get("issue_tags", []),
        })
    count = len(results)
    return {
        "benchmark": str(benchmark_path),
        "case_count": count,
        "avg_before_score": round(sum(r["before_auto_score"] for r in results) / count, 2) if count else 0.0,
        "avg_candidate_score": round(sum(r["candidate_auto_score"] for r in results) / count, 2) if count else 0.0,
        "avg_delta": round(sum(r["delta"] for r in results) / count, 2) if count else 0.0,
        "pass_rate": round(passed / count, 4) if count else 0.0,
        "regression_count": regressions,
        "results": results,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Freeze or evaluate MCP Before/After improvement benchmarks.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_freeze = sub.add_parser("freeze", help="Freeze top Before->After improvement pairs from a Studio SQLite DB.")
    p_freeze.add_argument("--studio-db", type=Path, required=True)
    p_freeze.add_argument("--output", type=Path, default=Path("data/eval/mcp_benchmark_v1.json"))
    p_freeze.add_argument("--min-delta", type=int, default=10)
    p_freeze.add_argument("--limit", type=int, default=50)
    p_freeze.add_argument("--issue-tag", default=None)

    p_eval = sub.add_parser("evaluate", help="Evaluate candidate artifacts against a frozen benchmark.")
    p_eval.add_argument("--benchmark", type=Path, required=True)
    p_eval.add_argument("--candidates-dir", type=Path, default=None)

    args = parser.parse_args()
    if args.command == "freeze":
        summary = freeze_benchmark(
            args.studio_db, args.output, min_delta=args.min_delta, limit=args.limit, issue_tag=args.issue_tag,
        )
        print(json.dumps({"output": str(args.output), "case_count": summary["case_count"]}, ensure_ascii=False))
        return 0
    report = evaluate_benchmark(args.benchmark, args.candidates_dir)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
