"""Cross-boundary requires / ensures / invariants contracts between editor_next (TS)
and problem_bank.editor_core (Python).

Every supported authoring preset is compiled with `compile_author_spec`, piped
through the real bundled TypeScript editor conversion & patch pipeline, and the
resulting patches are applied back through `compile_layout_patches`.
"""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess

import pytest

from modu_math_web.problem_bank.editor_core import compile_author_spec, compile_layout_patches

REPO_ROOT = Path(__file__).resolve().parents[2]
EDITOR_ROOT = REPO_ROOT / "src" / "modu_math_web" / "editor_next"
BRIDGE_SCRIPT = EDITOR_ROOT / "scripts" / "editor-contract-bridge.mjs"


def _run_editor_bridge(items: list[dict]) -> list[dict]:
    node = shutil.which("node")
    if not node:
        pytest.skip("node is required for cross-boundary editor contract tests")
    proc = subprocess.run(
        [node, str(BRIDGE_SCRIPT)],
        input=json.dumps(items, ensure_ascii=False),
        text=True,
        encoding="utf-8",
        capture_output=True,
        cwd=str(EDITOR_ROOT),
        check=False,
    )
    assert proc.returncode == 0, f"editor-contract-bridge failed:\n{proc.stderr}"
    return json.loads(proc.stdout)


def _preset_specs() -> list[tuple[str, dict]]:
    return [
        (
            "mixed_fraction_preset",
            {
                "title": "대분수 테스트",
                "prompt": "대분수를 확인하세요.",
                "answer": {"value": "1"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {"id": "slot.math.mixed_fraction", "kind": "mixed_fraction", "whole": "1", "num": "2", "den": "5", "x": 220, "y": 180},
                ],
            },
        ),
        (
            "proper_fraction_preset",
            {
                "title": "진분수 테스트",
                "prompt": "분수를 확인하세요.",
                "answer": {"value": "3"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {"id": "slot.math.proper", "kind": "fraction", "num": "3", "den": "8", "x": 220, "y": 180},
                ],
            },
        ),
        (
            "choice_card_mixed_fraction",
            {
                "title": "대분수 보기 카드",
                "prompt": "알맞은 대분수를 고르세요.",
                "answer": {"value": "1"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {
                        "id": "slot.card1",
                        "kind": "choice_card",
                        "x": 120,
                        "y": 140,
                        "width": 160,
                        "height": 90,
                        "label": "①",
                        "mixed_fraction": {"whole": "2", "num": "1", "den": "7"},
                    },
                ],
            },
        ),
        (
            "math_expr_with_fractions",
            {
                "title": "분수 복합식",
                "prompt": "식을 확인하세요.",
                "answer": {"value": "3"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {
                        "id": "slot.expr",
                        "kind": "math_expr",
                        "x": 120,
                        "y": 160,
                        "items": [
                            {"kind": "mixed_fraction", "whole": "1", "num": "1", "den": "5"},
                            {"kind": "text", "text": "+"},
                            {"kind": "fraction", "num": "2", "den": "5"},
                        ],
                    },
                ],
            },
        ),
        (
            "number_line_preset",
            {
                "title": "수직선",
                "prompt": "수직선을 확인하세요.",
                "answer": {"value": "2"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {"id": "slot.nl", "kind": "number_line", "x": 80, "y": 180, "width": 440, "start": 0, "end": 1, "divisions": 4},
                ],
            },
        ),
        (
            "tape_diagram_preset",
            {
                "title": "띠그래프",
                "prompt": "띠그래프를 확인하세요.",
                "answer": {"value": "5"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {
                        "id": "slot.tape",
                        "kind": "tape_diagram",
                        "x": 80,
                        "y": 160,
                        "width": 420,
                        "height": 54,
                        "segments": [{"label": "2"}, {"label": "3"}],
                    },
                ],
            },
        ),
        (
            "basic_shapes_and_text_box",
            {
                "title": "기본 도형과 텍스트 상자",
                "prompt": "도형을 확인하세요.",
                "answer": {"value": "4"},
                "canvas": {"width": 640, "height": 360},
                "slots": [
                    {"id": "slot.note", "kind": "text_box", "text": "도형 설명", "x": 60, "y": 60, "width": 200, "height": 48, "font_size": 22},
                    {"id": "slot.box", "kind": "rect", "x": 80, "y": 160, "width": 120, "height": 80},
                    {"id": "slot.dot", "kind": "circle", "cx": 320, "cy": 200, "r": 30},
                ],
            },
        ),
    ]


def test_editor_backend_boundary_contracts_across_all_presets():
    compiled_map: dict[str, dict] = {}
    bridge_input: list[dict] = []

    for name, spec in _preset_specs():
        problem_id = f"contract_{name}"
        artifacts = compile_author_spec(problem_id, spec)
        compiled_map[name] = artifacts
        bridge_input.append(
            {
                "name": name,
                "detail": {
                    "problem_id": problem_id,
                    "layout": artifacts["layout"],
                    "renderer": artifacts["renderer"],
                },
            }
        )

    results = _run_editor_bridge(bridge_input)
    reload_checks: list[dict] = []

    for res in results:
        name = res["name"]
        artifacts = compiled_map[name]

        # INVARIANTS: composite ownership & zero-diff round-trip
        assert res["ownershipViolations"] == [], f"{name} ownership invariant failed: {res['ownershipViolations']}"
        assert res["roundTripViolations"] == [], f"{name} zero-diff round-trip invariant failed: {res['roundTripViolations']}"

        # REQUIRES: frontend move & delete patches must target resolvable slots
        assert res["moveRequiresViolations"] == [], f"{name} move requires failed: {res['moveRequiresViolations']}"
        assert res["deleteRequiresViolations"] == [], f"{name} delete requires failed: {res['deleteRequiresViolations']}"
        assert res["movePatches"], f"{name} expected at least one move patch"

        # ENSURES (move): backend compile_layout_patches accepts frontend move patches
        moved_artifacts, applied = compile_layout_patches(artifacts, res["movePatches"])
        assert applied, f"{name} move patches were not applied"
        reload_checks.append(
            {
                "name": f"{name}__after_move",
                "detail": {
                    "problem_id": f"contract_{name}",
                    "layout": moved_artifacts["layout"],
                    "renderer": moved_artifacts["renderer"],
                },
            }
        )

        # ENSURES (delete): backend removes all sub-slots with zero orphans
        no_sem = {**artifacts, "semantic": None}
        deleted_artifacts, _ = compile_layout_patches(no_sem, res["deletePatches"])
        remaining_ids = {s["id"] for s in deleted_artifacts["layout"]["slots"]}
        orphaned = [sid for sid in res["deletedSlotIds"] if sid in remaining_ids]
        assert orphaned == [], f"{name} delete left orphaned sub-slots: {orphaned}"

    # INVARIANTS (post-move reload): reloaded artifacts must also satisfy zero-diff round-trip
    reload_results = _run_editor_bridge(reload_checks)
    for res in reload_results:
        assert res["ownershipViolations"] == [], f"{res['name']} post-move ownership failed: {res['ownershipViolations']}"
        assert res["roundTripViolations"] == [], f"{res['name']} post-move zero-diff failed: {res['roundTripViolations']}"
