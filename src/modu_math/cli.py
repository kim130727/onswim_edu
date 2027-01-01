from __future__ import annotations

import argparse
import importlib.util
from pathlib import Path
from types import ModuleType
from typing import Any

from .adapters.dsl.legacy_problem import Problem as ModuMathProblem


def _load_module_from_python_file(path: str) -> ModuleType:
    path_obj = Path(path)
    spec = importlib.util.spec_from_file_location("user_problem_module", path_obj)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Cannot load module from {path}")

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _is_supported_problem_instance(value: Any) -> bool:
    if isinstance(value, ModuMathProblem):
        return True
    # Backward compatibility: legacy archive Problem may still be returned.
    try:
        from modu_semantic_archive.problem import Problem as ArchiveProblem

        return isinstance(value, ArchiveProblem)
    except Exception:
        return False


def _load_problem_from_python_file(path: str) -> Any:
    module = _load_module_from_python_file(path)
    if not hasattr(module, "build"):
        raise RuntimeError("Input file must define a build() function returning Problem")

    problem = module.build()
    if not _is_supported_problem_instance(problem):
        raise RuntimeError("build() must return modu_math.Problem (or legacy compatible Problem)")
    return problem


def _add_build_parser(subparsers: Any) -> None:
    build_parser = subparsers.add_parser("build")
    build_parser.add_argument("input", help="Python file defining build() -> Problem")
    build_parser.add_argument("-o", "--out", required=True, help="Output prefix path")
    build_parser.add_argument("--no-validate", action="store_true")
    build_parser.add_argument(
        "--emit-svg",
        action="store_true",
        help="Also write the optional derived SVG preview artifact.",
    )


def _add_build_semantic_parser(subparsers: Any) -> None:
    build_semantic_parser = subparsers.add_parser("build-semantic")
    build_semantic_parser.add_argument("input", help="semantic.json path")
    build_semantic_parser.add_argument("-o", "--out", required=True, help="Output prefix path")
    build_semantic_parser.add_argument("--no-input-validate", action="store_true")
    build_semantic_parser.add_argument("--no-output-validate", action="store_true")


def _add_audit_render_parser(subparsers: Any) -> None:
    p = subparsers.add_parser("audit-render", help="Audit captured render snapshots with author_contracts.")
    p.add_argument("directory", help="Directory containing captured snapshot.json files")


def _add_repair_render_parser(subparsers: Any) -> None:
    p = subparsers.add_parser("repair-render", help="Generate dry-run rule repair proposals for failed snapshots.")
    p.add_argument("directory", help="Directory containing captured snapshot.json files")
    p.add_argument("--max-ops", type=int, default=5, help="Max patch operations per snapshot (default: 5)")
    p.add_argument("--write", action="store_true", help="Write correction.json next to each failed snapshot")
    p.add_argument(
        "--apply-draft",
        action="store_true",
        help="Apply validated rule operations onto a copy in <target>/draft/renderer.json without touching originals",
    )


