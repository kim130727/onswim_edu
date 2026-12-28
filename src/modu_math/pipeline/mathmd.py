"""Loss-checked offline MathMD 0.1 conversions."""

from decimal import Decimal
from math import isclose
import re

import yaml

from .math_contracts import COMPONENTS
from . import mathmd_responses as responses


DIMENSIONS = {
    "square": {"side": "bottom"},
    "rectangle": {"width": "bottom", "height": "left"},
    "triangle": {"base": "bottom", "height": "left"},
    "circle": {"radius": "radius"},
}
RULES = ("dimension.matches_target", "answer.matches_area", "answer.input_exists")
EXAMPLE_TYPES = (*DIMENSIONS, *responses.TYPES)
SECTIONS = ("# 문제", "## 캔버스", "## 답 지문", "## 답안", "## 검증 조건", "## 작성자 메모")


def _yaml(text, path):
    # Compose only scalars, mappings and lists. Do not construct arbitrary YAML objects.
    try:
        depth = 0
        for event in yaml.parse(text, Loader=yaml.SafeLoader):
            if getattr(event, "anchor", None) or getattr(event, "tag", None):
                raise ValueError(f"{path}: YAML tags/anchors/aliases unsupported")
            if isinstance(event, yaml.events.CollectionStartEvent):
                depth += 1
                if depth > 6:
                    raise ValueError(f"{path}: YAML nesting too deep")
            elif isinstance(event, yaml.events.CollectionEndEvent):
                depth -= 1
        root = yaml.compose(text, Loader=yaml.SafeLoader)
    except yaml.YAMLError as exc:
        raise ValueError(f"{path}: invalid YAML {exc}") from exc

    def read(node):
        if isinstance(node, yaml.MappingNode):
            result = {}
            for key, value in node.value:
                name = read(key)
                if not isinstance(name, str) or name in result:
                    raise ValueError(f"{path}: invalid or duplicate key {name!r}")
                result[name] = read(value)
            return result
        if isinstance(node, yaml.SequenceNode):
            return [read(child) for child in node.value]
        if isinstance(node, yaml.ScalarNode):
            if node.tag == "tag:yaml.org,2002:str":
                return node.value
            if node.tag == "tag:yaml.org,2002:int" and re.fullmatch(r"-?(0|[1-9][0-9]{0,5})", node.value):
                return int(node.value)
            if node.tag == "tag:yaml.org,2002:float" and re.fullmatch(r"(0|[1-9][0-9]{0,6})\.\d{1,2}", node.value):
                return Decimal(node.value)
            if node.tag == "tag:yaml.org,2002:null" and node.value == "null":
                return None
        raise ValueError(f"{path}: expected string, integer, finite decimal or null")

    return read(root)


def _fields(obj, path, keys):
    if not isinstance(obj, dict) or set(obj) != set(keys.split()):
        actual = list(obj) if isinstance(obj, dict) else type(obj).__name__
        raise ValueError(f"{path}: expected {keys}, got {actual}")


def _blocks(body, tag, count):
    pattern = rf"```{tag}\n(.*?)\n```"
    parts = re.split(pattern, body, flags=re.S)
    if len(parts) != count * 2 + 1 or any(p.strip() for p in parts[::2]):
        raise ValueError(f"expected {count} fenced {tag} block(s)")
    return [_yaml(part, f"{tag}[{i}]") for i, part in enumerate(parts[1::2])]


