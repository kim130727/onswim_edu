"""Read-only checks on local authoring artifacts for CLI and editor."""
import json
from pathlib import Path

from modu_math.pipeline.author_contracts import ContractFailure, evaluate, prepare_slots, summarize


def audit_one(prefix: Path, *, full=False):
    from modu_math_web.editor.services.problems import ARTIFACT_FILES, _find_solvable_path
    from modu_math_web.problem_bank.editor_core import author_inputs, validate_schemas

    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))

    checks = []
    artifacts = {}
    for key in ("semantic", "layout", "renderer", "solvable"):
        path = (_find_solvable_path(prefix.parent, prefix.name) if key == "solvable"
                else prefix.with_name(prefix.name + ARTIFACT_FILES[key]))
        if path and path.is_file():
            try:
                artifacts[key] = read(path)
            except (OSError, ValueError) as exc:
                checks.append({"id": key, "status": "ERROR", "message": str(exc)})
    spec = prefix.parent / "author.json"
    if prefix.name == "problem" and spec.is_file():
        try:
            artifacts["slots"] = author_inputs(read(spec))[2]
        except Exception as exc:
            checks.append({"id": "author.json", "status": "ERROR", "message": str(exc)})
    if all(artifacts.get(key) is not None for key in ("layout", "renderer", "semantic", "solvable")):
        try:
            validate_schemas(artifacts)
        except ValueError as exc:
            checks.append({"id": "schema", "status": "FAIL", "message": str(exc)})
        else:
            checks.append({"id": "schema", "status": "PASS"})
    else:
        checks.append({"id": "schema", "status": "NOT_CHECKED", "message": "Incomplete bundle"})
    if "slots" in artifacts:
        try:
            _, preflight = prepare_slots(artifacts["slots"])
        except ContractFailure as exc:
            preflight = exc.report
    else:
        preflight = evaluate({}, "requires")
    checks.extend(preflight["checks"])
    checks.extend(evaluate(artifacts, "ensures")["checks"])
    result = {**summarize(checks), "repairs_in_memory": preflight.get("repairs", [])}
    if full:
        from modu_math.renderer.svg.render import render_svg
        from modu_math_web.problem_bank.scoring import score_artifacts
        from .visual_comparison import compare_preview

        try:
            result["quality"] = score_artifacts(artifacts)
        except Exception as exc:
            result["quality"] = {"error": str(exc)[:200]}
        source = (prefix.parent / "input.png" if prefix.name == "problem"
                  else prefix.with_name(prefix.name + ".png"))
        saved = prefix.with_name(prefix.name + ".svg")
        try:
            svg = (saved.read_text(encoding="utf-8") if saved.is_file()
                   else render_svg(artifacts["renderer"]) if artifacts.get("renderer") else "")
            result["visual"] = compare_preview(source, svg)
            result["visual"]["preview"] = "saved" if saved.is_file() else "renderer"
        except Exception as exc:
            result["visual"] = {"status": "ERROR", "message": str(exc)[:200]}
    return result


def audit(root, *, full=False):
    prefixes = {path.with_name(path.name.removesuffix(suffix))
                for suffix in (".dsl.py", ".layout.json", ".semantic.json", ".renderer.json")
                for path in root.rglob("*" + suffix)}
    for prefix in sorted(prefixes):
        try:
            result = audit_one(prefix, full=full)
        except Exception as exc:
            result = {"status": "ERROR", "message": str(exc)}
        yield {"path": prefix.relative_to(root).as_posix(), **result}