def _add_compare_render_parser(subparsers: Any) -> None:
    p = subparsers.add_parser("compare-render", help="Compare before/after render snapshots for improvement or regression.")
    p.add_argument("before", help="Path to before snapshot.json")
    p.add_argument("after", help="Path to after snapshot.json")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="modu")
    subparsers = parser.add_subparsers(dest="command", required=True)

    _add_build_parser(subparsers)
    _add_build_semantic_parser(subparsers)
    _add_audit_render_parser(subparsers)
    _add_repair_render_parser(subparsers)
    _add_compare_render_parser(subparsers)
    args = parser.parse_args(argv)

    if args.command == "build":
        problem = _load_problem_from_python_file(args.input)
        try:
            problem.save(
                args.out,
                validate=not args.no_validate,
                emit_semantic=False,
                emit_svg=bool(args.emit_svg),
            )
        except TypeError as exc:
            raise RuntimeError(
                "This build path requires a modu_math.Problem instance so semantic output can remain untouched. "
                "Please return modu_math.Problem from build()."
            ) from exc
        return 0

    if args.command == "build-semantic":
        # Keep legacy semantic-json conversion behavior for compatibility.
        from modu_semantic_archive.semantic_json_builder import build_from_semantic_file

        build_from_semantic_file(
            input_semantic_path=args.input,
            out_prefix=args.out,
            emit_py_path=None,
            validate_input=not args.no_input_validate,
            validate_output=not args.no_output_validate,
        )
        return 0

    if args.command == "audit-render":
        import json
        from .pipeline import author_contracts as contracts

        root = Path(args.directory)
        snapshots = sorted(root.rglob("snapshot.json"))
        counts = {"PASS": 0, "FAIL": 0, "NOT_CHECKED": 0, "ERROR": 0}
        failed_by_rule: dict[str, int] = {}
        for snap_path in snapshots:
            snapshot = json.loads(snap_path.read_text(encoding="utf-8"))
            report = contracts.evaluate({"render_snapshot": snapshot}, "render")
            counts[report["status"]] = counts.get(report["status"], 0) + 1
            for chk in report["checks"]:
                if chk["status"] != "PASS":
                    failed_by_rule[chk["id"]] = failed_by_rule.get(chk["id"], 0) + 1
            (snap_path.parent / "verification.json").write_text(
                json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
            )
        print(json.dumps({"total": len(snapshots), "counts": counts, "failed_by_rule": failed_by_rule}, ensure_ascii=False, indent=2))
        return 0 if snapshots else 1

    if args.command == "repair-render":
        import json
        from .pipeline import author_contracts as contracts
        from .pipeline.render_repair import apply_layout_patch_to_renderer, propose_rule_repair

        root = Path(args.directory)
        snapshots = sorted(root.rglob("snapshot.json"))
        summary = {"total": len(snapshots), "failed": 0, "rule": 0, "hybrid": 0, "manual_review": 0, "drafts_written": 0}
        for snap_path in snapshots:
            if snap_path.parent.name == "draft":
                continue
            snapshot = json.loads(snap_path.read_text(encoding="utf-8"))
            ver_path = snap_path.parent / "verification.json"
            verification = (
                json.loads(ver_path.read_text(encoding="utf-8"))
                if ver_path.exists()
                else contracts.evaluate({"render_snapshot": snapshot}, "render")
            )
            if verification.get("status") == "PASS":
                continue
            summary["failed"] += 1
            proposal = propose_rule_repair(snapshot, verification=verification, max_operations=args.max_ops)
            strat = proposal["strategy"]
            if strat in summary:
                summary[strat] += 1
            if args.write or args.apply_draft:
                (snap_path.parent / "correction.json").write_text(
                    json.dumps(proposal, ensure_ascii=False, indent=2), encoding="utf-8"
                )
            if args.apply_draft and proposal["operations"]:
                meta_path = snap_path.parent / "capture_meta.json"
                meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
                renderer_src = meta.get("renderer_path")
                if renderer_src and Path(renderer_src).exists():
                    renderer_data = json.loads(Path(renderer_src).read_text(encoding="utf-8"))
                    vb = renderer_data.get("view_box") or {}
                    vb_w = float(vb.get("width") or 0)
                    cw = float((snapshot.get("viewport") or {}).get("container_width") or 0)
                    scale_hint = (cw / vb_w) if (vb_w > 0 and cw > 0) else 1.0
                    patched = apply_layout_patch_to_renderer(
                        renderer_data, proposal["operations"], scale_hint=scale_hint
                    )
                    if patched["applied"]:
                        draft_dir = snap_path.parent / "draft"
                        draft_dir.mkdir(parents=True, exist_ok=True)
                        (draft_dir / "renderer.json").write_text(
                            json.dumps(patched["renderer"], ensure_ascii=False, indent=2), encoding="utf-8"
                        )
                        (draft_dir / "patch_receipt.json").write_text(
                            json.dumps(
                                {
                                    "problem_id": proposal["problem_id"],
                                    "viewport": proposal["viewport"],
                                    "source_renderer": str(renderer_src),
                                    "scale_hint": round(scale_hint, 4),
                                    "applied": patched["applied"],
                                    "skipped": patched["skipped"],
                                },
                                ensure_ascii=False,
                                indent=2,
                            ),
                            encoding="utf-8",
                        )
                        summary["drafts_written"] += 1
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0

    if args.command == "compare-render":
        import json
        from .pipeline.render_compare import compare_render_snapshots

        before = json.loads(Path(args.before).read_text(encoding="utf-8"))
        after = json.loads(Path(args.after).read_text(encoding="utf-8"))
        diff = compare_render_snapshots(before, after)
        print(json.dumps(diff, ensure_ascii=False, indent=2))
        return 1 if diff["regressed"] else 0

    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