def _measurements(shape, labels, answer, prompt):
    if not isinstance(shape, dict) or not isinstance(shape.get("type"), str) or shape["type"] not in DIMENSIONS:
        raise ValueError("expected a supported area shape")
    kind = shape["type"]
    fields = DIMENSIONS[kind]
    extra = {"triangle": " variant", "circle": " pi"}.get(kind, "")
    _fields(shape, kind, "id type layout " + " ".join(fields) + extra)
    if shape["layout"] != {"align": "center"} or len(labels) != len(fields):
        raise ValueError(f"expected centered {kind} with {len(fields)} dimension labels")
    if kind == "triangle" and shape["variant"] != "right":
        raise ValueError("triangle.variant: expected right")
    if kind == "circle" and (shape["pi"] != "3.14" or not re.search(r"원주율\s*[:：]?\s*3\.14(?!\d)", prompt)):
        raise ValueError("circle.pi: expected '3.14' and 원주율 3.14 in prompt")
    _fields(answer, "math-answer", "id type correct unit scoring")
    for label in labels:
        _fields(label, "dimension_label", "id type target edge value_from")
    ids = [obj["id"] for obj in (shape, *labels, answer)]
    if (any(not isinstance(i, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]{0,63}", i) for i in ids)
            or len(set(ids)) != len(ids)):
        raise ValueError(f"expected unique identifiers, got {ids}")
    sid = shape["id"]
    intent = dict(object=kind, slot_id=sid, operation="area", unit="cm")
    dimension_ids = {}
    for (key, edge), label in zip(fields.items(), labels):
        _fields(shape[key], f"{kind}.{key}", "value unit")
        value = shape[key]["value"]
        if type(value) is not int or not 1 <= value <= 999 or shape[key]["unit"] != "cm":
            raise ValueError(f"{kind}.{key}: expected 1..999 integer cm, got {shape[key]}")
        if label != dict(id=label["id"], type="dimension_label", target=sid, edge=edge, value_from=f"{sid}.{key}"):
            raise ValueError(f"dimension_label: expected {edge} from {sid}.{key}, got {label}")
        intent[key] = value
        dimension_ids[key] = label["id"]
    if kind != "square":
        intent["dimension_ids"] = dimension_ids
    if kind == "circle":
        intent["pi"] = shape["pi"]
        area = Decimal(intent["radius"] ** 2) * Decimal(intent["pi"])
    elif kind == "triangle":
        area = Decimal(intent["base"] * intent["height"]) / 2
    elif kind == "rectangle":
        area = Decimal(intent["width"] * intent["height"])
    else:
        area = Decimal(intent["side"] ** 2)
    correct = format(area.normalize(), "f")
    if (answer["correct"] not in (_answer_scalar(correct), area)
            or answer["type"] != "number_input" or answer["unit"] != "cm²"
            or answer["scoring"] != "numeric_equal"):
        raise ValueError(f"math-answer: expected numeric_equal number_input {correct} cm², got {answer}")
    return intent, dimension_ids, correct


def _answer_scalar(value):
    # Keep existing integer examples. Decimal values are exact YAML strings.
    return int(value) if value.isdigit() and len(value) <= 6 else value


def _figure(intent, labels):
    kind, sid = intent["object"], intent["slot_id"]
    if kind == "circle":
        return [
            dict(kind="circle", id=sid, cx=450, cy=210, r=120, semantic_role="circle"),
            dict(kind="circle", id=sid + ".center", cx=450, cy=210, r=3, fill="#111827"),
            dict(kind="dimension_arc", id=labels["radius"], x1=450, y1=210, x2=570, y2=210,
                 bulge=0, label=str(intent["radius"]), unit="cm", font_size=20, label_offset_y=-22),
        ]
    if kind == "square":
        width = height = 180
        figure = [dict(kind="square", id=sid, side=180, x=360, y=105)]
        horizontal = "side"
    else:
        horizontal = "base" if kind == "triangle" else "width"
        w, h = intent[horizontal], intent["height"]
        scale = min(270 / w, 180 / h)
        width, height = round(w * scale, 2), round(h * scale, 2)
        if min(width, height) < 50:
            raise ValueError("dimension ratio too extreme for readable labels")
        x, y = 450 - width / 2, 285 - height
        if kind == "rectangle":
            figure = [dict(kind="rectangle", id=sid, width=width, height=height,
                           semantic_role=kind, x=x, y=y)]
        else:
            figure = [
                dict(kind="polygon", id=sid, points=[[x, y], [x, 285], [x + width, 285]],
                     semantic_role=kind),
                dict(kind="right_angle", id=sid + ".right", x=x, y=285, size=13, quadrant="tr"),
            ]
        figure.append(dict(kind="dimension_arc", id=labels["height"], x1=x, y1=y, x2=x, y2=285,
                           label=str(h), unit="cm", label_offset_x=-62))
    figure.append(dict(kind="dimension_arc", id=labels[horizontal], x1=450 - width / 2, y1=285,
                       x2=450 + width / 2, y2=285, label=str(intent[horizontal]), unit="cm", label_offset_y=25))
    return figure


def _parse(text, pid, revision):
    if not isinstance(text, str) or len(text.encode("utf-8")) > 65536:
        raise ValueError("expected MathMD string up to 64 KiB")
    match = re.fullmatch(r"---\n(.*?)\n---\n(.*)", text.replace("\r\n", "\n"), re.S)
    if not match:
        raise ValueError("expected YAML header between --- lines")
    header = _yaml(match[1], "header")
    _fields(header, "header", "mathmd_version id base_revision" +
            (" grade" if isinstance(header, dict) and "grade" in header else ""))
    if header["mathmd_version"] != "0.1" or header["id"] != pid or header["base_revision"] != revision:
        raise ValueError(f"expected version 0.1, id {pid}, base_revision {revision!r}, got {header}")
    if "grade" in header and (type(header["grade"]) is not int or not 1 <= header["grade"] <= 12):
        raise ValueError("header.grade: expected 1..12")

    parts = re.split(r"^(#+[ \t]+[^\n]*)$", match[2], flags=re.M)
    sections = dict(zip(parts[1::2], (part.strip() for part in parts[2::2])))
    required = {"# 문제", "## 답 지문", "## 답안"}
    if parts[0].strip() or parts[1::2] != [h for h in SECTIONS if h in sections or h in required]:
        raise ValueError(f"expected ordered unique sections {SECTIONS}, got {parts[1::2]}")
    prompt = sections["# 문제"]
    if not prompt or any(mark in prompt for mark in ("$", "`", "{{", "}}", "\n")):
        raise ValueError("# 문제: expected single plain text line")
    answer, = _blocks(sections["## 답안"], "math-answer", 1)
    canvas = sections.get("## 캔버스", "")
    if isinstance(answer, dict) and answer.get("type") in responses.TYPES:
        component = None
        if "## 캔버스" in sections:
            component, = _blocks(canvas, "math-component", 1)
            if not isinstance(component, dict):
                raise ValueError("expected a math-component object")
        if "## 검증 조건" in sections:
            rules, = _blocks(sections["## 검증 조건"], "math-contract", 1)
            if rules != ["answer.input_exists"]:
                raise ValueError("expected answer.input_exists")
        return responses.compile_response(prompt, component, answer, sections["## 답 지문"])
    count = canvas.count("```math-component\n")
    if count not in (2, 3):
        raise ValueError("Expected a shape and one or two dimension labels")
    shape, *labels = _blocks(canvas, "math-component", count)
    intent, dimension_ids, correct = _measurements(shape, labels, answer, prompt)
    aid = answer["id"]
    if "## 검증 조건" in sections:
        rules, = _blocks(sections["## 검증 조건"], "math-contract", 1)
        supported = (*RULES, intent["object"] + ".valid")
        if not isinstance(rules, list) or not rules or any(rule not in supported for rule in rules):
            raise ValueError(f"math-contract: expected subset of {supported}, got {rules}")
    expected = "넓이: {{" + aid + "}} cm²"
    if sections["## 답 지문"] != expected:
        raise ValueError(f"## 답 지문: expected {expected}, got {sections['## 답 지문']}")
    return {
        "prompt": prompt,
        "math": intent,
        "slots": [
            *_figure(intent, dimension_ids),
            dict(kind="text", id="area.prefix", text="넓이:", x=350, y=430),
            dict(kind="blank", id=aid, x=410, y=395, width=100, height=52),
            dict(kind="text", id="area.unit", text="cm²", x=530, y=430),
        ],
        "answer": dict(value=correct, unit="cm²"),
    }


def _is_v02(text):
    if not isinstance(text, str):
        return False
    normalized = text.replace("\r\n", "\n")
    if not normalized.startswith("---\n") or "\n---\n" not in normalized:
        return False
    header = normalized.split("\n---\n", 1)[0]
    return bool(re.search(r'^mathmd_version:\s*["\']?0\.2["\']?\s*$', header, flags=re.M))


def to_spec(text, pid, *, revision=None):
    try:
        if _is_v02(text):
            from .mathmd_v02_compiler import build_author_spec_from_v02
            from .mathmd_v02_contract import parse_and_validate_mathmd_v02

            doc = parse_and_validate_mathmd_v02(text)
            if doc.meta["id"] != pid or doc.meta.get("base_revision") != revision:
                raise ValueError(
                    f"expected id {pid!r} and base_revision {revision!r}, "
                    f"got id={doc.meta['id']!r}, base_revision={doc.meta.get('base_revision')!r}"
                )
            if doc.meta["mode"] != "author":
                raise ValueError("offline author_offline_problem requires MathMD v0.2 mode='author'")
            return build_author_spec_from_v02(doc)
        return _parse(text, pid, revision)
    except ValueError as exc:
        raise ValueError(f"MathMD {pid}: {exc}") from exc


def _verify_geometry(slots, intent, labels):
    """Check the marker endpoints after auto-fit, without deriving lengths from pixels."""
    kind, sid = intent["object"], intent["slot_id"]
    shape = slots[sid]["content"]
    if kind == "circle":
        x, y = shape["cx"], shape["cy"]
        center = slots[sid + ".center"]["content"]
        if (center["cx"], center["cy"]) != (x, y) or shape["r"] <= 0:
            raise ValueError("circle center or radius changed")
        endpoints = {"radius": (x, y, x + shape["r"], y)}
    else:
        if kind == "triangle":
            (left, top), (x, y), (right, bottom) = shape["points"]
            if x != left or y != bottom:
                raise ValueError("expected a right triangle with perpendicular legs")
        else:
            left, top = shape["x"], shape["y"]
            right, bottom = left + shape["width"], top + shape["height"]
        if bottom <= top or right <= left:
            raise ValueError("expected positive display dimensions")
        if kind == "square" and shape["width"] != shape["height"]:
            raise ValueError("distorted square")
        endpoints = {"bottom": (left, bottom, right, bottom), "left": (left, top, left, bottom)}
    for name, edge in DIMENSIONS[kind].items():
        path = slots[labels[name] + ".arc"]["content"]["d"].split()
        if (len(path) != 8 or path[0] != "M" or path[3] != "Q"
                or not all(isclose(float(path[i]), v, abs_tol=0.2)
                           for i, v in zip((1, 2, 6, 7), endpoints[edge]))):
            raise ValueError(f"dimension_label: expected {sid}.{name} on {edge}")


def from_artifacts(text, pid, artifacts, *, revision=None):
    """Reconstruct the supported body, retaining author-only sections from the source."""
    spec = to_spec(text, pid, revision=revision)
    if _is_v02(text):
        layout = artifacts.get("layout") or {}
        semantic = artifacts.get("semantic") or {}
        if layout.get("problem_id") != pid or semantic.get("problem_id") != pid:
            raise ValueError(f"MathMD {pid}: problem_id mismatch in saved artifacts")
        slot_ids = {s["id"] for s in layout.get("slots", [])}
        for blank in spec["answer"].get("blanks", []):
            if blank["slot_id"] not in slot_ids:
                raise ValueError(f"MathMD {pid}: missing canvas_blank slot {blank['slot_id']}")
        return text
    if "math" in spec:
        _verify_area(pid, artifacts, spec)
    elif not responses.supported(artifacts):
        raise ValueError("missing MathMD response slots")
    source = text.replace("\r\n", "\n")
    header = source.split("\n---\n", 1)[0] + "\n---"
    tail = re.search(r"^## (?:검증 조건|작성자 메모)$", source, re.M)
    sections = [header, _artifact_body(artifacts)]
    if tail:
        sections.append(source[tail.start():])
    rebuilt = "\n\n".join(sections)
    if to_spec(rebuilt, pid, revision=revision) != spec:
        raise ValueError(f"MathMD {pid}: lossy round trip")
    return rebuilt


def _verify_area(pid, artifacts, spec):
    metadata = artifacts["semantic"]["metadata"]
    answer = artifacts["solvable"]["answer"]
    shape, *details, prefix, blank, unit = spec["slots"]
    intent = spec["math"]
    kind = intent["object"]
    slots = {s["id"]: s for s in artifacts["layout"]["slots"]}
    expected = {"slot.question", shape["id"], prefix["id"], blank["id"], unit["id"]}
    texts = {"slot.question": spec["prompt"], prefix["id"]: prefix["text"], unit["id"]: unit["text"]}
    for detail in details:
        key = detail["id"]
        if detail["kind"] == "dimension_arc":
            expected.update((key + ".arc", key + ".label"))
            texts[key + ".label"] = detail["label"] + " cm"
        elif detail["kind"] == "right_angle":
            expected.add(key + ".mark")
        else:
            expected.add(key)
    if set(slots) != expected or len(slots) != len(artifacts["layout"]["slots"]):
        raise ValueError(f"MathMD {pid}: layout IDs changed: {list(slots)}")
    figure = slots[shape["id"]]
    if metadata.get("author_math") != intent or figure["kind"] != COMPONENTS[kind]:
        raise ValueError(f"MathMD {pid}: {kind} geometry or actual length changed")
    _verify_geometry(slots, intent, intent.get("dimension_ids", {"side": details[0]["id"]}))
    for key, value in texts.items():
        if slots[key]["content"].get("text") != value:
            raise ValueError(f"MathMD {pid}: layout.{key} expected {value}")
    aid = blank["id"]
    if (slots[aid]["kind"] != "blank" or answer.get("value") != spec["answer"]["value"]
            or answer.get("unit") != spec["answer"]["unit"]
            or answer.get("answer_key") != [{"slot_id": aid, "value": spec["answer"]["value"]}]
            or answer.get("presentation", {}).get("canvas_bindings") != {aid + ".blank": 0}):
        raise ValueError(f"MathMD {pid}: answer or binding changed for {aid}")
    interaction = slots[aid]["content"].get("interaction", {})
    if (interaction.get("role") != "answer" or interaction.get("type") != "input"
            or interaction.get("include_in_submission") is False):
        raise ValueError(f"MathMD {pid}: inactive answer input {aid}")


def base_revision(text):
    header = _yaml(text.replace("\r\n", "\n").split("\n---\n", 1)[0], "header")
    return header["base_revision"]


def approved_document(pid, revision, artifacts, previous=None):
    """Recover a supported problem from structured values and retain local author sections."""
    header = {"mathmd_version": "0.1", "id": pid, "base_revision": str(revision)}
    suffix = ""
    if previous:
        previous = previous.replace("\r\n", "\n")
        base = base_revision(previous)
        to_spec(previous, pid, revision=base)
        if base is not None and int(base) > revision:
            raise ValueError("Studio approval is older than the local baseline")
        original = _yaml(previous.split("\n---\n", 1)[0], "header")
        if "grade" in original:
            header["grade"] = original["grade"]
        tail = re.search(r"^## (?:검증 조건|작성자 메모)$", previous, re.M)
        if tail:
            suffix = "\n\n" + previous[tail.start():]
    body = _artifact_body(artifacts)
    text = "---\n" + yaml.safe_dump(header, allow_unicode=True, sort_keys=False) + "---\n\n" + body + suffix
    return from_artifacts(text, pid, artifacts, revision=str(revision))


def _artifact_body(artifacts):
    if responses.supported(artifacts):
        return responses.artifact_body(artifacts)
    intent = artifacts["semantic"]["metadata"]["author_math"]
    slots = {s["id"]: s for s in artifacts["layout"]["slots"]}
    labels = [key.removesuffix(".label") for key in slots if key.endswith(".label")]
    answer = artifacts["solvable"]["answer"]
    dimensions = DIMENSIONS[intent["object"]]
    if len(labels) != len(dimensions) or len(answer.get("answer_key", [])) != 1:
        raise ValueError("Expected a label per dimension and one answer")
    ids = {"side": labels[0]} if intent["object"] == "square" else intent.get("dimension_ids", {})
    if set(ids) != set(dimensions) or set(ids.values()) != set(labels):
        raise ValueError("Missing or inconsistent dimension IDs")
    return _body(slots["slot.question"]["content"]["text"], intent, ids,
                 answer["answer_key"][0]["slot_id"], str(answer["value"]))


def _body(prompt, intent, labels, answer_id, correct):
    def block(tag, data):
        payload = yaml.safe_dump(data, sort_keys=False, allow_unicode=True)
        return f"```math-{tag}\n{payload}```"

    sid, kind = intent["slot_id"], intent["object"]
    shape = dict(id=sid, type=kind)
    if kind == "triangle":
        shape["variant"] = "right"
    if kind == "circle":
        shape["pi"] = intent["pi"]
    dimensions = []
    for field, edge in DIMENSIONS[kind].items():
        shape[field] = dict(value=intent[field], unit=intent["unit"])
        dimensions.append(block("component", dict(id=labels[field], type="dimension_label", target=sid,
                                                  edge=edge, value_from=f"{sid}.{field}")))
    shape["layout"] = dict(align="center")
    return "\n\n".join([
        "# 문제", prompt, "## 캔버스", block("component", shape), *dimensions,
        "## 답 지문", "넓이: {{" + answer_id + "}} cm²", "## 답안",
        block("answer", dict(id=answer_id, type="number_input", correct=_answer_scalar(correct),
                             unit="cm²", scoring="numeric_equal")),
    ])


def example(kind="square"):
    header = '---\nmathmd_version: "0.1"\nid: "EXAMPLE"\nbase_revision: null\n---'
    if kind in responses.TYPES:
        return header + "\n\n" + responses.example(kind)
    prompt, values, correct = {
        "square": ("다음 정사각형의 넓이를 구하세요.", dict(side=5), "25"),
        "rectangle": ("다음 직사각형의 넓이를 구하세요.", dict(width=8, height=5), "40"),
        "triangle": ("다음 직각삼각형의 넓이를 구하세요.", dict(base=5, height=3), "7.5"),
        "circle": ("다음 원의 넓이를 구하세요. (원주율 3.14)", dict(radius=5, pi="3.14"), "78.5"),
    }[kind]
    intent = dict(object=kind, slot_id="shape_01", unit="cm", **values)
    labels = {name: f"label_{i:02d}" for i, name in enumerate(DIMENSIONS[kind], 1)}
    return header + "\n\n" + _body(prompt, intent, labels, "answer_01", correct)
