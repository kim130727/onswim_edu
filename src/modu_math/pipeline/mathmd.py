"""Loss-checked offline MathMD 0.1 subset for square area questions."""

import re

import yaml


RULES = ("square.valid", "dimension.matches_target", "answer.matches_area", "answer.input_exists")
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
            if node.tag == "tag:yaml.org,2002:null" and node.value == "null":
                return None
        raise ValueError(f"{path}: expected string, decimal integer or null")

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
    if parts[0].strip() or parts[1::2] != [h for h in SECTIONS if h in sections or h in SECTIONS[:4]]:
        raise ValueError(f"expected ordered unique sections {SECTIONS}, got {parts[1::2]}")
    prompt = sections["# 문제"]
    if not prompt or any(mark in prompt for mark in ("$", "`", "{{", "}}", "\n")):
        raise ValueError("# 문제: expected single plain text line")
    shape, label = _blocks(sections["## 캔버스"], "math-component", 2)
    answer, = _blocks(sections["## 답안"], "math-answer", 1)
    if "## 검증 조건" in sections:
        rules, = _blocks(sections["## 검증 조건"], "math-contract", 1)
        if not isinstance(rules, list) or not rules or any(rule not in RULES for rule in rules):
            raise ValueError(f"math-contract: expected subset of {RULES}, got {rules}")
    _fields(shape, "square", "id type side layout")
    _fields(shape["side"], "square.side", "value unit")
    _fields(label, "dimension_label", "id type target edge value_from")
    _fields(answer, "math-answer", "id type correct unit scoring")
    ids = [obj["id"] for obj in (shape, label, answer)]
    if any(not isinstance(i, str) or not re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]{0,63}", i) for i in ids) or len(set(ids)) != 3:
        raise ValueError(f"expected three unique identifiers, got {ids}")
    sid, lid, aid = ids
    side = shape["side"]["value"]
    if shape["type"] != "square" or shape["layout"] != {"align": "center"}:
        raise ValueError(f"expected centered square, got {shape}")
    if type(side) is not int or not 1 <= side <= 999 or shape["side"]["unit"] != "cm":
        raise ValueError(f"square.side: expected 1..999 integer cm, got {shape['side']}")
    if label != dict(id=lid, type="dimension_label", target=sid, edge="bottom", value_from=sid + ".side"):
        raise ValueError(f"dimension_label: expected bottom of {sid} from {sid}.side, got {label}")
    if answer != dict(id=aid, type="number_input", correct=side**2, unit="cm²", scoring="numeric_equal"):
        raise ValueError(f"math-answer: expected numeric_equal number_input {side**2} cm², got {answer}")
    expected = "넓이: {{" + aid + "}} cm²"
    if sections["## 답 지문"] != expected:
        raise ValueError(f"## 답 지문: expected {expected}, got {sections['## 답 지문']}")
    return {
        "prompt": prompt,
        "math": dict(object="square", slot_id=sid, operation="area", side=side, unit="cm"),
        "slots": [
            dict(kind="square", id=sid, side=180, x=360, y=105),
            dict(kind="dimension_arc", id=lid, x1=360, y1=285, x2=540, y2=285,
                 label=str(side), unit="cm", label_offset_y=25),
            dict(kind="text", id="area.prefix", text="넓이:", x=350, y=430),
            dict(kind="blank", id=aid, x=410, y=395, width=100, height=52),
            dict(kind="text", id="area.unit", text="cm²", x=530, y=430),
        ],
        "answer": dict(value=str(side**2), unit="cm²"),
    }


def to_spec(text, pid, *, revision=None):
    try:
        return _parse(text, pid, revision)
    except ValueError as exc:
        raise ValueError(f"MathMD {pid}: {exc}") from exc


