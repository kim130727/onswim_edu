"""Read-only Studio approval checks used by the offline MathMD worker."""

import difflib
import json
import os
from pathlib import Path

from modu_math.dsl import compile_problem_template_to_layout
from modu_math.dsl.exporter import problem_template_from_layout
from modu_math.pipeline import mathmd
from modu_math.pipeline.validate_contracts import validate_contract_bundle
from modu_math.renderer.compiler import compile_renderer_json
from modu_math.renderer.svg.render import render_svg

from .repository import digest, encode
from .scoring import score_artifacts
from .studio_revisions import StudioRevisionStore


def review_choice(pid, revision, artifacts, submitted, *, answer_matches):
    """Read-only diagnostic. The approval supplies the non-editable semantic context."""
    layout = artifacts["layout"]
    semantic = artifacts["semantic"]
    answer = artifacts["solvable"]["answer"]
    if not answer.get("choices") or semantic.get("answer") != answer:
        raise ValueError("Unsupported approval or inconsistent choice answer")
    question = semantic["prompt"]
    if not isinstance(question, str) or not question.strip() or "\n" in question:
        raise ValueError("Expected a single prompt line")
    # This format is deliberately separate from editable MathMD 0.1.
    document = (
        f'---\nmode: review\nid: "{pid}"\nbase_revision: "{revision}"\n---\n\n'
        f"# 문제\n\n{question}\n\n## 캔버스\n\n```math-component\n{encode(layout)}\n```\n\n"
        f"## 답안\n\n```math-answer\n{encode(answer)}\n```\n"
    )
    lines = document.split("\n")
    recovered = json.loads(lines[lines.index("```math-component") + 1])
    key = json.loads(lines[lines.index("```math-answer") + 1])
    if lines[lines.index("# 문제") + 2] != question or key != answer:
        raise ValueError("Prompt or answer changed during review")
    template = problem_template_from_layout(recovered, semantic=semantic)
    rebuilt = compile_problem_template_to_layout(template)
    renderer = compile_renderer_json(rebuilt)
    validate_contract_bundle(semantic, rebuilt, renderer)
    if rebuilt != layout or renderer != artifacts["renderer"] or (
        "svg" in artifacts and render_svg(renderer) != artifacts["svg"]
    ):
        raise ValueError("Lossy choice layout, renderer or SVG round trip")
    if not answer_matches(key, submitted):
        raise ValueError("Independent test_answer does not match approved choices")
    ids = [entry["id"] for entry in key["answer_key"]]
    if not ids or not answer_matches(key, ids) or answer_matches(key, ids[:-1]):
        raise ValueError("Choice grading regression")
    score = score_artifacts(artifacts)
    layers = ["prompt", "layout", "renderer", "answer"]
    if "svg" in artifacts:
        layers.append("svg")
    return {"review_document": document, "roundtrip": layers,
            "grading_checked": True, "deductions": score["deductions"]}


class Approval:
    def __init__(self, editor_id, pid, args, status):
        path = os.environ.get("MODU_STUDIO_DB")
        if not path:
            raise ValueError("Set MODU_STUDIO_DB to the trusted local Studio SQLite database")
        self.store = StudioRevisionStore(Path(path))
        self.editor_id = editor_id
        self.pid = pid
        self.apply = args.get("apply", False)
        if type(self.apply) is not bool:
            raise ValueError("apply must be a boolean")
        self.snapshot = self.store.mathmd_snapshot(editor_id)
        revision, fingerprint, pending, artifacts = self.snapshot
        self.revision = str(revision)
        self.artifacts = artifacts
        self.result = {"approved_revision": revision, "pending": pending, "applied": False}
        self.layers = ["semantic", "solvable", "layout", "renderer"]
        if any(artifacts[k].get("problem_id") != pid for k in self.layers):
            raise ValueError("Approval belongs to another problem")
        if "svg" in artifacts:
            self.layers.append("svg")
        if any(artifacts[k] for k in artifacts.keys() - set(self.layers)):
            raise ValueError("Approval contains unsupported assets or fields")
        self.status = status
        self.token = digest(encode([editor_id, revision, fingerprint, status, args["test_answer"]]).encode())
        if self.apply and (pending or args.get("review_token") != self.token):
            raise ValueError("Pending Studio edits or review_token conflict. Preview again.")

    def prepare(self, previous, submitted, *, answer_matches):
        intent = self.artifacts["semantic"]["metadata"].get("author_math") or {}
        area = intent.get("object") in mathmd.DIMENSIONS and intent.get("operation") == "area"
        if not area and not mathmd.responses.supported(self.artifacts):
            if self.apply:
                raise ValueError("Unsupported approval is read-only")
            self.result.update(review_choice(self.pid, self.revision, self.artifacts, submitted,
                                             answer_matches=answer_matches))
            self.result["state"] = "read_only"
            return None
        text = mathmd.approved_document(self.pid, int(self.revision), self.artifacts, previous)
        self.result["diff"] = "\n".join(difflib.unified_diff(
            (previous or "").splitlines(), text.splitlines(), "local", "approved", lineterm=""))
        self.result["mathmd"] = text
        self.result["state"] = "pending" if self.result["pending"] else "ready"
        return text

    def verify(self, candidate):
        for layer in self.layers:
            if candidate[layer] != self.artifacts[layer]:
                raise ValueError(f"Lossy approval round trip: {layer}")
        self.result["roundtrip"] = self.layers
        if not self.result["pending"]:
            self.result["review_token"] = self.token

    def recheck(self):
        if self.store.mathmd_snapshot(self.editor_id)[:3] != self.snapshot[:3]:
            raise ValueError("Studio approval or pending edits changed during sync")
