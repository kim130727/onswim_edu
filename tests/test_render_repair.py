from modu_math.pipeline.render_repair import apply_layout_patch_to_renderer, propose_rule_repair


def _base_snapshot(nodes, metrics):
    return {
        "schema_version": "render_snapshot.v1",
        "problem_meta": {"problem_key": "S3_elem_3_008540"},
        "viewport": {"layout_type": "mobile", "container_width": 358, "viewport_height": 844},
        "root_bounds": {"width": 358, "height": 500},
        "nodes": nodes,
        "metrics": metrics,
    }


def test_clean_snapshot_returns_no_operations():
    snap = _base_snapshot(
        [{"id": "txt_1", "kind": "text_box", "bbox": {"x": 20, "y": 40, "w": 120, "h": 30},
          "clipped": False, "overflow_x": False, "overflow_y": False}],
        {"clipped_count": 0, "overflow_count": 0, "overlap_count": 0, "overlap_pairs": []},
    )
    proposal = propose_rule_repair(snap)
    assert proposal["strategy"] == "none"
    assert proposal["operations"] == []
    assert proposal["dry_run"] is True


def test_clipped_text_box_proposes_bounded_move_using_source_ref():
    snap = _base_snapshot(
        [{"id": "txt_1", "source_ref": "slot.label.1", "kind": "text_box",
          "bbox": {"x": -12, "y": 40, "w": 120, "h": 30},
          "clipped": True, "overflow_x": False, "overflow_y": False}],
        {"clipped_count": 1, "overflow_count": 0, "overlap_count": 0, "overlap_pairs": []},
    )
    proposal = propose_rule_repair(snap)
    assert proposal["strategy"] == "rule"
    assert proposal["preserve_semantics"] is True
    assert proposal["preserve_answer"] is True
    assert len(proposal["operations"]) == 1
    op = proposal["operations"][0]
    assert op["op"] == "move"
    assert op["target"] == "slot.label.1"
    assert op["delta_x"] == 16
    assert op["delta_y"] == 0


def test_small_overlap_proposes_minimal_vertical_separation():
    snap = _base_snapshot(
        [
            {"id": "box_a", "source_ref": "slot.a", "kind": "text_box",
             "bbox": {"x": 20, "y": 100, "w": 120, "h": 40},
             "clipped": False, "overflow_x": False, "overflow_y": False},
            {"id": "box_b", "source_ref": "slot.b", "kind": "text_box",
             "bbox": {"x": 20, "y": 130, "w": 120, "h": 40},
             "clipped": False, "overflow_x": False, "overflow_y": False},
        ],
        {"clipped_count": 0, "overflow_count": 0, "overlap_count": 1,
         "overlap_pairs": [{"a": "box_a", "b": "box_b", "area_px": 1200}]},
    )
    proposal = propose_rule_repair(snap)
    assert proposal["strategy"] == "rule"
    assert proposal["operations"][0]["op"] == "move"
    assert proposal["operations"][0]["target"] == "slot.b"
    assert proposal["operations"][0]["delta_y"] == 16


def test_large_overlap_escalates_to_manual_review():
    snap = _base_snapshot(
        [
            {"id": "box_a", "source_ref": "slot.a", "kind": "text_box",
             "bbox": {"x": 20, "y": 100, "w": 100, "h": 40},
             "clipped": False, "overflow_x": False, "overflow_y": False},
            {"id": "box_b", "source_ref": "slot.b", "kind": "text_box",
             "bbox": {"x": 20, "y": 105, "w": 100, "h": 40},
             "clipped": False, "overflow_x": False, "overflow_y": False},
        ],
        {"clipped_count": 0, "overflow_count": 0, "overlap_count": 1,
         "overlap_pairs": [{"a": "box_a", "b": "box_b", "area_px": 3500}]},
    )
    proposal = propose_rule_repair(snap)
    assert proposal["strategy"] == "manual_review"
    assert proposal["operations"] == []
    assert proposal["manual_reasons"]


def test_apply_layout_patch_mutates_copy_only_and_preserves_interaction():
    original = {
        "view_box": {"width": 640, "height": 640},
        "elements": [
            {
                "id": "slot.a.text",
                "source_ref": "slot.a",
                "type": "text",
                "text": "밑변 6cm",
                "attributes": {"x": 100, "y": 200, "width": 80, "height": 30},
                "interaction": {"kind": "answer_input", "field_index": 0},
            }
        ],
    }
    res = apply_layout_patch_to_renderer(
        original,
        [
            {"op": "move", "target": "slot.a", "delta_x": 10, "delta_y": -6},
            {"op": "expand_width", "target": "slot.a", "delta_w": 20},
            {"op": "delete", "target": "slot.a"},  # disallowed op must be skipped
        ],
        scale_hint=0.5,
    )
    # Original untouched
    assert original["elements"][0]["attributes"]["x"] == 100
    assert original["elements"][0]["attributes"]["width"] == 80
    # Copy patched with scale conversion (10 / 0.5 = 20, -6 / 0.5 = -12, 20 / 0.5 = 40)
    el = res["renderer"]["elements"][0]
    assert el["attributes"]["x"] == 120.0
    assert el["attributes"]["y"] == 188.0
    assert el["attributes"]["width"] == 120.0
    # Semantics/text/interaction preserved
    assert el["text"] == "밑변 6cm"
    assert el["interaction"] == {"kind": "answer_input", "field_index": 0}
    assert len(res["applied"]) == 2
    assert res["skipped"] == ["slot.a"]
