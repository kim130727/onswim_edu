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
_INLINE_MATH_BOX_RE = re.compile(r"(?:□\s*[+\-−×÷*/=<>≤≥]|[+\-−×÷*/=<>≤≥]\s*□)")
_NON_CANVAS_MODES = frozenset({"panel_input", "choice", "ox", "canvas_select"})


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


def stem_canvas_split(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.stem_canvas_split.v1"):
        return
    norm_prompt = re.sub(r"\s+", " ", _prompt(semantic)).strip()
    if len(norm_prompt) < 10:
        return
    slots = _slots(layout)
    if not any(_is_question_slot(s) for s in slots):
        return
    for slot in slots:
        if _is_question_slot(slot) or _kind(slot) not in ("text", "text_box"):
            continue
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        norm_text = re.sub(r"\s+", " ", str(content.get("text") or "")).strip()
        if norm_text == norm_prompt:
            raise Violation(
                f"DUPLICATE_PROMPT_IN_CANVAS: diagram slot {slot.get('id')!r} duplicates prompt text"
            )


def math_diagram_required(semantic: dict, layout: dict) -> None:
    if _exemption(semantic, "prompt.math_diagram.v1"):
        return
    prompt = _prompt(semantic)
    if "□" not in prompt:
        return
    stripped = _INSTRUCTION_BOX_RE.sub("", prompt)
    if not _INLINE_MATH_BOX_RE.search(stripped):
        return
    diagram_slots = [s for s in _slots(layout) if not _is_question_slot(s)]
    if not diagram_slots:
        raise Violation(
            "MISSING_MATH_DIAGRAM: prompt embeds a math expression with □ without any diagram slot"
        )


def canvas_blank_binding(semantic: dict, layout: dict, renderer: dict) -> None:
    if _exemption(semantic, "answer.canvas_blank_binding.v1"):
        return
    answer = semantic.get("answer") if isinstance(semantic.get("answer"), dict) else {}
    presentation = answer.get("presentation") if isinstance(answer.get("presentation"), dict) else {}
    mode = str(presentation.get("mode") or "").strip().lower()
    if mode in _NON_CANVAS_MODES:
        return

    positioned_blanks: list[dict] = []
    for slot in _slots(layout):
        if _kind(slot) != "blank":
            continue
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        if content.get("decorative") is True:
            continue
        x, y = content.get("x"), content.get("y")
        if not (isinstance(x, (int, float)) and not isinstance(x, bool)
                and isinstance(y, (int, float)) and not isinstance(y, bool)):
            continue
        inter = content.get("interaction")
        if isinstance(inter, dict) and inter.get("include_in_submission") is False:
            continue
        positioned_blanks.append(slot)

    if not positioned_blanks:
        return

    answer_ids: set[str] = set()
    for key in ("blanks", "answer_key"):
        items = answer.get(key)
        if not isinstance(items, list):
            continue
        for item in items:
            if not isinstance(item, dict):
                continue
            sid = item.get("slot_id") or item.get("blank_id") or item.get("id")
            if isinstance(sid, str) and sid.strip():
                answer_ids.add(sid.strip())

    elements = renderer.get("elements") if isinstance(renderer.get("elements"), list) else []
    el_by_slot: dict[str, dict] = {}
    for el in elements:
        if not isinstance(el, dict):
            continue
        ref = el.get("source_ref")
        if not isinstance(ref, str) or not ref:
            refs = el.get("refs") if isinstance(el.get("refs"), dict) else {}
            ref = refs.get("layout_slot_id")
        if isinstance(ref, str) and ref:
            el_by_slot[ref] = el

    for slot in positioned_blanks:
        sid = str(slot.get("id") or "")
        content = slot.get("content") if isinstance(slot.get("content"), dict) else {}
        inter = content.get("interaction")
        if not (isinstance(inter, dict) and inter.get("role") == "answer" and inter.get("type") == "input"):
            raise Violation(
                f"UNBOUND_CANVAS_BLANK {sid}: positioned blank slot missing answer input interaction in layout"
            )
        el = el_by_slot.get(sid)
        el_inter = el.get("interaction") if isinstance(el, dict) else None
        if not (isinstance(el_inter, dict) and el_inter.get("role") == "answer" and el_inter.get("type") == "input"):
            raise Violation(
                f"UNBOUND_CANVAS_BLANK {sid}: positioned blank missing answer input interaction in renderer"
            )
        if sid not in answer_ids:
            raise Violation(
                f"UNBOUND_CANVAS_BLANK {sid}: positioned blank not bound in semantic.answer.blanks/answer_key"
            )
