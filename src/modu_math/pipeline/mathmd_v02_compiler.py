"""Compile Editor Contract First MathMD v0.2 documents through the real Editor API to SVG."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import yaml

from modu_math.pipeline.mathmd_v02_contract import (
    ParsedMathMDv02,
    _strip_code,
    parse_and_validate_mathmd_v02,
)
from modu_math.renderer import compile_renderer_json
from modu_math.renderer.svg.render import render_svg
from modu_math_web.problem_bank.editor_core import (
    compile_author_spec,
    compile_layout_patches,
)


def _parse_kv_params(cell: str) -> dict[str, Any]:
    raw = _strip_code(cell)
    if not raw:
        return {}
    try:
        parsed = yaml.safe_load("{" + raw + "}")
        if isinstance(parsed, dict):
            return parsed
    except yaml.YAMLError:
        pass
    return {}


def _iso_cube_slots(prefix: str, matrix: list[list[int]], ox: float, oy: float) -> list[dict[str, Any]]:
    """Expand a 2D voxel height matrix into crisp isometric cube polygons + front arrow."""
    slots: list[dict[str, Any]] = []
    # Isometric basis: right-down along col, left-down along row (from back to front), up along z.
    dx_c, dy_c = 26.0, 12.0
    dx_r, dy_r = -26.0, 12.0
    dz = 28.0
    idx = 0
    rows = len(matrix)
    cols = len(matrix[0]) if rows else 0

    def pt(r: float, c: float, z: float) -> list[float]:
        return [round(ox + c * dx_c + r * dx_r, 1), round(oy + c * dy_c + r * dy_r - z * dz, 1)]

    # Painter's order: back-to-front (r: 0..rows-1), left-to-right (c: 0..cols-1), bottom-to-top (z)
    for r in range(rows):
        for c in range(cols):
            h = int(matrix[r][c])
            for z in range(h):
                idx += 1
                # Top face
                slots.append({
                    "id": f"{prefix}.c{idx}_top", "kind": "polygon",
                    "points": [pt(r, c, z + 1), pt(r, c + 1, z + 1), pt(r + 1, c + 1, z + 1), pt(r + 1, c, z + 1)],
                    "fill": "#e4c29a", "stroke": "#7a5330", "stroke_width": 1.6,
                })
                # Front-left face (facing '앞' along +r)
                slots.append({
                    "id": f"{prefix}.c{idx}_front", "kind": "polygon",
                    "points": [pt(r + 1, c, z + 1), pt(r + 1, c + 1, z + 1), pt(r + 1, c + 1, z), pt(r + 1, c, z)],
                    "fill": "#cfa273", "stroke": "#7a5330", "stroke_width": 1.6,
                })
                # Right face (along +c)
                slots.append({
                    "id": f"{prefix}.c{idx}_right", "kind": "polygon",
                    "points": [pt(r, c + 1, z + 1), pt(r + 1, c + 1, z + 1), pt(r + 1, c + 1, z), pt(r, c + 1, z)],
                    "fill": "#b88757", "stroke": "#7a5330", "stroke_width": 1.6,
                })
    # Front indicator badge + arrow
    fx, fy = pt(rows + 0.3, 0.4, 0)
    slots.append({
        "id": f"{prefix}.front_badge", "kind": "circle",
        "cx": fx - 12, "cy": fy + 16, "r": 14,
        "fill": "#b9d4ee", "stroke": "#4b7aa8", "stroke_width": 1.4,
    })
    slots.append({
        "id": f"{prefix}.front_text", "kind": "text_box", "text": "앞",
        "x": fx - 26, "y": fy + 4, "width": 28, "height": 24,
        "font_size": 14, "align": "center", "valign": "middle", "fill": "#1f3a56",
    })
    return slots


def _projection_grid_slots(slot_id: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand 위/앞/옆 2D projection view into badge + wood-toned grid rects."""
    x = float(params.get("x", 220))
    y = float(params.get("y", 110))
    title = str(params.get("title", ""))
    cell = 34.0
    slots: list[dict[str, Any]] = []
    badge_colors = {"위": "#f6c1cf", "앞": "#b9d4ee", "옆": "#b6dda8"}
    slots.append({
        "id": f"{slot_id}.badge_bg", "kind": "rect",
        "x": x + 22, "y": y - 34, "width": 52, "height": 26,
        "fill": badge_colors.get(title, "#e2e8f0"), "stroke": "#94a3b8", "stroke_width": 1.0,
    })
    slots.append({
        "id": f"{slot_id}.badge_text", "kind": "text_box", "text": title,
        "x": x + 22, "y": y - 34, "width": 52, "height": 26,
        "font_size": 15, "align": "center", "valign": "middle", "fill": "#1e293b",
    })
    if "grid" in params:
        grid = params["grid"]
        for r, row in enumerate(grid):
            for c, val in enumerate(row):
                slots.append({
                    "id": f"{slot_id}.r{r}c{c}", "kind": "rect",
                    "x": x + c * cell, "y": y + r * cell, "width": cell, "height": cell,
                    "fill": "#d4ae84" if val else "#ffffff",
                    "stroke": "#7a5330" if val else "#60a5fa",
                    "stroke_width": 1.6,
                    **({} if val else {"stroke_dasharray": "4 3"}),
                })
    elif "heights" in params:
        heights = params["heights"]
        max_h = max(heights) if heights else 1
        for c, h in enumerate(heights):
            for level in range(max_h):
                filled = (max_h - level) <= h
                slots.append({
                    "id": f"{slot_id}.c{c}l{level}", "kind": "rect",
                    "x": x + c * cell, "y": y + level * cell, "width": cell, "height": cell,
                    "fill": "#d4ae84" if filled else "#ffffff",
                    "stroke": "#7a5330" if filled else "#60a5fa",
                    "stroke_width": 1.6,
                    **({} if filled else {"stroke_dasharray": "4 3"}),
                })
    return slots