def from_artifacts(text, pid, artifacts, *, revision=None):
    """Reconstruct the supported body, retaining author-only sections from the source."""
    spec = to_spec(text, pid, revision=revision)
    metadata = artifacts["semantic"]["metadata"]
    answer = artifacts["solvable"]["answer"]
    shape, label, prefix, blank, unit = spec["slots"]
    slots = {s["id"]: s for s in artifacts["layout"]["slots"]}
    expected = {"slot.question", shape["id"], label["id"] + ".arc", label["id"] + ".label",
                prefix["id"], blank["id"], unit["id"]}
    if set(slots) != expected or len(slots) != len(artifacts["layout"]["slots"]):
        raise ValueError(f"MathMD {pid}: layout IDs changed: {list(slots)}")
    rect = slots[shape["id"]]["content"]
    if (metadata.get("author_math") != spec["math"] or slots[shape["id"]]["kind"] != "rect"
            or rect["width"] != rect["height"] or rect["width"] <= 0):
        raise ValueError(f"MathMD {pid}: square geometry or actual length changed")
    for key, value in (("slot.question", spec["prompt"]), (prefix["id"], prefix["text"]),
                       (unit["id"], unit["text"]), (label["id"] + ".label", label["label"] + " cm")):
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

    intent = metadata["author_math"]
    sid = intent["slot_id"]
    label_id = next(key.removesuffix(".label") for key in slots if key.endswith(".label"))
    answer_id = answer["answer_key"][0]["slot_id"]
    source = text.replace("\r\n", "\n")
    header = source.split("\n---\n", 1)[0] + "\n---"
    tail = re.search(r"^## (?:검증 조건|작성자 메모)$", source, re.M)
    sections = [header, _body(slots["slot.question"]["content"]["text"], sid, intent["side"],
                              label_id, answer_id, int(answer["value"]))]
    if tail:
        sections.append(source[tail.start():])
    rebuilt = "\n\n".join(sections)
    if to_spec(rebuilt, pid, revision=revision) != spec:
        raise ValueError(f"MathMD {pid}: lossy round trip")
    return rebuilt


def base_revision(text):
    header = _yaml(text.replace("\r\n", "\n").split("\n---\n", 1)[0], "header")
    return header["base_revision"]


def approved_document(pid, revision, artifacts, previous=None):
    """Recover a square from structured values only. Retain local author sections."""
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
    intent = artifacts["semantic"]["metadata"]["author_math"]
    slots = {s["id"]: s for s in artifacts["layout"]["slots"]}
    labels = [key.removesuffix(".label") for key in slots if key.endswith(".label")]
    answer = artifacts["solvable"]["answer"]
    if len(labels) != 1 or len(answer.get("answer_key", [])) != 1:
        raise ValueError("Expected one dimension and one answer")
    body = _body(slots["slot.question"]["content"]["text"], intent["slot_id"], intent["side"],
                 labels[0], answer["answer_key"][0]["slot_id"], int(answer["value"]))
    text = "---\n" + yaml.safe_dump(header, allow_unicode=True, sort_keys=False) + "---\n\n" + body + suffix
    return from_artifacts(text, pid, artifacts, revision=str(revision))


def _body(prompt, sid, side, label_id, answer_id, correct):
    def block(tag, data):
        payload = yaml.safe_dump(data, sort_keys=False, allow_unicode=True)
        return f"```math-{tag}\n{payload}```"

    return "\n\n".join([
        "# 문제", prompt, "## 캔버스",
        block("component", dict(id=sid, type="square",
                                side=dict(value=side, unit="cm"),
                                layout=dict(align="center"))),
        block("component", dict(id=label_id, type="dimension_label", target=sid,
                                edge="bottom", value_from=sid + ".side")),
        "## 답 지문", "넓이: {{" + answer_id + "}} cm²", "## 답안",
        block("answer", dict(id=answer_id, type="number_input", correct=correct,
                             unit="cm²", scoring="numeric_equal")),
    ])


def example():
    header = '---\nmathmd_version: "0.1"\nid: "EXAMPLE"\nbase_revision: null\n---'
    return header + "\n\n" + _body("다음 정사각형의 넓이를 구하세요.", "shape_01", 5, "label_01", "answer_01", 25)
