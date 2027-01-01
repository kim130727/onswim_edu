"""Audit captured render snapshots against author_contracts 'render' rules."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = REPO_ROOT / "src"
if str(SRC_DIR) not in sys.path:
    sys.path.insert(0, str(SRC_DIR))

from modu_math.pipeline import author_contracts as contracts


def audit_directory(root: Path) -> dict:
    snapshot_files = sorted(root.rglob("snapshot.json"))
    results = []
    counts = {"PASS": 0, "FAIL": 0, "NOT_CHECKED": 0, "ERROR": 0}
    failed_by_rule: dict[str, int] = {}

    for snap_path in snapshot_files:
        snapshot = json.loads(snap_path.read_text(encoding="utf-8"))
        report = contracts.evaluate({"render_snapshot": snapshot}, "render")
        status = report["status"]
        counts[status] = counts.get(status, 0) + 1

        rel = snap_path.parent.relative_to(root).as_posix()
        failed_rules = [c for c in report["checks"] if c["status"] != "PASS"]
        for c in failed_rules:
            failed_by_rule[c["id"]] = failed_by_rule.get(c["id"], 0) + 1

        verification_path = snap_path.parent / "verification.json"
        verification_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

        results.append({
            "target": rel,
            "status": status,
            "failed_rules": [{"id": c["id"], "message": c.get("message", "")} for c in failed_rules],
        })

    return {
        "total": len(snapshot_files),
        "counts": counts,
        "failed_by_rule": failed_by_rule,
        "results": results,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Audit captured render snapshots with author_contracts.")
    parser.add_argument(
        "directory",
        nargs="?",
        default=str(REPO_ROOT / ".tmp" / "review_artifacts" / "poc"),
        help="Root directory containing captured snapshot.json files",
    )
    args = parser.parse_args(argv)
    summary = audit_directory(Path(args.directory))
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0 if summary["total"] > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
