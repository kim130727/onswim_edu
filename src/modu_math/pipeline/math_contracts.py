"""Checks on author intent and geometry. Never infer physical units from pixels."""
from decimal import Decimal, InvalidOperation
from fractions import Fraction
from math import isclose, isfinite
import operator
import re


class Violation(ValueError):
    """A rejected contract input, distinct from a checker error."""


def number(raw, path):
    try:
        value = float(raw)
        if isfinite(value) and not isinstance(raw, bool):
            return value
    except (ValueError, TypeError, OverflowError):
        pass
    raise Violation(f"INVALID_NUMBER {path}")


def positive_size(path, *values):
    if any(number(value, path) <= 0 for value in values):
        raise Violation(f"INVALID_SIZE {path}")


def denominator_value(den, path):
    if den is None or not str(den).strip():
        raise Violation(f"{path} requires non-empty num and den")
    try:
        value = Decimal(str(den).strip().replace("−", "-"))
    except InvalidOperation:
        # Symbolic denominators and student blanks are not numeric literals.
        return
    if not value.is_finite() or value.is_zero():
        raise Violation(f"ZERO_DENOMINATOR {path}: expected a finite nonzero denominator")


def geometry(kind, data, path):
    sizes = {"rect": ("width", "height"), "circle": ("r",), "pattern_block": ("size",),
             "text_box": ("width", "height"), "blank": ("width", "height"),
             "choice_card": ("width", "height")}
    for key in sizes.get(kind, ()):
        if key in data or kind in ("rect", "circle"):
            positive_size(f"{path}.{key}", data.get(key, 0))
    if kind in ("line", "number_line"):
        def point(i):
            return tuple(number(data.get(axis + i, 0), path) for axis in "xy")
        if kind == "line" and point("1") == point("2"):
            raise Violation(f"ZERO_LENGTH {path}")
        if kind == "number_line" and number(data.get("x2", 820), path) <= number(data.get("x1", 80), path):
            raise Violation(f"number_line {path} requires x2 > x1")
    if kind == "polygon":
        points = data.get("points")
        if not isinstance(points, (list, tuple)) or len(points) < 3:
            raise Violation(f"polygon {path} requires at least 3 points")
        if any(not isinstance(p, (list, tuple)) or len(p) != 2 for p in points):
            raise Violation(f"polygon {path} has invalid points")
        pts = [(number(x, path), number(y, path)) for x, y in points]
        area2 = sum(x*v - y*u for (x, y), (u, v) in zip(pts, pts[1:] + pts[:1]))
        if not isfinite(area2) or area2 == 0:
            raise Violation(f"DEGENERATE_POLYGON {path}")


def author_geometry(slots):
    for i, entry in enumerate(slots):
        kind = str(entry.get("kind", "")).strip().lower()
        if kind == "circle" and "radius" in entry:
            if "r" in entry and number(entry["r"], "r") != number(entry["radius"], "radius"):
                raise Violation(f"CONFLICTING_SIZE slots[{i}]")
            entry = {**entry, "r": entry["radius"]}
        geometry(kind, entry, f"slots[{i}]")
        if kind in ("line", "rect", "circle", "polygon", "text", "text_box", "blank",
                    "number_line", "fraction", "mixed_fraction", "pattern_block", "choice_card"):
            for key in ("x", "y", "cx", "cy", "rotation", "font_size"):
                if key in entry and entry[key] is not None:
                    number(entry[key], f"slots[{i}].{key}")


def aliases(slots):
    for i, item in enumerate(slots):
        kind = str(item.get("kind", "")).strip().lower()
        if (kind in ("rectangle", "square")
                or (kind == "circle" and "radius" in item and "r" not in item)
                or (kind == "polygon" and isinstance(item.get("points"), list)
                    and len(item["points"]) >= 4 and item["points"][0] == item["points"][-1])):
            yield i, item, kind


def canonical_shapes(slots):
    for i, _, kind in aliases(slots):
        raise Violation(f"SHAPE_ALIAS slots[{i}] normalize {kind}")


def normalize_shapes(slots):
    for i, item, kind in aliases(slots):
        if kind == "circle":
            item["r"] = item.pop("radius")
            yield f"slots[{i}] radius -> r"
            continue
        if kind == "polygon":
            item["points"] = item["points"][:-1]
            yield f"slots[{i}] removed repeated closing vertex"
            continue
        item["kind"] = "rect"
        item.setdefault("id", f"slot.{kind}_{i}")
        if kind == "square":
            if item.get("semantic_role") not in (None, "square"):
                raise Violation(f"CONFLICTING_ROLE slots[{i}]")
            item["semantic_role"] = "square"
            if "side" in item:
                for key in ("width", "height"):
                    if number(item.setdefault(key, item["side"]), key) != number(item["side"], "side"):
                        raise Violation(f"CONFLICTING_SIZE slots[{i}]")
        yield f"slots[{i}] {kind} -> rect"


