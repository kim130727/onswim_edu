"""MathMD response forms built from the existing math_expr, choice grid and blank presets."""

from fractions import Fraction
import re

import yaml


FRACTIONS = ("fraction", "mixed_fraction")
CHOICES = ("single_choice", "multiple_choice")
TYPES = (*FRACTIONS, *CHOICES, "multiple_inputs")


def _keys(value, keys):
    if not isinstance(value, dict) or set(value) != set(keys.split()):
        raise ValueError(f"expected fields {keys}, got {value!r}")


def _id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]{0,39}", value):
        raise ValueError(f"invalid identifier {value!r}")
    return value


def _text(value, limit):
    if (not isinstance(value, str) or not 1 <= len(value) <= limit or value.strip() != value
            or not value.isprintable() or any(c in value for c in "{}$`")):
        raise ValueError(f"expected plain text of 1..{limit} characters")
    return value


def _parts(kind):
    return ("whole", "num", "den") if kind == "mixed_fraction" else ("num", "den")


def _fraction(kind, values):
    _keys(values, " ".join(_parts(kind)))
    if any(type(n) is not int or not 0 <= n <= 999 for n in values.values()) or not values["den"]:
        raise ValueError("fraction: expected integers 0..999 and positive denominator")
    if kind == "mixed_fraction" and not (values["whole"] > 0 and 0 < values["num"] < values["den"]):
        raise ValueError("mixed_fraction: expected positive whole and proper fractional part")
    return values.get("whole", 0) + Fraction(values["num"], values["den"])


def _fraction_spec(component, answer):
    _keys(answer, "id type correct")
    aid, kind = _id(answer["id"]), answer["type"]
    if not isinstance(component, dict) or component.get("type") not in FRACTIONS:
        raise ValueError("fraction conversion requires a fraction or mixed_fraction component")
    source_kind = component["type"]
    _keys(component, "id type " + " ".join(_parts(source_kind)))
    sid = _id(component["id"])
    if sid == aid:
        raise ValueError("duplicate component and answer ID")
    given = {part: component[part] for part in _parts(source_kind)}
    correct = answer["correct"]
    if _fraction(source_kind, given) != _fraction(kind, correct):
        raise ValueError("fraction conversion changes the value")
    ids = {part: f"{aid}_{part}" for part in _parts(kind)}
    if sid in ids.values():
        raise ValueError("duplicate component and field ID")
    items = [dict(kind="op", id="mm.equals", text="=")]
    if kind == "mixed_fraction":
        items.append(dict(kind="blank", id=ids["whole"], width=78, height=52))
    items.append(dict(kind="fraction", id=f"mm.result.{aid}",
                      num_blank=dict(id=ids["num"], width=78, height=48),
                      den_blank=dict(id=ids["den"], width=78, height=48)))
    return dict(slots=[
        dict(kind=source_kind, id=f"mm.given.{sid}", x=320, y=210, font_size=38, **given),
        dict(kind="math_expr", id="mm.response", x=435, y=210, font_size=36, items=items),
    ], answer=dict(value={identifier: str(correct[part]) for part, identifier in ids.items()}))


def _choice_spec(answer):
    _keys(answer, "id type choices correct")
    aid = _id(answer["id"])
    options, correct = answer["choices"], answer["correct"]
    if not isinstance(options, list) or not 2 <= len(options) <= 6:
        raise ValueError("expected 2..6 choices")
    if answer["type"] == "single_choice":
        correct = [_id(correct)]
    elif not isinstance(correct, list) or len(correct) < 2:
        raise ValueError("multiple_choice requires at least two distinct correct IDs")
    if len({_id(key) for key in correct}) != len(correct):
        raise ValueError("duplicate correct choice ID")
    choices, cards, keys = [], [], []
    ids, displays = {aid}, set()
    for label, option in zip("①②③④⑤⑥", options):
        if not isinstance(option, dict) or len(option) != 2 or "id" not in option:
            raise ValueError("expected choice id and exactly one display")
        key = _id(option["id"])
        field = next(k for k in option if k != "id")
        value = option[field]
        if field in FRACTIONS:
            _fraction(field, value)
            text = (f"{value['whole']} " if "whole" in value else "") + f"{value['num']}/{value['den']}"
        elif field == "text":
            text = _text(value, 8)
            if re.search(r"\d\s*/\s*\d", text):
                raise ValueError("use a structured fraction choice")
        else:
            raise ValueError(f"unsupported choice field {field}")
        if key in ids or text in displays:
            raise ValueError("duplicate choice ID or display")
        ids.add(key)
        displays.add(text)
        cards.append({"id": f"mm.option.{aid}.{key}", "label": label, field: value})
        choices.append(dict(id=key, label=label, text=text, value=label))
        if key in correct:
            keys.append(dict(id=key, value=label))
    if len(keys) != len(correct):
        raise ValueError("unknown correct choice ID")
    return dict(problem_type="multiple_choice", layout_preset="choice_grid_2x2", cards=cards,
                answer=dict(value=", ".join(k["value"] for k in keys), choices=choices, answer_key=keys,
                            presentation={"mode": "choice", "review": {"mode": "choice"}}))


