"""Deterministic automatic scoring and rubric helpers for Studio revisions."""

from __future__ import annotations

from math import isfinite

from .editor_core import validate

VALID_ISSUE_TAGS = (
    "overlap",
    "mobile_clip",
    "text_math",
    "answer_grading",
    "input_ux",
    "visual_mismatch",
)

RUBRIC_KEYS = (
    "content_accuracy",
    "visual_layout",
    "mobile_ux",
    "answer_grading",
)

VALID_ACTOR_TYPES = ("human", "mcp")

_BOUNDED_KINDS = {
    "text",
    "text_box",
    "label",
    "rect",
    "image",
    "table",
    "interactive_widget",
    "math",
    "blank",
}
_OVERLAP_KINDS = {"text", "text_box", "label", "math", "blank"}


def normalize_issue_tags(tags) -> list[str]:
    if not tags:
        return []
    if not isinstance(tags, (list, tuple, set)):
        raise ValueError("issue_tags must be a list of tag names.")
    seen: list[str] = []
    for raw in tags:
        if not isinstance(raw, str):
            raise ValueError("Each issue tag must be a string.")
        tag = raw.strip().lower()
        if not tag:
            continue
        if tag not in VALID_ISSUE_TAGS:
            raise ValueError(f"Unsupported issue tag: {tag}")
        if tag not in seen:
            seen.append(tag)
    return seen


def normalize_rubric(rubric) -> dict[str, int] | None:
    if rubric is None:
        return None
    if not isinstance(rubric, dict):
        raise ValueError("human_rubric must be an object.")
    cleaned: dict[str, int] = {}
    for key in RUBRIC_KEYS:
        if key not in rubric or rubric[key] is None:
            continue
        val = rubric[key]
        if type(val) is not int or not 1 <= val <= 5:
            raise ValueError(f"Rubric score '{key}' must be an integer between 1 and 5.")
        cleaned[key] = val
    unknown = set(rubric) - set(RUBRIC_KEYS)
    if unknown:
        raise ValueError(f"Unsupported rubric keys: {sorted(unknown)}")
    return cleaned or None


def compute_human_score(rubric: dict[str, int] | None) -> int | None:
    if not rubric:
        return None
    values = [rubric[k] for k in RUBRIC_KEYS if k in rubric]
    if not values:
        return None
    # Map 1..5 average to 0..100 (1 -> 20, 5 -> 100)
    return int(round((sum(values) / (len(values) * 5.0)) * 100))


def _slot_box(slot: dict) -> tuple[float, float, float, float] | None:
    kind = slot.get("kind")
    if kind not in _BOUNDED_KINDS:
        return None
    content = slot.get("content")
    if not isinstance(content, dict):
        return None
    if content.get("visible") is False:
        return None
    x = content.get("x")
    y = content.get("y")
    if type(x) not in (int, float) or type(y) not in (int, float):
        return None
    if not (isfinite(x) and isfinite(y)):
        return None
    w = content.get("width")
    h = content.get("height")
    if type(w) not in (int, float) or not isfinite(w) or w <= 0:
        if kind in {"text", "label"}:
            text = str(content.get("text") or "")
            font_size = content.get("font_size")
            fs = float(font_size) if type(font_size) in (int, float) and font_size > 0 else 16.0
            w = max(fs, len(text) * fs * 0.55)
        else:
            return None
    if type(h) not in (int, float) or not isfinite(h) or h <= 0:
        if kind in {"text", "label"}:
            font_size = content.get("font_size")
            h = float(font_size) * 1.2 if type(font_size) in (int, float) and font_size > 0 else 20.0
        else:
            return None
    return float(x), float(y), float(x) + float(w), float(y) + float(h)


