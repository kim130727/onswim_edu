"""Input formats and equivalent notation for authored math answers."""

import re
import unicodedata


_SYMBOLS = str.maketrans({"−": "-", "×": "*", "÷": "/", "⁄": "/"})
_FRACTION = re.compile(r"(-?(?:[0-9]+ )?[0-9]+)\s*/\s*([0-9]+)")
_COMPARISONS = {">", "=", "<", "≤", "≥", "≠", ">=", "<=", "!="}
_LATEX_REPLACEMENTS = (
    (re.compile(r"(\d+)?\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}"), lambda m: f"{m.group(1) + ' ' if m.group(1) else ''}{m.group(2).strip()}/{m.group(3).strip()}"),
    (re.compile(r"\\sqrt\s*\{([^{}]+)\}"), lambda m: f"√{m.group(1).strip()}" if re.fullmatch(r"[0-9A-Za-zπ]+", m.group(1).strip()) else f"√({m.group(1).strip()})"),
    (re.compile(r"\\pi\b"), "π"),
    (re.compile(r"\\alpha\b"), "α"),
    (re.compile(r"\\beta\b"), "β"),
    (re.compile(r"\\gamma\b"), "γ"),
    (re.compile(r"\\theta\b"), "θ"),
    (re.compile(r"\\sigma\b"), "σ"),
    (re.compile(r"\\sum\b"), "∑"),
    (re.compile(r"\\pm\b"), "±"),
    (re.compile(r"\\leq?\b"), "≤"),
    (re.compile(r"\\geq?\b"), "≥"),
    (re.compile(r"\\neq?\b"), "≠"),
    (re.compile(r"\\times\b"), "*"),
    (re.compile(r"\\div\b"), "/"),
    (re.compile(r"\\infty\b"), "∞"),
    (re.compile(r"\\circ\b"), "°"),
)


def _normalize_latex_symbols(value: str) -> str:
    out = unicodedata.normalize("NFKC", value)
    for pattern, repl in _LATEX_REPLACEMENTS:
        out = pattern.sub(repl, out)
    out = out.translate(_SYMBOLS)
    return " ".join(out.split())


def math_input_type(value):
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return "number"
    if not isinstance(value, str):
        return "text"
    value = _normalize_latex_symbols(value)
    if value in _COMPARISONS:
        return "comparison_operator"
    if value in {"+", "-", "*", "/"}:
        return "operator"
    if _FRACTION.fullmatch(value):
        return "fraction"
    if re.fullmatch(r"-?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)", value):
        return "number"
    if re.fullmatch(r"[0-9A-Za-z.+*/<>=≤≥≠!%()^_√παβγθσ∑±∞° -]+", value) and re.search(r"[0-9√παβγθσ∑^]", value):
        return "expression"
    return "text"


def same_math_notation(expected, submitted):
    if isinstance(expected, (int, float)) and not isinstance(expected, bool):
        expected = str(expected)
    if not isinstance(expected, str) or not isinstance(submitted, str):
        return False
    kind = math_input_type(expected)
    if kind == "text":
        return False

    def normalize(value):
        value = _normalize_latex_symbols(value)
        if kind == "fraction":
            match = _FRACTION.fullmatch(value)
            return "/".join(match.groups()) if match else None
        if kind == "expression":
            return re.sub(r"\s*([+*/<>=≤≥≠!%()^_±-])\s*", r"\1", value)
        if kind == "comparison_operator":
            return {">=": "≥", "<=": "≤", "!=": "≠"}.get(value, value)
        return value

    return normalize(expected) == normalize(submitted)


def is_multi_choice_set(answer):
    """Return True when a flat choice list represents a single multi-select set."""
    if not isinstance(answer, dict):
        return False
    review = (answer.get("presentation") or {}).get("review") or {}
    if review.get("mode") == "grouped_choice":
        return False
    keys = answer.get("answer_key") or []
    keys = keys if isinstance(keys, list) else []
    if review.get("mode") in {"canvas_select", "choice"}:
        return len(keys) > 1
    if answer.get("type") in {"multi_choice", "multiple_choice_set", "multi_select"}:
        return True
    target = answer.get("target")
    if isinstance(target, dict) and target.get("type") in {
        "multiple_choice_set",
        "multiple_choice_values",
        "multi_choice",
    }:
        return True
    choices = answer.get("choices") or []
    if isinstance(choices, list) and len(choices) > len(keys) > 1:
        choice_ids = {
            ref
            for choice in choices
            if isinstance(choice, dict)
            for ref in (choice.get("id"), choice.get("slot_id"))
            if isinstance(ref, str) and ref
        }
        key_refs = [
            key.get("slot_id") or key.get("id")
            for key in keys
            if isinstance(key, dict)
        ]
        if (
            len(key_refs) == len(keys)
            and len(set(key_refs)) == len(keys)
            and all(
                isinstance(ref, str)
                and ref in choice_ids
                and not re.search(r"[._]g\d+_", ref)
                for ref in key_refs
            )
        ):
            return True
    return False