def diagram_object(obj):
    kind = obj.get("object_type")
    for key, allowed in {
        "cube": {"edge_label_mode": ("none", "auto", "custom"), "perspective": ("isometric", "cabinet")},
        "triangle": {"variant": ("scalene", "isosceles", "equilateral", "right")},
        "circle": {"mark_center": (True, False)},
        "arrow": {"direction": ("up", "right", "down", "left")},
        "fraction_area_model": {"orientation": ("horizontal", "vertical")},
    }.get(kind, {}).items():
        if key in obj and (obj[key] not in allowed or type(obj[key]) is not type(allowed[0])):
            raise Violation(f"INVALID_OBJECT {kind}.{key}")
    if kind == "grid":
        if any(type(obj.get(k)) is not int or obj[k] <= 0 for k in ("rows", "cols")):
            raise Violation("INVALID_GRID rows and cols must be positive integers")
    if kind == "fraction_area_model":
        n, shaded = obj.get("partitions"), obj.get("shaded")
        if type(n) is not int or type(shaded) is not int or n <= 0 or not 0 <= shaded <= n:
            raise Violation("INVALID_PARTITIONS expected 0 <= shaded <= partitions and partitions > 0")


COMPONENTS = {"square": "rect", "rectangle": "rect", "circle": "circle", "triangle": "polygon"}


def component(role, slot):
    path = slot.get("id")
    c = slot.get("content", {})
    if slot.get("kind") != COMPONENTS[role] or c.get("visible") is False:
        raise Violation(f"COMPONENT_REQUIRED {role} requires visible {COMPONENTS[role]} at {path}")
    if role == "square" and not isclose(c["width"], c["height"], abs_tol=1e-6):
        raise Violation(f"SQUARE_DISTORTED {path}")
    if role == "triangle" and len(c["points"]) != 3:
        raise Violation(f"TRIANGLE_VERTICES {path}")
    if c.get("transform"):
        transform = c["transform"]
        pattern = r"(\w+)\s*\(([^)]*)\)"
        if re.sub(pattern, "", transform).strip(" ,\t\n"):
            raise Violation(f"INVALID_TRANSFORM {path}")
        for name, args in re.findall(pattern, transform):
            values = [number(v, path) for v in re.split(r"[,\s]+", args.strip())]
            if name == "translate" and len(values) in (1, 2):
                continue
            if name == "rotate" and len(values) in (1, 3):
                continue
            if name == "scale" and len(values) in (1, 2) and values[0] and values[-1]:
                if role in ("triangle", "rectangle") or isclose(abs(values[0]), abs(values[-1])):
                    continue
            raise Violation(f"INVALID_TRANSFORM {path}")


def intent(semantic):
    metadata = semantic.get("metadata") or {}
    if "author_math" not in metadata:
        return {}
    spec = metadata["author_math"]
    if not isinstance(spec, dict) or not spec:
        raise Violation("INVALID_MATH expected an object")
    return spec


def layout_math(semantic, layout):
    for diagram in layout.get("diagrams", []):
        for obj in diagram.get("objects", []):
            diagram_object(obj)
    slots = {}
    for slot in layout.get("slots", []):
        key = slot.get("id")
        slots[key] = slot
        c = slot.get("content", {})
        role = c.get("semantic_role")
        if slot.get("kind") == "interactive_widget" and "widget" in c:
            from .widget_contracts import validate_widget
            validate_widget(c["widget"])
        if slot.get("kind") in ("rect", "circle", "polygon", "line"):
            geometry(slot["kind"], c, key)
            if role in COMPONENTS:
                component(role, slot)
    spec = intent(semantic)
    if spec.get("operation") == "word_problem" and "object" not in spec:
        return
    if spec:
        role = spec.get("object")
        if not isinstance(role, str) or role not in COMPONENTS:
            raise Violation("UNKNOWN_COMPONENT expected square, rectangle, circle or triangle")
        if spec.get("mode") == "construction":
            if not isinstance(spec.get("reason"), str) or not spec["reason"].strip():
                raise Violation("CONSTRUCTION_REASON required")
        else:
            if spec.get("mode", "display") != "display" or not isinstance(spec.get("slot_id"), str):
                raise Violation("COMPONENT_REQUIRED expected display slot_id or construction with reason")
            component(role, slots.get(spec.get("slot_id"), {}))