def _intersection_area(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ix = min(a[2], b[2]) - max(a[0], b[0])
    iy = min(a[3], b[3]) - max(a[1], b[1])
    if ix <= 0 or iy <= 0:
        return 0.0
    return ix * iy


def score_artifacts(artifacts: dict) -> dict:
    """Deterministically score problem artifacts on a 0..100 scale.

    Returns a JSON-serializable summary with `auto_score`, `passed`, `deductions`, and `metrics`.
    """
    score = 100
    deductions: list[dict] = []

    def deduct(code: str, points: int, message: str, slot_id: str | None = None):
        nonlocal score
        score = max(0, score - points)
        entry = {"code": code, "points": -points, "message": message}
        if slot_id:
            entry["slot_id"] = slot_id
        deductions.append(entry)

    # 1. Contract & schema validation (answer, semantic/solvable, layout)
    contract_ok = True
    try:
        validate(artifacts)
    except Exception as exc:
        contract_ok = False
        deduct("contract_invalid", 40, f"계약/스키마 검증 실패: {str(exc)[:180]}")

    layout = artifacts.get("layout") if isinstance(artifacts, dict) else None
    slots = layout.get("slots", []) if isinstance(layout, dict) else []
    canvas = layout.get("canvas", {}) if isinstance(layout, dict) else {}
    canvas_w = float(canvas.get("width") or 640)
    canvas_h = float(canvas.get("height") or 640)

    if not slots:
        deduct("empty_layout", 25, "레이아웃 슬롯이 비어 있습니다.")

    # 2. Canvas bounds & readability checks
    out_of_bounds_count = 0
    small_font_count = 0
    empty_text_count = 0
    has_prompt_slot = False
    overlap_boxes: list[tuple[str, str, tuple[float, float, float, float]]] = []

    for slot in slots:
        if not isinstance(slot, dict):
            continue
        slot_id = str(slot.get("id") or "")
        kind = str(slot.get("kind") or "")
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        if content.get("visible") is False:
            continue

        if kind in {"text", "text_box", "label"}:
            text_val = content.get("text")
            if (kind in {"text", "text_box"} and content.get("semantic_role") in {"question", "instruction"}
                    and isinstance(text_val, str) and text_val.strip()):
                has_prompt_slot = True
            if isinstance(text_val, str) and not text_val.strip():
                empty_text_count += 1
                if empty_text_count <= 3:
                    deduct("empty_text", 4, f"빈 텍스트 슬롯: {slot_id}", slot_id)
            fs = content.get("font_size")
            if type(fs) in (int, float) and isfinite(fs) and fs < 10:
                small_font_count += 1
                if small_font_count <= 3:
                    deduct("small_font", 6, f"가독성 저하(폰트 {fs}px < 10px): {slot_id}", slot_id)

        box = _slot_box(slot)
        if box is not None:
            x1, y1, x2, y2 = box
            margin = 8.0
            if x1 < -margin or y1 < -margin or x2 > canvas_w + margin or y2 > canvas_h + margin:
                out_of_bounds_count += 1
                if out_of_bounds_count <= 4:
                    deduct(
                        "out_of_bounds",
                        10,
                        f"캔버스 영역({int(canvas_w)}x{int(canvas_h)}) 이탈: {slot_id}",
                        slot_id,
                    )
            if kind in _OVERLAP_KINDS:
                overlap_boxes.append((slot_id, kind, box))

    semantic = artifacts.get("semantic") or {}
    solvable = artifacts.get("solvable") or {}
    if (isinstance(solvable, dict) and solvable.get("method") == "authored"
            and isinstance(semantic, dict) and semantic.get("prompt") and not has_prompt_slot):
        deduct("missing_prompt_slot", 35, "편집 가능한 문제 지문이 없습니다.")

    # 3. Pairwise overlap check among text/math/blank slots
    overlap_count = 0
    for i in range(len(overlap_boxes)):
        id_a, _, box_a = overlap_boxes[i]
        area_a = max(1.0, (box_a[2] - box_a[0]) * (box_a[3] - box_a[1]))
        for j in range(i + 1, len(overlap_boxes)):
            id_b, _, box_b = overlap_boxes[j]
            inter = _intersection_area(box_a, box_b)
            if inter <= 0:
                continue
            area_b = max(1.0, (box_b[2] - box_b[0]) * (box_b[3] - box_b[1]))
            ratio = inter / min(area_a, area_b)
            if ratio >= 0.25:
                overlap_count += 1
                if overlap_count <= 4:
                    deduct(
                        "slot_overlap",
                        12,
                        f"요소 겹침({int(ratio * 100)}%): {id_a} ↔ {id_b}",
                        id_a,
                    )

    return {
        "auto_score": score,
        "passed": contract_ok and score >= 70,
        "deductions": deductions,
        "metrics": {
            "contract_ok": contract_ok,
            "slot_count": len(slots),
            "canvas_width": int(canvas_w),
            "canvas_height": int(canvas_h),
            "out_of_bounds_count": out_of_bounds_count,
            "overlap_count": overlap_count,
            "small_font_count": small_font_count,
            "empty_text_count": empty_text_count,
        },
    }
