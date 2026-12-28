"""Read-only audit of persisted problem artifacts. Never execute problem DSL."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from offline_author import ROOT, setup
from modu_math.pipeline.author_contracts import INDEPENDENT_ANSWER_RULE
from modu_math_web.editor.services.contract_audit import audit
from modu_math_web.editor.services.visual_comparison import inspect_source


def source_inventory(root, authored):
    source_root = root / "ko" if (root / "ko").is_dir() else root
    paths = sorted(p for p in source_root.rglob("*.png") if p.name != "input.png")
    counts = Counter()
    issues = []
    with ThreadPoolExecutor(max_workers=4) as pool:
        for path, row in zip(paths, pool.map(inspect_source, paths)):
            counts[row["status"]] += 1
            if row["status"] != "READABLE":
                issues.append({"path": path.relative_to(root).as_posix(), **row})
    return {"total": len(paths), "counts": counts, "issues": issues,
            "source_only": sum(p.stem not in authored for p in paths)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Decode PNGs and check layout quality and SVG similarity")
    parser.add_argument("root", nargs="?", type=Path, default=ROOT)
    args = parser.parse_args()
    root = args.root.resolve(strict=True)
    if not root.is_dir():
        parser.error("Expected a directory")
    setup(ROOT)
    counts = Counter()
    authored = set()
    visual = Counter()
    independent = Counter()
    quality = Counter()
    for report in audit(root, full=args.full):
        path = Path(report["path"])
        authored.add(path.parent.parent.name if path.name == "problem" else path.name)
        if args.full:
            check = next((row for row in report.get("checks", [])
                          if row.get("id") == INDEPENDENT_ANSWER_RULE), {})
            independent[check.get("method") or check.get("status", "NOT_CHECKED")] += 1
            visual[report.get("visual", {}).get("status", "NOT_CHECKED")] += 1
            score = report.get("quality", {})
            ok = score.get("passed") and not score["metrics"]["out_of_bounds_count"]
            quality["PASS" if ok else "FAIL" if "passed" in score else "ERROR"] += 1
        counts[report["status"]] += 1
        print(json.dumps(report, ensure_ascii=False))
    summary = {"counts": counts}
    passed = bool(counts) and set(counts) == {"PASS"}
    if args.full:
        sources = source_inventory(root, authored)
        summary.update(sources=sources, visual=visual, quality=quality, independent=independent)
        passed = (passed and not sources["issues"] and not sources["source_only"]
                  and set(visual) == {"MATCH"} and set(quality) == {"PASS"}
                  and not set(independent).intersection({"not_checked", "NOT_CHECKED"}))
    print(json.dumps(summary, ensure_ascii=False))
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