def check_edit(before, semantic, layout):
    """Keep declared shapes and composite slot groups intact during layout edits."""
    current = {s["id"]: s for s in layout.get("slots", [])}
    original = {s["id"]: s for s in before.get("slots", [])}
    for key, slot in original.items():
        role = slot.get("content", {}).get("semantic_role")
        if role in COMPONENTS and slot.get("kind") == COMPONENTS[role]:
            if key not in current or current[key]["content"].get("semantic_role") != role:
                raise Violation(f"LOST_COMPONENT {key}")
        if key.endswith(".bar") and slot.get("kind") == "line":
            prefix = key[:-4]
            num, den = prefix + ".num", prefix + ".den"
            if num in original and den in original:
                if not all(part in current for part in (key, num, den)):
                    raise Violation(f"BROKEN_FRACTION {prefix}")
                for part in (num, den):
                    if current[part]["content"].get("text") != original[part]["content"].get("text"):
                        raise Violation(f"FRACTION_CHANGED {part}")
        if key.endswith(".axis") and slot.get("kind") == "line":
            prefix = key[:-5] + ".tick_"
            ticks = [prefix + str(i) for i in range(41) if prefix + str(i) in original]
            if len(ticks) < 2:
                continue
            if key not in current or any(t not in current for t in ticks):
                raise Violation(f"BROKEN_NUMBER_LINE {key}")
            axis = current[key]["content"]
            for i, tick in enumerate(ticks):
                c = current[tick]["content"]
                x = axis["x1"] + (axis["x2"] - axis["x1"]) * i / (len(ticks) - 1)
                if (axis["y1"] != axis["y2"] or axis["x2"] <= axis["x1"]
                        or not isclose(c["x1"], x, abs_tol=.25) or not isclose(c["x2"], x, abs_tol=.25)
                        or not min(c["y1"], c["y2"]) <= axis["y1"] <= max(c["y1"], c["y2"])):
                    raise Violation(f"UNEVEN_TICKS {tick}")
    layout_math(semantic, layout)
    visible_inputs(layout)


def visible_inputs(layout):
    canvas = layout.get("canvas", {})
    boxes = []
    for slot in layout.get("slots", []):
        c = slot.get("content", {})
        if slot.get("kind") != "blank" or c.get("visible") is False:
            continue
        if any(c.get(k) is None for k in ("x", "y", "width", "height")):
            continue
        key = slot["id"]
        x, y, w, h = (number(c[k], key) for k in ("x", "y", "width", "height"))
        if w <= 0 or h <= 0 or min(x, y) < 0 or x+w > canvas.get("width", float("inf")) or y+h > canvas.get("height", float("inf")):
            raise Violation(f"INPUT_BOUNDS {key}")
        for left, top, right, bottom, other in boxes:
            if min(right, x+w) > max(left, x) and min(bottom, y+h) > max(top, y):
                raise Violation(f"INPUT_OVERLAP {other} {key}")
        boxes.append((x, y, x+w, y+h, key))


OPS = {"+": operator.add, "-": operator.sub, "−": operator.sub,
       "*": operator.mul, "×": operator.mul, "÷": operator.truediv, "/": operator.truediv}
NUM = r"[+-]?\d{1,24}(?:\.\d{1,15})?"
EXPRESSION = re.compile(
    rf"\s*({NUM})\s*([+\-−*×÷/])\s*({NUM})\s*(?:=|[은는]\s*얼마인가요)?\s*[?？]?\s*"
)


def rational(value):
    text = str(value).strip()
    if not re.fullmatch(rf"{NUM}(?:/\d{{1,24}})?", text):
        raise Violation("INVALID_RATIONAL expected an integer, decimal or fraction")
    try:
        return Fraction(text)
    except (ValueError, ZeroDivisionError) as exc:
        raise Violation("INVALID_RATIONAL") from exc


AMOUNT = r"(?:\d{1,3}(?:,\d{3})+|\d{1,18})"
PROMPT_NUMBERS = re.compile(rf"[+-]?{AMOUNT}(?:\.\d+|/\d+)?")
WORD_MODELS = (
    (re.compile(rf"(?P<item>[가-힣]+)[이가]한(?:상자|봉지)에({AMOUNT})(?P<u>개|장|자루)씩"
                rf"({AMOUNT})(?:상자|봉지)있습니다[.]({AMOUNT})(?P=u)(?:를|을)"
                r"(?:먹었|사용했|팔았)습니다[.]남은(?P=item)(?:은|는)몇(?P=u)인가요[?？]?"),
     lambda m: (m[2], m[4], m[5], m["u"], "remaining")),
    (re.compile(rf"[가-힣]+({AMOUNT})(?P<u>개|장|자루)(?:와|과)({AMOUNT})(?P=u)(?:를|을)"
                rf"({AMOUNT})명에게똑같이나누어주면한명당몇(?P=u)인가요[?？]?"),
     lambda m: (m[1], m[3], m[4], m["u"], "share")),
    (re.compile(rf"한개에({AMOUNT})원인[가-힣]+[을를]({AMOUNT})개사고({AMOUNT})원을냈습니다[.]"
                r"거스름돈은얼마인가요[?？]?"),
     lambda m: (m[1], m[2], m[3], "원", "change")),
)