def _inputs_spec(answer):
    _keys(answer, "type fields")
    fields = answer["fields"]
    if not isinstance(fields, list) or not 2 <= len(fields) <= 4:
        raise ValueError("multiple_inputs requires 2..4 fields")
    slots, values, labels = [], {}, set()
    for i, field in enumerate(fields):
        _keys(field, "id label correct")
        key, label = _id(field["id"]), _text(field["label"], 8)
        if key in values or label in labels:
            raise ValueError("duplicate field ID or label")
        value = str(field["correct"])
        if not re.fullmatch(r"-?(?:0|[1-9]\d*)(?:\.\d+)?", value) or len(value) > 6:
            raise ValueError("expected numeric answer up to six characters")
        values[key] = value
        labels.add(label)
        y = 100 + i * 90
        width = max(100, len(label) * 32)
        slots.extend([dict(kind="text_box", id=f"mm.field.{key}", text=label, x=425-width, y=y,
                           width=width, height=54, align="right", valign="middle", font_size=28),
                      dict(kind="blank", id=key, x=455, y=y, width=144, height=54)])
    return dict(slots=slots, answer=dict(value=values))


def _template(answer):
    if answer["type"] == "multiple_inputs":
        return "\n".join(f["label"] + ": {{" + f["id"] + "}}" for f in answer["fields"])
    if answer["type"] in FRACTIONS:
        def ref(part):
            return "{{" + answer["id"] + "_" + part + "}}"

        return (ref("whole") + " " if answer["type"] == "mixed_fraction" else "") + ref("num") + "/" + ref("den")
    return "{{" + answer["id"] + "}}"


def compile_response(prompt, component, answer, template):
    if answer["type"] in FRACTIONS:
        spec = _fraction_spec(component, answer)
    elif component is not None:
        raise ValueError("unexpected canvas for this response")
    elif answer["type"] in CHOICES:
        spec = _choice_spec(answer)
    else:
        spec = _inputs_spec(answer)
    expected = _template(answer)
    if template != expected:
        raise ValueError(f"## 답 지문: expected {expected}, got {template}")
    return dict(prompt=prompt, **spec)


def _body(prompt, component, answer):
    def block(tag, data):
        return f"```math-{tag}\n" + yaml.safe_dump(data, sort_keys=False, allow_unicode=True) + "```"

    parts = ["# 문제", prompt]
    if component:
        parts.extend(["## 캔버스", block("component", component)])
    parts.extend(["## 답 지문", _template(answer), "## 답안", block("answer", answer)])
    return "\n\n".join(parts)


def supported(artifacts):
    return any(slot.get("id", "").startswith(("mm.result.", "mm.option.", "mm.field."))
               for slot in artifacts["layout"]["slots"])