def _estimate_text_em(text: str) -> float:
    """Estimate single-line visual width in em units for Korean/ASCII mixed table cells."""
    units = 0.0
    for ch in text:
        if ord(ch) > 127:
            units += 1.0
        elif ch in " .,:;()[]il1":
            units += 0.45
        else:
            units += 0.62
    return units


def _data_table_slots(slot_id: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand a standard data table (rows: [[...], ...], optional title) into crisp bordered cells."""
    rows = params.get("rows") or []
    if not rows or not isinstance(rows, list):
        return []
    title = str(params.get("title") or "").strip()
    x = float(params.get("x", 60.0))
    y = float(params.get("y", 170.0))
    total_w = float(params.get("width", 740.0))
    row_h = float(params.get("row_height", 48.0))
    header_col = bool(params.get("header_col", True))
    header_row = bool(params.get("header_row", False))
    valid_rows = [r for r in rows if isinstance(r, list)]
    ncols = max((len(r) for r in valid_rows), default=0)
    if ncols < 1:
        return []

    # Size each column proportionally to its widest cell so decimals/labels stay on one line.
    col_ems = [1.5] * ncols
    for row in valid_rows:
        for c_idx in range(min(ncols, len(row))):
            col_ems[c_idx] = max(col_ems[c_idx], _estimate_text_em(str(row[c_idx])))
    weights = [em + 1.0 for em in col_ems]
    weight_sum = sum(weights) or float(ncols)
    col_widths = [round(total_w * w / weight_sum, 1) for w in weights]
    # Keep exact total width on the last column.
    col_widths[-1] = round(total_w - sum(col_widths[:-1]), 1)

    if "font_size" in params:
        cell_font = int(params["font_size"])
    else:
        max_cap = 17 if ncols >= 6 else 18
        fit_candidates = [
            max(13, int((cw - 12.0) / max(1.0, em * 1.18)))
            for cw, em in zip(col_widths, col_ems)
        ]
        cell_font = max(13, min(max_cap, min(fit_candidates)))

    slots: list[dict[str, Any]] = []
    table_y = y
    if title:
        slots.append({
            "id": f"{slot_id}.title", "kind": "text_box", "text": title,
            "x": x, "y": round(y - 48.0, 1), "width": total_w, "height": 34.0,
            "font_size": 19, "align": "center", "valign": "middle", "fill": "#1e293b",
        })
    for r_idx, row in enumerate(valid_rows):
        cx = x
        cy = table_y + r_idx * row_h
        for c_idx in range(ncols):
            cw = col_widths[c_idx]
            val = str(row[c_idx]) if c_idx < len(row) else ""
            is_hdr = (header_col and c_idx == 0) or (header_row and r_idx == 0)
            slots.append({
                "id": f"{slot_id}.r{r_idx}c{c_idx}_bg", "kind": "rect",
                "x": round(cx, 1), "y": round(cy, 1), "width": cw, "height": row_h,
                "fill": "#b8cde8" if is_hdr else "#ffffff",
                "stroke": "#94a3b8", "stroke_width": 1.4,
            })
            slots.append({
                "id": f"{slot_id}.r{r_idx}c{c_idx}_tx", "kind": "text_box", "text": val,
                "x": round(cx + 4, 1), "y": round(cy + 4, 1), "width": round(cw - 8, 1), "height": round(row_h - 8, 1),
                "font_size": cell_font, "align": "center", "valign": "middle", "fill": "#1e293b",
            })
            cx += cw
    return slots


def _tally_board_slots(slot_id: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand chalkboard tally table into vector frame, labels, and 5-bar bundles."""
    x, y, w, h = 150.0, 110.0, 560.0, 260.0
    rows = params.get("rows", [])
    title = str(params.get("title", "표"))
    slots: list[dict[str, Any]] = [
        {"id": f"{slot_id}.frame", "kind": "rect", "x": x, "y": y, "width": w, "height": h,
         "fill": "#2f6b48", "stroke": "#a67c52", "stroke_width": 8.0},
        {"id": f"{slot_id}.title", "kind": "text_box", "text": title,
         "x": x + 40, "y": y + 18, "width": w - 80, "height": 36,
         "font_size": 24, "align": "center", "valign": "middle", "fill": "#facc15"},
    ]
    for r_idx, (name, count) in enumerate(rows):
        ry = y + 76 + r_idx * 54
        slots.append({
            "id": f"{slot_id}.name_{r_idx}", "kind": "text_box", "text": str(name),
            "x": x + 50, "y": ry, "width": 120, "height": 34,
            "font_size": 21, "align": "left", "valign": "middle", "fill": "#ffffff",
        })
        tx = x + 200
        full_groups, rem = divmod(int(count), 5)
        for g in range(full_groups):
            gx = tx + g * 76
            for b in range(4):
                bx = gx + b * 12
                slots.append({
                    "id": f"{slot_id}.t_{r_idx}_g{g}_b{b}", "kind": "line",
                    "x1": bx + 6, "y1": ry + 4, "x2": bx, "y2": ry + 32,
                    "stroke": "#ffffff", "stroke_width": 2.2,
                })
            # 5th diagonal slash across the 4 bars
            slots.append({
                "id": f"{slot_id}.t_{r_idx}_g{g}_slash", "kind": "line",
                "x1": gx - 4, "y1": ry + 8, "x2": gx + 44, "y2": ry + 28,
                "stroke": "#ffffff", "stroke_width": 2.2,
            })
        rx = tx + full_groups * 76
        for b in range(rem):
            bx = rx + b * 12
            slots.append({
                "id": f"{slot_id}.t_{r_idx}_rem_{b}", "kind": "line",
                "x1": bx + 6, "y1": ry + 4, "x2": bx, "y2": ry + 32,
                "stroke": "#ffffff", "stroke_width": 2.2,
            })
    return slots


def _vertical_arithmetic_slots(slot_id: str, params: dict[str, Any]) -> list[dict[str, Any]]:
    """Expand vertical arithmetic body (operands, operator, horizontal bar)."""
    operands = params.get("operands", [664, 257])
    op = str(params.get("op", "+"))
    x = float(params.get("x", 180))
    y = float(params.get("y", 110))
    slots: list[dict[str, Any]] = []
    # Digit columns aligned with blanks (205, 245, 285)
    col_x = [205.0, 245.0, 285.0]
    for row_i, num in enumerate(operands):
        digits = list(str(num).rjust(3))
        ry = y + 32 + row_i * 44
        if row_i == 1:
            slots.append({
                "id": f"{slot_id}.op", "kind": "text_box", "text": op,
                "x": x - 18, "y": ry, "width": 32, "height": 36,
                "font_size": 28, "align": "center", "valign": "middle", "fill": "#111827",
            })
        for ci, ch in enumerate(digits):
            slots.append({
                "id": f"{slot_id}.r{row_i}_c{ci}", "kind": "text_box", "text": ch,
                "x": col_x[ci], "y": ry, "width": 34, "height": 36,
                "font_size": 28, "align": "center", "valign": "middle", "fill": "#111827",
            })
    slots.append({
        "id": f"{slot_id}.bar", "kind": "line",
        "x1": x - 16, "y1": y + 124, "x2": col_x[-1] + 40, "y2": y + 124,
        "stroke": "#111827", "stroke_width": 2.6,
    })
    return slots


def build_author_spec_from_v02(doc: ParsedMathMDv02) -> dict[str, Any]:
    """Translate a validated MathMD v0.2 (mode='author') into a ProblemAuthorSpec."""
    answer_mode = doc.meta["answer_mode"]
    slots: list[dict[str, Any]] = []
    has_question = False

    for row in doc.elements:
        sid = _strip_code(row["요소 ID"])
        kind = _strip_code(row["에디터 종류"])
        params = _parse_kv_params(row.get("핵심 속성 / 파라미터", ""))

        if sid == "slot.question":
            has_question = True
            slots.append({
                "id": sid, "kind": "text_box", "text": doc.prompt,
                "semantic_role": "question",
                "x": float(params.get("x", 40)), "y": float(params.get("y", 20)),
                "width": float(params.get("width", 820)), "height": float(params.get("height", 64)),
                "font_size": 22,
            })
        elif kind == "text_box":
            slots.append({
                "id": sid, "kind": "text_box", "text": str(params.get("text", "")),
                "x": float(params.get("x", 40)), "y": float(params.get("y", 100)),
                "width": float(params.get("width", 40)), "height": float(params.get("height", 32)),
                "font_size": 22, "align": "center", "valign": "middle",
            })
        elif kind == "table" and ("grid" in params or "heights" in params):
            slots.extend(_projection_grid_slots(sid, params))
        elif kind == "table" and params.get("style") == "chalkboard":
            slots.extend(_tally_board_slots(sid, params))
        elif kind == "table" and "rows" in params:
            slots.extend(_data_table_slots(sid, params))
        elif kind == "interactiveWidget(voxel_3d)":
            ox = float(params.get("x", 70)) + 78.0
            oy = float(params.get("y", 270)) + 86.0
            slots.extend(_iso_cube_slots(sid, params.get("matrix", [[1]]), ox, oy))
        elif kind == "vertical_arithmetic":
            slots.extend(_vertical_arithmetic_slots(sid, params))
        elif kind in {
            "dialogue", "illustration", "fraction", "mixed_fraction", "choice_card", "pattern_block",
            "number_line", "dimension_arc", "arrow", "right_angle", "math_expr",
            "tape_diagram", "math_flow",
        }:
            slots.append({"id": sid, "kind": kind, **params})
        elif kind == "blank":
            slots.append({
                "id": sid, "kind": "blank",
                "x": float(params.get("x", 200)), "y": float(params.get("y", 200)),
                "width": 34.0, "height": 34.0,
                "decorative": False,
                "interaction": {"type": "input", "role": "answer", "include_in_submission": True},
            })

    if not has_question:
        slots.insert(0, {
            "id": "slot.question", "kind": "text_box", "text": doc.prompt,
            "semantic_role": "question", "x": 40.0, "y": 20.0, "width": 820.0, "height": 64.0, "font_size": 22,
        })

    if answer_mode in {"multi_select", "multiple_choice", "ox_choice"}:
        choices = []
        correct_ids = []
        answer_key = []
        for row in doc.responses:
            cid = _strip_code(row["보기 ID"])
            label = _strip_code(row["표시 라벨"])
            choices.append({"id": cid, "label": label, "text": label})
            if "정답" in row.get("정답 여부", ""):
                correct_ids.append(cid)
                answer_key.append({"id": cid, "value": label})
        problem_type = "ox_choice" if answer_mode == "ox_choice" else "multiple_choice"
        answer = {
            "value": ", ".join(item["value"] for item in answer_key),
            "choices": choices,
            "correct_ids": correct_ids,
            "answer_key": answer_key,
        }
        canvas = {"width": 900, "height": 540}
    elif answer_mode == "canvas_blank":
        blanks = []
        for row in doc.responses:
            blanks.append({"slot_id": _strip_code(row["슬롯 ID"]), "value": _strip_code(row["정답"])})
        problem_type = "short_answer"
        answer = {
            "value": ", ".join(b["value"] for b in blanks),
            "blanks": blanks,
            "answer_key": [{"slot_id": b["slot_id"], "value": b["value"]} for b in blanks],
        }
        has_wide = any(
            s.get("id") != "slot.question"
            and (s.get("kind") == "dialogue" or float(s.get("x", 0)) + float(s.get("width", 0)) > 620)
            for s in slots
        )
        canvas = {"width": 860, "height": 420} if has_wide else {"width": 640, "height": 360}
    else:  # short_answer
        val = _strip_code(doc.responses[0]["정답"])
        unit = "%" if "%" in doc.responses[0].get("앞/뒤 고정 텍스트", "") else ""
        max_bottom = 0.0
        for s in slots:
            if s.get("kind") == "dialogue":
                sp_count = len(s.get("speakers") or [])
                max_bottom = max(max_bottom, 455.0 if sp_count > 1 else 366.0)
            elif "y" in s and "height" in s:
                max_bottom = max(max_bottom, float(s["y"]) + float(s["height"]))
        answer_y = 395.0 if max_bottom <= 375.0 else round(max_bottom + 28.0, 1)
        slots.append({
            "id": "slot.answer_prompt", "kind": "text_box",
            "text": f"(          ) {unit}".strip(),
            "x": 540.0, "y": answer_y, "width": 170.0, "height": 38.0,
            "font_size": 22, "align": "right", "valign": "middle",
        })
        problem_type = "short_answer"
        answer = {"value": val, "unit": unit}
        canvas = {"width": 860, "height": max(460, int(answer_y + 65))}

    return {
        "title": doc.meta["id"],
        "prompt": doc.prompt,
        "problem_type": problem_type,
        "canvas": canvas,
        "slots": slots,
        "answer": answer,
    }


def compile_mathmd_v02_to_artifacts(md_path: Path) -> dict[str, Any]:
    """Compile any MathMD v0.2 file (author or patch mode) via Editor API to SVG + artifacts."""
    text = md_path.read_text(encoding="utf-8")
    doc = parse_and_validate_mathmd_v02(text)

    if doc.meta["mode"] == "patch":
        # Load real approved baseline from review.md next to examples/mathmd-example/
        review_path = md_path.parent.parent / "review.md"
        review_text = review_path.read_text(encoding="utf-8")
        comp_match = re.search(r"```math-component\r?\n(.*?)\r?\n```", review_text, flags=re.S)
        ans_match = re.search(r"```math-answer\r?\n(.*?)\r?\n```", review_text, flags=re.S)
        if not comp_match or not ans_match:
            raise ValueError("review.md baseline missing math-component or math-answer")
        layout = json.loads(comp_match.group(1))
        ans = json.loads(ans_match.group(1))
        renderer = compile_renderer_json(layout)
        semantic = {
            "schema": "modu.semantic.v1",
            "problem_id": doc.meta["id"],
            "problem_type": "multiple_choice",
            "answer": ans,
        }
        baseline = {
            "layout": layout,
            "renderer": renderer,
            "semantic": semantic,
            "solvable": {
                "schema": "modu.solvable.v1.2",
                "problem_id": doc.meta["id"],
                "answer": ans,
            },
            "svg": render_svg(renderer),
        }
        patches = []
        for cmd in doc.commands:
            op = _strip_code(cmd["명령 (`op`)"])
            if op in {"group", "update", "layer", "delete", "add", "ungroup"}:
                target = _strip_code(cmd["대상 (`target`)"])
                val = _parse_kv_params(cmd.get("변경 내용 (`value`)", ""))
                if op == "layer" and "direction" in val and "slot_ids" not in val:
                    # Translate human-readable direction into compile_layout_patches {region_id, slot_ids}.
                    for region in layout.get("regions", []):
                        sids = list(region.get("slot_ids", []))
                        if target in sids:
                            sids.remove(target)
                            direction = str(val["direction"])
                            if direction == "front":
                                sids.append(target)
                            elif direction == "back":
                                sids.insert(0, target)
                            val = {"region_id": region["id"], "slot_ids": sids}
                            break
                patches.append({"op": op, "target": target, "value": val})
        patched, applied = compile_layout_patches(baseline, patches)
        patched["applied"] = applied
        patched["svg"] = render_svg(patched["renderer"])
        return patched

    spec = build_author_spec_from_v02(doc)
    return compile_author_spec(doc.meta["id"], spec)
