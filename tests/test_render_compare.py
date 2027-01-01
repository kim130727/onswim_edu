from modu_math.pipeline.render_compare import (
    compare_render_snapshots,
    record_quality_pattern,
    search_quality_patterns,
)


def _snap(nodes, *, clipped=0, overlap=0, overflow=0, pairs=None):
    return {
        "schema_version": "render_snapshot.v1",
        "problem_meta": {"problem_key": "S3_elem_3_008540"},
        "viewport": {"layout_type": "mobile", "container_width": 358, "viewport_height": 844},
        "root_bounds": {"width": 358, "height": 500},
        "nodes": nodes,
        "metrics": {
            "node_count": len(nodes),
            "clipped_count": clipped,
            "overflow_count": overflow,
            "overlap_count": overlap,
            "overlap_pairs": pairs or [],
        },
    }


def test_compare_detects_improvement_and_minimal_move():
    before = _snap(
        [{"id": "txt_1", "source_ref": "slot.a", "kind": "text_box",
          "bbox": {"x": -10, "y": 40, "w": 120, "h": 30},
          "clipped": True, "overflow_x": False, "overflow_y": False}],
        clipped=1,
    )
    after = _snap(
        [{"id": "txt_1", "source_ref": "slot.a", "kind": "text_box",
          "bbox": {"x": 6, "y": 40, "w": 120, "h": 30},
          "clipped": False, "overflow_x": False, "overflow_y": False}],
        clipped=0,
    )
    diff = compare_render_snapshots(before, after, expected_targets={"slot.a"})
    assert diff["improved"] is True
    assert diff["regressed"] is False
    assert diff["contract_diff"]["resolved"] == ["render.clipped.v1"]
    assert diff["unexpected_moves"] == []
    assert diff["moved_elements"][0]["dx"] == 16.0


def test_compare_flags_regression_and_unexpected_moves():
    before = _snap(
        [
            {"id": "txt_1", "source_ref": "slot.a", "kind": "text_box",
             "bbox": {"x": 10, "y": 40, "w": 100, "h": 30},
             "clipped": False, "overflow_x": False, "overflow_y": False},
            {"id": "txt_2", "source_ref": "slot.b", "kind": "text_box",
             "bbox": {"x": 10, "y": 100, "w": 100, "h": 30},
             "clipped": False, "overflow_x": False, "overflow_y": False},
        ],
    )
    after = _snap(
        [
            {"id": "txt_1", "source_ref": "slot.a", "kind": "text_box",
             "bbox": {"x": 10, "y": 40, "w": 100, "h": 30},
             "clipped": False, "overflow_x": False, "overflow_y": False},
            {"id": "txt_2", "source_ref": "slot.b", "kind": "text_box",
             "bbox": {"x": 10, "y": 55, "w": 100, "h": 30},
             "clipped": False, "overflow_x": False, "overflow_y": False},
        ],
        overlap=1,
        pairs=[{"a": "txt_1", "b": "txt_2", "area_px": 1500}],
    )
    diff = compare_render_snapshots(before, after, expected_targets={"slot.a"})
    assert diff["regressed"] is True
    assert diff["improved"] is False
    assert diff["contract_diff"]["newly_failed"] == ["render.overlap.v1"]
    assert diff["unexpected_moves"] == ["slot.b"]


def test_quality_pattern_record_and_search_roundtrip(tmp_path):
    before = _snap([], clipped=1)
    after = _snap([], clipped=0)
    diff = compare_render_snapshots(before, after)

    rec = record_quality_pattern(
        tmp_path,
        problem_id="S3_elem_3_008540",
        viewport="mobile",
        contract_id="render.clipped.v1",
        repair_strategy="rule",
        operations=[{"op": "move", "target": "slot.a", "delta_x": 16, "delta_y": 0}],
        comparison=diff,
        result="success",
        human_verified=True,
    )
    assert rec["pattern_id"].startswith("PAT-RENDER_CLIPPED_V1-")
    found = search_quality_patterns(tmp_path, contract_id="render.clipped.v1", result="success")
    assert len(found) == 1
    assert found[0]["problem_id"] == "S3_elem_3_008540"
    assert search_quality_patterns(tmp_path, contract_id="render.overlap.v1") == []