def artifact_body(artifacts):
    """Read role-specific IDs from the layout and rejoin them with the ordered answer key."""
    layout = artifacts["layout"]["slots"]
    slots = {s["id"]: s for s in layout}
    used = set()

    def take(key, kind):
        if key not in slots or slots[key]["kind"] != kind or key in used:
            raise ValueError(f"missing or duplicate {kind} slot {key}")
        used.add(key)
        return slots[key]["content"]

    def text(key):
        return take(key, "text")["text"]

    def number(prefix):
        take(prefix + ".bar", "line")
        kind = "mixed_fraction" if prefix + ".whole" in slots else "fraction"
        return kind, {part: int(text(f"{prefix}.{part}")) for part in _parts(kind)}

    prompt = take("slot.question", "text_box")["text"]
    saved = artifacts["solvable"]["answer"]
    if saved.get("unit"):
        raise ValueError("unexpected response unit")
    keys = saved["answer_key"]
    component = None
    if saved.get("choices"):
        boxes = [k for k in slots if k.startswith("mm.option.") and k.endswith(".box")]
        if not 2 <= len(boxes) <= 6 or not keys:
            raise ValueError("expected 2..6 choice cards and an answer key")
        aid = boxes[0].split(".")[2]
        options = []
        for box in boxes:
            take(box, "rect")
            prefix = box.removesuffix(".box")
            key = prefix.removeprefix(f"mm.option.{aid}.")
            label = text(prefix + ".label")
            if label != "①②③④⑤⑥"[len(options)]:
                raise ValueError("choice label order changed")
            if prefix + ".text" in slots:
                field, value = "text", text(prefix + ".text")
            else:
                field, value = number(prefix + (".mf" if prefix + ".mf.whole" in slots else ".frac"))
            options.append({"id": key, field: value})
        correct = [entry["id"] for entry in keys]
        answer = dict(id=aid, type="single_choice" if len(correct) == 1 else "multiple_choice",
                      choices=options, correct=correct[0] if len(correct) == 1 else correct)
        expected = _choice_spec(answer)["answer"]
        if any(saved[k] != value for k, value in expected.items()):
            raise ValueError("choice display, order or answer key changed")
    else:
        ids = [k["slot_id"] for k in keys]
        values = {k["slot_id"]: k["value"] for k in keys}
        bindings = {key + ".blank": i for i, key in enumerate(ids)}
        if (not 2 <= len(ids) <= 4 or saved.get("value") != values or len(ids) != len(values)
                or saved.get("presentation") != {"mode": "canvas_slots", "canvas_bindings": bindings}
                or [s["id"] for s in layout if s["kind"] == "blank"] != ids):
            raise ValueError("answer key or input bindings changed")
        for key in ids:
            interaction = take(key, "blank").get("interaction", {})
            if (interaction.get("role") != "answer" or interaction.get("type") != "input"
                    or interaction.get("include_in_submission") is False):
                raise ValueError(f"inactive input {key}")
        given = [k.removesuffix(".bar") for k in slots if k.startswith("mm.given.") and k.endswith(".bar")]
        if given:
            source = given[0]
            kind, parts = number(source)
            component = dict(id=source.removeprefix("mm.given."), type=kind, **parts)
            aid = ids[-1].removesuffix("_den")
            kind = "mixed_fraction" if len(ids) == 3 else "fraction"
            if [f"{aid}_{p}" for p in _parts(kind)] != ids or text("mm.equals") != "=":
                raise ValueError("fraction response order changed")
            take(f"mm.result.{aid}.bar", "line")
            answer = dict(id=aid, type=kind, correct={p: int(values[f"{aid}_{p}"]) for p in _parts(kind)})
        else:
            answer = dict(type="multiple_inputs", fields=[
                dict(id=key, label=take(f"mm.field.{key}", "text_box")["text"], correct=values[key])
                for key in ids
            ])
    if used != set(slots) or len(slots) != len(layout):
        raise ValueError("unrecognized or duplicate response slots")
    return _body(prompt, component, answer)


def example(kind):
    if kind == "fraction":
        return _body("다음 대분수를 가분수로 바꾸세요.",
                     dict(id="given", type="mixed_fraction", whole=2, num=1, den=3),
                     dict(id="result", type=kind, correct=dict(num=7, den=3)))
    if kind == "mixed_fraction":
        return _body("다음 가분수를 대분수로 바꾸세요.",
                     dict(id="given", type="fraction", num=11, den=4),
                     dict(id="result", type=kind, correct=dict(whole=2, num=3, den=4)))
    if kind == "single_choice":
        return _body("가장 큰 수를 고르세요.", None, dict(id="pick", type=kind, choices=[
            dict(id="a", fraction=dict(num=3, den=4)), dict(id="b", mixed_fraction=dict(whole=1, num=1, den=2)),
            dict(id="c", fraction=dict(num=5, den=4))], correct="b"))
    if kind == "multiple_choice":
        return _body("짝수를 모두 고르세요.", None, dict(id="pick", type=kind, choices=[
            dict(id=k, text=str(n)) for k, n in zip("abcd", (2, 5, 8, 9))], correct=["a", "c"]))
    if kind == "multiple_inputs":
        return _body("17을 5로 나눈 몫과 나머지를 구하세요.", None, dict(type=kind, fields=[
            dict(id="quotient", label="몫", correct="3"), dict(id="remainder", label="나머지", correct="2")]))
    raise ValueError(f"Unknown example {kind}")
