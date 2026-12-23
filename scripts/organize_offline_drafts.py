"""Organize offline web editor draft folders so each problem has its source PNG, DSL, JSONs, and locale links in order."""
from __future__ import annotations

import argparse
from contextlib import closing
import json
from pathlib import Path
import re
import shutil
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
PROBLEMS_ROOT = ROOT / "examples" / "problems"
DRAFTS_ROOT = PROBLEMS_ROOT / "drafts" / "offline"
INDEX_PATH = PROBLEMS_ROOT / ".modu-cache" / "source-index.sqlite3"
VERSION_RE = re.compile(r"^[0-9a-f]{16}$")


def _lookup_source_png(problem_id: str, problems_root: Path) -> Path | None:
    index_path = problems_root / ".modu-cache" / "source-index.sqlite3"
    if not index_path.is_file():
        return None
    uri = index_path.as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True, timeout=1)) as db:
        row = db.execute(
            "SELECT source_path FROM sources WHERE problem_id = ?", (problem_id,)
        ).fetchone()
    if not row:
        return None
    png = (problems_root / row[0]).resolve()
    ko_root = (problems_root / "ko").resolve()
    if png.is_relative_to(ko_root) and png.is_file():
        return png
    return None


def organize_offline_drafts(
    repo_root: Path = ROOT,
    *,
    apply: bool = False,
) -> dict:
    problems_root = repo_root / "examples" / "problems"
    drafts_root = problems_root / "drafts" / "offline"
    locales_uk_root = repo_root / "locales" / "uk"
    overrides_uk_root = repo_root / "overrides" / "uk"

    report: dict = {
        "applied": apply,
        "drafts": [],
        "warnings": [],
    }
    if not drafts_root.is_dir():
        return report

    for problem_dir in sorted(p for p in drafts_root.iterdir() if p.is_dir() and not p.name.startswith(".")):
        pid = problem_dir.name
        has_flat = (problem_dir / "problem.dsl.py").is_file()
        versions = sorted(
            (v for v in problem_dir.iterdir() if v.is_dir() and VERSION_RE.fullmatch(v.name)),
            key=lambda p: p.stat().st_mtime_ns,
            reverse=True,
        )
        if not has_flat and not versions:
            report["warnings"].append(f"{pid}: 유효한 초안 파일(problem.dsl.py)이 없습니다.")
            continue
        if len(versions) > 1 or (has_flat and versions):
            report["warnings"].append(
                f"{pid}: 버전 폴더가 {len(versions) + (1 if has_flat else 0)}개 있습니다 ({[v.name for v in versions]}). 최신본 1개만 유지해야 합니다."
            )

        active = problem_dir if has_flat else versions[0]
        active_version = None if has_flat else active.name
        source_png = _lookup_source_png(pid, problems_root)
        target_png = active / "input.png"
        png_action = "missing_source"
        if source_png is not None:
            if target_png.is_file() and target_png.stat().st_size == source_png.stat().st_size:
                png_action = "up_to_date"
            else:
                png_action = "copied" if apply else "would_copy"
                if apply:
                    shutil.copy2(source_png, target_png)

        uk_locale = locales_uk_root / f"{pid}.json"
        uk_override = overrides_uk_root / f"{pid}.layout.json"

        entry = {
            "problem_id": pid,
            "version": active_version,
            "draft_dir": active.relative_to(repo_root).as_posix(),
            "source_png": source_png.relative_to(problems_root).as_posix() if source_png else None,
            "input_png_status": png_action,
            "has_dsl": (active / "problem.dsl.py").is_file(),
            "has_layout": (active / "problem.layout.json").is_file(),
            "has_renderer": (active / "problem.renderer.json").is_file(),
            "has_semantic": (active / "problem.semantic.json").is_file(),
            "has_solvable": any(active.glob("problem.solvable*.json")),
            "has_uk_locale": uk_locale.is_file(),
            "uk_locale_path": uk_locale.relative_to(repo_root).as_posix() if uk_locale.is_file() else None,
            "has_uk_override": uk_override.is_file(),
            "uk_override_path": uk_override.relative_to(repo_root).as_posix() if uk_override.is_file() else None,
        }
        report["drafts"].append(entry)

    if apply:
        manifest_path = drafts_root / "workspace_index.json"
        manifest_path.write_text(
            json.dumps(report["drafts"], ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        report["manifest"] = manifest_path.relative_to(repo_root).as_posix()

    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Copy source problem PNG as input.png into each draft folder and write workspace_index.json")
    args = parser.parse_args()
    result = organize_offline_drafts(apply=args.apply)
    sys.stdout.buffer.write((json.dumps(result, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
