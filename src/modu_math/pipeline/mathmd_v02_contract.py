"""Editor Contract First MathMD v0.2 parser and contract validator."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

import yaml

VALID_MODES = frozenset({"author", "patch", "review"})
VALID_TARGET_APIS = frozenset({"offline", "studio_draft", "problem_bank"})
VALID_ANSWER_MODES = frozenset({
    "short_answer",
    "multiple_choice",
    "multi_select",
    "ox_choice",
    "canvas_blank",
    "interactive_widget",
})
VALID_CANVAS_MODES = frozenset({"document_only", "hybrid"})
VALID_EDITOR_OPS = frozenset({"add", "update", "delete", "group", "ungroup", "layer", "lock", "verify"})


@dataclass(frozen=True)
class ParsedMathMDv02:
    meta: dict[str, Any]
    prompt: str
    elements: list[dict[str, str]]
    responses: list[dict[str, str]]
    commands: list[dict[str, str]]
    verifications: list[dict[str, str]]


def _strip_code(cell: str) -> str:
    text = cell.strip()
    if text.startswith("`") and text.endswith("`") and len(text) >= 2:
        return text[1:-1].strip()
    return text


def _parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    match = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n(.*)$", text, flags=re.S)
    if not match:
        raise ValueError("missing YAML frontmatter")
    meta = yaml.safe_load(match.group(1))
    if not isinstance(meta, dict):
        raise ValueError("frontmatter must be a mapping")
    return meta, match.group(2)


def _extract_section(body: str, heading_prefix: str) -> str:
    pattern = rf"^##\s+{re.escape(heading_prefix)}.*?$(.*?)(?=^##\s+|\Z)"
    match = re.search(pattern, body, flags=re.M | re.S)
    if not match:
        raise ValueError(f"missing required section: ## {heading_prefix}")
    return match.group(1).strip()


def _parse_table(section_text: str) -> list[dict[str, str]]:
    lines = [ln.strip() for ln in section_text.splitlines() if ln.strip().startswith("|")]
    if len(lines) < 3:
        raise ValueError("expected a Markdown table with header, separator, and at least one row")
    headers = [c.strip() for c in lines[0].strip("|").split("|")]
    rows: list[dict[str, str]] = []
    for line in lines[2:]:
        cells = [c.strip() for c in line.strip("|").split("|")]
        if len(cells) != len(headers):
            raise ValueError(f"table row column count mismatch: {line}")
        rows.append(dict(zip(headers, cells)))
    return rows


def parse_and_validate_mathmd_v02(text: str) -> ParsedMathMDv02:
    """Parse and validate an Editor Contract First MathMD v0.2 document."""
    meta, body = _parse_frontmatter(text)

    if str(meta.get("mathmd_version")) != "0.2":
        raise ValueError("mathmd_version must be '0.2'")
    if not isinstance(meta.get("id"), str) or not meta["id"].strip():
        raise ValueError("id must be a non-empty string")
    if meta.get("mode") not in VALID_MODES:
        raise ValueError(f"unsupported mode: {meta.get('mode')!r}")
    if meta.get("target_api") not in VALID_TARGET_APIS:
        raise ValueError(f"unsupported target_api: {meta.get('target_api')!r}")
    if meta.get("answer_mode") not in VALID_ANSWER_MODES:
        raise ValueError(f"unsupported answer_mode: {meta.get('answer_mode')!r}")
    if meta.get("canvas_mode") not in VALID_CANVAS_MODES:
        raise ValueError(f"unsupported canvas_mode: {meta.get('canvas_mode')!r}")
    if meta["mode"] == "patch" and meta["target_api"] == "studio_draft" and not meta.get("expected_version"):
        raise ValueError("studio_draft patch mode requires expected_version (ED-10)")

    sec_class = _extract_section(body, "1.")
    _parse_table(sec_class)

    sec_problem = _extract_section(body, "2.")
    quote_lines = [ln.lstrip(">").strip() for ln in sec_problem.splitlines() if ln.strip().startswith(">")]
    prompt = " ".join(quote_lines).strip()
    if not prompt:
        raise ValueError("section 2 must contain a blockquote prompt (> ...)")
    if "| --- |" in prompt or "|---|" in prompt:
        raise ValueError("do not put Markdown tables inside prompt; declare a `table` element in section 2")
    elements = _parse_table(sec_problem)
    element_ids = {_strip_code(row["요소 ID"]) for row in elements if "요소 ID" in row}
    if len(element_ids) != len(elements) or not element_ids:
        raise ValueError("elements table must have unique non-empty '요소 ID'")

    sec_resp = _extract_section(body, "3.")
    responses = _parse_table(sec_resp)
    answer_mode = meta["answer_mode"]

    if answer_mode in {"multiple_choice", "multi_select", "ox_choice"}:
        if len(responses) < 2:
            raise ValueError(f"{answer_mode} requires at least 2 choices")
        correct_count = 0
        for row in responses:
            target = _strip_code(row.get("연결 캔버스 대상", ""))
            if target and target not in element_ids:
                raise ValueError(f"choice references unknown canvas element: {target}")
            if "정답" in row.get("정답 여부", ""):
                correct_count += 1
        if correct_count < 1:
            raise ValueError(f"{answer_mode} requires at least 1 correct choice")
    elif answer_mode == "canvas_blank":
        tab_orders: list[int] = []
        for row in responses:
            slot_id = _strip_code(row.get("슬롯 ID", ""))
            if slot_id not in element_ids:
                raise ValueError(f"canvas_blank references unknown slot: {slot_id}")
            try:
                order = int(row.get("Tab 순서", "").strip())
            except ValueError as exc:
                raise ValueError("canvas_blank requires integer Tab 순서") from exc
            if order < 1:
                raise ValueError("Tab 순서 must be >= 1")
            tab_orders.append(order)
        if len(set(tab_orders)) != len(tab_orders):
            raise ValueError("canvas_blank Tab 순서 values must be unique")
    elif answer_mode == "short_answer":
        if not any(row.get("정답", "").strip() for row in responses):
            raise ValueError("short_answer requires a non-empty 정답")

    sec_cmd = _extract_section(body, "4.")
    commands = _parse_table(sec_cmd)
    for row in commands:
        op_key = next((k for k in row if "명령" in k), "")
        op = _strip_code(row.get(op_key, ""))
        if op not in VALID_EDITOR_OPS:
            raise ValueError(f"unsupported editor command op: {op!r}")

    sec_verif = _extract_section(body, "5.")
    verifications = _parse_table(sec_verif)
    outcomes = {_strip_code(row.get("기대 판정", "")) for row in verifications}
    if "PASS" not in outcomes or "FAIL" not in outcomes:
        raise ValueError("section 5 must include at least one PASS case and one FAIL counterexample")

    return ParsedMathMDv02(
        meta=meta,
        prompt=prompt,
        elements=elements,
        responses=responses,
        commands=commands,
        verifications=verifications,
    )
