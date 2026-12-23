"""Prompt-structure and component-usage contract checks for authored problems."""
from __future__ import annotations

import re

from .math_contracts import Violation

_INSTRUCTION_BOX_RE = re.compile(r"□\s*(?:안에|안의|에|를|는|가|의|와|과|로|으로|에서)")
_SLASH_FRACTION_RE = re.compile(r"(?:\d+|□|\))\s*/\s*(?:\d+|□)")
_CHOICE_PROMPT_RE = re.compile(
    r"(어느\s*것인가요|어느\s*것입니까|○\s*표|알맞은\s*것을\s*고르|알맞은\s*것에|기호를\s*(?:모두\s*)?(?:써|쓰세요|고르))"
)
_SOLID_PROMPT_RE = re.compile(r"(각기둥|각뿔|직육면체|정육면체|원기둥|원뿔|입체도형|전개도)")
_VISUAL_REF_RE = re.compile(
    r"(수\s*카드|그림을\s*보고|그림과\s*같이|다음\s*그림|오른쪽\s*그림|왼쪽\s*그림|"
    r"표를\s*보고|대화를\s*읽고|각기둥을\s*보고|각뿔을\s*보고|전개도를\s*(?:보고|접)|"
    r"그래프를\s*보고|수직선|다음\s*식과)"
)


def _prompt(semantic: dict) -> str:
    meta = semantic.get("metadata") if isinstance(semantic.get("metadata"), dict) else {}
    return str(semantic.get("prompt") or meta.get("question") or "")


def _exemption(semantic: dict, rule_id: str) -> str:
    meta = semantic.get("metadata") if isinstance(semantic.get("metadata"), dict) else {}
    exemptions = meta.get("contract_exemptions")
    if isinstance(exemptions, dict) and str(exemptions.get(rule_id) or "").strip():
        return str(exemptions[rule_id]).strip()
    math = meta.get("author_math")
    if isinstance(math, dict) and str(math.get("reason") or "").strip():
        return str(math["reason"]).strip()
    return ""


def _slots(layout: dict) -> list[dict]:
    slots = layout.get("slots")
    return [s for s in slots if isinstance(s, dict)] if isinstance(slots, list) else []


def _kind(slot: dict) -> str:
    return str(slot.get("kind") or "").strip().lower()


def _is_question_slot(slot: dict) -> bool:
    if slot.get("id") == "slot.question":
        return True
    content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
    return content.get("semantic_role") == "question"


def multi_blank_prompt(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.multi_blank.v1"):
        return
    prompt = _prompt(semantic)
    if "□" not in prompt:
        return
    stripped = _INSTRUCTION_BOX_RE.sub("", prompt)
    count = stripped.count("□")
    if count < 2:
        return
    blank_slots = sum(1 for s in _slots(layout) if _kind(s) in ("blank", "input", "input_box"))
    answer = semantic.get("answer") if isinstance(semantic.get("answer"), dict) else {}
    answer_blanks = len(answer.get("blanks") or []) if isinstance(answer.get("blanks"), list) else 0
    if max(blank_slots, answer_blanks) < 2:
        raise Violation(
            f"MULTI_BLANK_FLATTENED: prompt has {count} □ blanks without separate blank slots"
        )


def fraction_notation_prompt(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.fraction_notation.v1"):
        return
    prompt = _prompt(semantic)
    if not _SLASH_FRACTION_RE.search(prompt):
        return
    for slot in _slots(layout):
        kind = _kind(slot)
        slot_id = str(slot.get("id") or "")
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        if kind in ("fraction", "mixed_fraction", "fraction_bar", "fraction_circle", "fraction_card"):
            return
        if slot_id.endswith((".bar", ".num", ".den")):
            return
        if isinstance(content.get("fraction"), dict) or isinstance(content.get("mixed_fraction"), dict):
            return
    raise Violation("PLAIN_TEXT_FRACTION: prompt contains slash fraction without fraction slot")


def choice_format_prompt(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.choice_format.v1"):
        return
    prompt = _prompt(semantic)
    if not _CHOICE_PROMPT_RE.search(prompt):
        return
    problem_type = str(semantic.get("problem_type") or "").strip().lower()
    answer = semantic.get("answer") if isinstance(semantic.get("answer"), dict) else {}
    choices = answer.get("choices") if isinstance(answer.get("choices"), list) else []
    has_choice_slot = any(
        _kind(s) in ("choice", "choice_card", "choice_option", "radio", "multiple_choice")
        for s in _slots(layout)
    )
    if problem_type in ("", "short_answer") and not choices and not has_choice_slot:
        raise Violation(
            "CHOICE_FLATTENED: choice prompt authored as short_answer without choices or choice slots"
        )


def solid_component_usage(semantic: dict, layout: dict) -> None:
    prompt = _prompt(semantic)
    if not _SOLID_PROMPT_RE.search(prompt):
        return
    if _exemption(semantic, "solid.component.v1"):
        return
    slots = _slots(layout)
    has_solid = any(
        _kind(s) in ("interactive_widget", "solid", "solid_3d", "prism", "pyramid", "net")
        or (isinstance(s.get("content"), dict) and s["content"].get("widget_kind") == "solid_3d")
        for s in slots
    )
    if has_solid:
        return
    raw_count = sum(1 for s in slots if _kind(s) in ("line", "line_slot", "polygon", "polygon_slot"))
    if raw_count >= 6:
        raise Violation(
            f"RAW_SOLID_PRIMITIVES: 3D solid prompt uses {raw_count} raw line/polygon slots without solid widget or exemption reason"
        )


def visual_slot_required(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.visual_slot.v1"):
        return
    prompt = _prompt(semantic)
    if not _VISUAL_REF_RE.search(prompt):
        return
    visual_slots = [s for s in _slots(layout) if not _is_question_slot(s)]
    if not visual_slots:
        raise Violation(
            "MISSING_VISUAL_SLOT: prompt references visual material but layout has no visual slots"
        )