def word_answer(prompt):
    compact = re.sub(r"\s+", "", prompt)
    for pattern, read in WORD_MODELS:
        match = pattern.fullmatch(compact)
        if not match:
            continue
        a, b, c, unit, model = read(match)
        x, y, z = (rational(s.replace(",", "")) for s in (a, b, c))
        if model == "share":
            if not z:
                raise Violation("DIVISION_BY_ZERO")
            return (x+y)/z, unit
        result = x*y-z if model == "remaining" else z-x*y
        if result < 0:
            raise Violation("NEGATIVE_REMAINDER")
        return result, unit
    return None


def word_expression(prompt, tree):
    """Leaves reference prompt numbers by occurrence. No executable user code."""
    values = [rational(m[0].replace(",", "")) for m in PROMPT_NUMBERS.finditer(prompt)]
    remaining = 63

    def solve(node, depth):
        nonlocal remaining
        remaining -= 1
        if depth > 12 or remaining < 0:
            raise Violation("INVALID_EXPRESSION expression too large")
        if type(node) is int and 0 <= node < len(values):
            return values[node]
        if (not isinstance(node, list) or len(node) != 3
                or not isinstance(node[0], str) or node[0] not in OPS):
            raise Violation("INVALID_EXPRESSION expected an operator and two prompt references")
        a, b = solve(node[1], depth+1), solve(node[2], depth+1)
        if node[0] in ("/", "÷") and not b:
            raise Violation("DIVISION_BY_ZERO")
        return OPS[node[0]](a, b)

    if not isinstance(tree, list):
        raise Violation("INVALID_EXPRESSION expected an operation")
    return solve(tree, 0)


def independent_answer(semantic):
    answer = semantic.get("answer", {})
    spec = intent(semantic)
    op = spec.get("operation")
    prompt = str(semantic.get("prompt", ""))
    method = "measurement"
    if op == "word_problem":
        expected = word_expression(prompt, spec.get("expression"))
        known = word_answer(prompt)
        if known and known[0] != expected:
            raise Violation("EXPRESSION_MISMATCH independent word model disagrees")
        unit = spec.get("unit", "")
        if not isinstance(unit, str) or (known and unit and unit != known[1]) or answer.get("unit", "") != unit:
            raise Violation("UNIT_MISMATCH word problem")
        method = "word_expression"
    elif op is not None:
        role = spec.get("object")
        if role == "circle" and op == "area":
            radius = rational(spec.get("radius"))
            if radius <= 0:
                raise Violation("INVALID_LENGTH")
            if spec.get("pi") != "3.14":
                raise Violation("INVALID_PI expected explicit '3.14'")
            expected = rational(spec["pi"]) * radius ** 2
        elif role == "triangle" and op == "area":
            base, height = rational(spec.get("base")), rational(spec.get("height"))
            if min(base, height) <= 0:
                raise Violation("INVALID_LENGTH")
            expected = base * height / 2
        elif role in ("square", "rectangle") and op in ("area", "perimeter"):
            width = rational(spec.get("side" if role == "square" else "width"))
            height = width if role == "square" else rational(spec.get("height"))
            if min(width, height) <= 0:
                raise Violation("INVALID_LENGTH")
            expected = width * height if op == "area" else 2 * (width + height)
        else:
            raise Violation("UNSUPPORTED_OPERATION")
        unit = spec.get("unit")
        if unit not in ("mm", "cm", "m", "km"):
            raise Violation("INVALID_LENGTH_UNIT")
        expected_unit = unit + ("²" if op == "area" else "")
        if str(answer.get("unit", "")).strip().replace("^2", "²") != expected_unit:
            raise Violation(f"UNIT_MISMATCH expected {expected_unit}")
    else:
        if answer.get("choices") or answer.get("blanks") or answer.get("answer_key"):
            return "not_checked"
        match = EXPRESSION.fullmatch(prompt)
        if match:
            a, sign, b = match.groups()
            if sign in ("/", "÷") and not rational(b):
                raise Violation("DIVISION_BY_ZERO")
            expected = OPS[sign](rational(a), rational(b))
            method = "arithmetic"
        else:
            result = word_answer(prompt)
            if result is None:
                return "not_checked"
            expected, unit = result
            if answer.get("unit") and answer["unit"] != unit:
                raise Violation(f"UNIT_MISMATCH expected {unit}")
            method = "word_template"
    value = str(answer.get("value", "")).strip()
    if re.fullmatch(AMOUNT, value):
        value = value.replace(",", "")
    if expected != rational(value):
        raise Violation(f"ANSWER_MISMATCH answer.value expected {expected}")
    return method
