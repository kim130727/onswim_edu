"""Batch auto-scoring for unreviewed Studio revisions or standalone problem directories."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from modu_math_web.problem_bank.scoring import score_artifacts
from modu_math_web.problem_bank.studio_revisions import StudioRevisionStore


def batch_score_studio_db(
    studio_db: Path,
    *,
    rescore: bool = False,
    threshold: int = 70,
    prefix: str = "",
) -> dict:
    """Score approved revisions in a Studio SQLite DB and rank lowest scores first."""
    store = StudioRevisionStore(studio_db, initialize=True)
    catalog: list[dict] = []
    offset = 0
    page_size = 100
    while True:
        batch = store.approved_catalog(prefix=prefix, offset=offset, limit=page_size)
        if not batch:
            break
        catalog.extend(batch)
        if len(batch) < page_size:
            break
        offset += page_size

    scored_count = 0
    skipped_count = 0
    items: list[dict] = []

    for entry in catalog:
        editor_id = entry["editor_id"]
        revision_id = entry["revision"]
        existing = store.get_revision_score(revision_id)
        if existing is not None and not rescore:
            skipped_count += 1
            breakdown = existing.get("auto_breakdown") or {}
            items.append({
                "editor_id": editor_id,
                "revision": revision_id,
                "auto_score": int(existing["auto_score"]),
                "human_score": existing.get("human_score"),
                "passed": bool(breakdown.get("passed", int(existing["auto_score"]) >= threshold)),
                "deductions": breakdown.get("deductions", []),
                "newly_scored": False,
            })
            continue

        artifacts = store.get_revision(editor_id, revision_id)
        computed = score_artifacts(artifacts)
        store.record_revision_score(
            revision_id,
            auto_score=computed["auto_score"],
            auto_breakdown=computed,
            actor_type=existing.get("actor_type", "human") if existing else "human",
        )
        scored_count += 1
        items.append({
            "editor_id": editor_id,
            "revision": revision_id,
            "auto_score": int(computed["auto_score"]),
            "human_score": existing.get("human_score") if existing else None,
            "passed": bool(computed["passed"]),
            "deductions": computed["deductions"],
            "newly_scored": True,
        })

    items.sort(key=lambda row: (row["auto_score"], row["editor_id"]))
    low_score_items = [row for row in items if row["auto_score"] < threshold]
    avg_score = round(sum(row["auto_score"] for row in items) / len(items), 2) if items else 0.0

    return {
        "mode": "studio_db",
        "source": str(studio_db),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_problems": len(items),
        "newly_scored": scored_count,
        "skipped_already_scored": skipped_count,
        "threshold": threshold,
        "low_score_count": len(low_score_items),
        "avg_auto_score": avg_score,
        "priority_review_items": low_score_items,
        "items": items,
    }


def _load_artifacts_from_dir(problem_dir: Path) -> dict | None:
    layout_file = problem_dir / "layout.json"
    if not layout_file.exists():
        return None
    artifacts: dict = {}
    for key in ("semantic", "solvable", "layout", "renderer"):
        path = problem_dir / f"{key}.json"
        if path.exists():
            artifacts[key] = json.loads(path.read_text(encoding="utf-8"))
    return artifacts if "layout" in artifacts else None


def batch_score_problem_dir(problem_dir: Path, *, threshold: int = 70) -> dict:
    """Scan a directory tree for problem folders containing layout.json and score each."""
    candidates: list[Path] = []
    if (problem_dir / "layout.json").exists():
        candidates.append(problem_dir)
    else:
        candidates.extend(sorted(p.parent for p in problem_dir.rglob("layout.json")))

    items: list[dict] = []
    for folder in candidates:
        artifacts = _load_artifacts_from_dir(folder)
        if artifacts is None:
            continue
        computed = score_artifacts(artifacts)
        rel = str(folder.relative_to(problem_dir)).replace("\\", "/") if folder != problem_dir else folder.name
        items.append({
            "problem_path": rel,
            "auto_score": int(computed["auto_score"]),
            "passed": bool(computed["passed"]),
            "deductions": computed["deductions"],
        })

    items.sort(key=lambda row: (row["auto_score"], row["problem_path"]))
    low_score_items = [row for row in items if row["auto_score"] < threshold]
    avg_score = round(sum(row["auto_score"] for row in items) / len(items), 2) if items else 0.0

    return {
        "mode": "problem_dir",
        "source": str(problem_dir),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "total_problems": len(items),
        "threshold": threshold,
        "low_score_count": len(low_score_items),
        "avg_auto_score": avg_score,
        "priority_review_items": low_score_items,
        "items": items,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Batch auto-score unreviewed problems and rank low scores first.")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--studio-db", type=Path, help="Path to Studio SQLite DB.")
    source.add_argument("--problem-dir", type=Path, help="Root directory containing problem JSON folders.")
    parser.add_argument("--rescore", action="store_true", help="Recompute auto_score even if already scored.")
    parser.add_argument("--threshold", type=int, default=70, help="Score threshold for priority review (default: 70).")
    parser.add_argument("--prefix", default="", help="Optional editor_id prefix filter for Studio DB.")
    parser.add_argument("--report", type=Path, default=None, help="Optional output path for JSON report.")
    args = parser.parse_args()

    if args.studio_db:
        report = batch_score_studio_db(
            args.studio_db, rescore=args.rescore, threshold=args.threshold, prefix=args.prefix,
        )
    else:
        report = batch_score_problem_dir(args.problem_dir, threshold=args.threshold)

    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    summary = {
        "mode": report["mode"],
        "total_problems": report["total_problems"],
        "low_score_count": report["low_score_count"],
        "avg_auto_score": report["avg_auto_score"],
        "report": str(args.report) if args.report else None,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
