"""Before/After render snapshot comparison and Quality Pattern Dataset storage.

Supports:
- Comparing two render snapshots (before vs after repair) for contract resolution,
  regression detection (REG-001/REG-002), and minimal-patch verification.
- Recording verified success/failure repair patterns without personal data.
- Searching past patterns by contract_id / viewport / strategy.
"""
from __future__ import annotations

import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import author_contracts as contracts

AREA_KINDS = frozenset({"prompt_area", "canvas_area", "answer_area"})


def _failed_rule_ids(report: dict[str, Any]) -> list[str]:
    return sorted(
        str(c["id"])
        for c in report.get("checks", [])
        if isinstance(c, dict) and c.get("status") != "PASS"
    )


def compare_render_snapshots(
    before_snapshot: dict[str, Any],
    after_snapshot: dict[str, Any],
    *,
    before_verification: dict[str, Any] | None = None,
    after_verification: dict[str, Any] | None = None,
    expected_targets: set[str] | None = None,
    move_tolerance_px: float = 1.5,
) -> dict[str, Any]:
    """Compare before/after snapshots and classify improvement vs regression."""
    before_ver = before_verification or contracts.evaluate({"render_snapshot": before_snapshot}, "render")
    after_ver = after_verification or contracts.evaluate({"render_snapshot": after_snapshot}, "render")

    before_failed = set(_failed_rule_ids(before_ver))
    after_failed = set(_failed_rule_ids(after_ver))

    resolved = sorted(before_failed - after_failed)
    newly_failed = sorted(after_failed - before_failed)
    remaining = sorted(before_failed & after_failed)

    bm = before_snapshot.get("metrics") or {}
    am = after_snapshot.get("metrics") or {}
    metric_diff = {
        "overlap_delta": int(am.get("overlap_count") or 0) - int(bm.get("overlap_count") or 0),
        "clipped_delta": int(am.get("clipped_count") or 0) - int(bm.get("clipped_count") or 0),
        "overflow_delta": int(am.get("overflow_count") or 0) - int(bm.get("overflow_count") or 0),
        "node_count_delta": int(am.get("node_count") or 0) - int(bm.get("node_count") or 0),
    }

    before_nodes = {
        str(n.get("id")): n
        for n in (before_snapshot.get("nodes") or [])
        if isinstance(n, dict) and n.get("id") and n.get("kind") not in AREA_KINDS
    }
    after_nodes = {
        str(n.get("id")): n
        for n in (after_snapshot.get("nodes") or [])
        if isinstance(n, dict) and n.get("id") and n.get("kind") not in AREA_KINDS
    }

    moved_elements: list[dict[str, Any]] = []
    unexpected_moves: list[str] = []
    for node_id in sorted(set(before_nodes) & set(after_nodes)):
        bn = before_nodes[node_id]
        an = after_nodes[node_id]
        bb = bn.get("bbox") or {}
        ab = an.get("bbox") or {}
        dx = round(float(ab.get("x") or 0) - float(bb.get("x") or 0), 1)
        dy = round(float(ab.get("y") or 0) - float(bb.get("y") or 0), 1)
        dw = round(float(ab.get("w") or 0) - float(bb.get("w") or 0), 1)
        dh = round(float(ab.get("h") or 0) - float(bb.get("h") or 0), 1)
        if max(abs(dx), abs(dy), abs(dw), abs(dh)) >= move_tolerance_px:
            src = an.get("source_ref") or bn.get("source_ref")
            moved_elements.append({
                "id": node_id,
                "source_ref": src,
                "dx": dx,
                "dy": dy,
                "dw": dw,
                "dh": dh,
            })
            if expected_targets is not None and node_id not in expected_targets and (not src or src not in expected_targets):
                unexpected_moves.append(str(src or node_id))

    removed_nodes = sorted(set(before_nodes) - set(after_nodes))
    added_nodes = sorted(set(after_nodes) - set(before_nodes))

    regressed = bool(
        newly_failed
        or metric_diff["overlap_delta"] > 0
        or metric_diff["clipped_delta"] > 0
        or metric_diff["overflow_delta"] > 0
        or removed_nodes
    )
    improved = bool(
        not regressed
        and (
            resolved
            or metric_diff["overlap_delta"] < 0
            or metric_diff["clipped_delta"] < 0
            or metric_diff["overflow_delta"] < 0
        )
    )

    return {
        "before_status": before_ver.get("status"),
        "after_status": after_ver.get("status"),
        "improved": improved,
        "regressed": regressed,
        "contract_diff": {
            "resolved": resolved,
            "newly_failed": newly_failed,
            "remaining": remaining,
        },
        "metric_diff": metric_diff,
        "moved_elements": moved_elements,
        "unexpected_moves": unexpected_moves,
        "removed_nodes": removed_nodes,
        "added_nodes": added_nodes,
    }


def record_quality_pattern(
    dataset_dir: Path,
    *,
    problem_id: str,
    viewport: str,
    contract_id: str,
    repair_strategy: str,
    operations: list[dict[str, Any]],
    comparison: dict[str, Any],
    result: str,
    human_verified: bool = False,
    problem_type: str = "unknown",
) -> dict[str, Any]:
    """Persist a sanitized success/failure repair pattern to the quality dataset."""
    if result not in ("success", "failure"):
        raise ValueError(f"Invalid pattern result: {result}")

    bucket = "success_cases" if result == "success" else "failure_cases"
    target_dir = dataset_dir / bucket
    target_dir.mkdir(parents=True, exist_ok=True)

    fingerprint_src = json.dumps(
        {
            "problem_id": problem_id,
            "viewport": viewport,
            "contract_id": contract_id,
            "repair_strategy": repair_strategy,
            "operations": operations,
            "result": result,
        },
        sort_keys=True,
        ensure_ascii=False,
    )
    digest = hashlib.sha256(fingerprint_src.encode("utf-8")).hexdigest()[:12]
    pattern_id = f"PAT-{contract_id.replace('.', '_').upper()}-{digest}"

    record = {
        "pattern_id": pattern_id,
        "recorded_at": datetime.now(timezone.utc).isoformat(),
        "problem_id": problem_id,
        "problem_type": problem_type,
        "viewport": viewport,
        "contract_id": contract_id,
        "repair_strategy": repair_strategy,
        "operations": operations,
        "result": result,
        "human_verified": bool(human_verified),
        "improved": bool(comparison.get("improved")),
        "regressed": bool(comparison.get("regressed")),
        "metric_diff": comparison.get("metric_diff") or {},
    }
    out_path = target_dir / f"{pattern_id}.json"
    out_path.write_text(json.dumps(record, ensure_ascii=False, indent=2), encoding="utf-8")
    return record


def search_quality_patterns(
    dataset_dir: Path,
    *,
    contract_id: str | None = None,
    result: str | None = None,
    viewport: str | None = None,
    limit: int = 20,
) -> list[dict[str, Any]]:
    """Query stored repair patterns by contract, outcome, or viewport."""
    if not dataset_dir.exists():
        return []

    buckets = (
        ["success_cases"] if result == "success"
        else ["failure_cases"] if result == "failure"
        else ["success_cases", "failure_cases"]
    )
    matches: list[dict[str, Any]] = []
    for bucket in buckets:
        bdir = dataset_dir / bucket
        if not bdir.exists():
            continue
        for path in sorted(bdir.glob("*.json")):
            try:
                rec = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                continue
            if contract_id and rec.get("contract_id") != contract_id:
                continue
            if viewport and rec.get("viewport") != viewport:
                continue
            matches.append(rec)
            if len(matches) >= limit:
                return matches
    return matches
