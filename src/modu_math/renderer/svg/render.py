from __future__ import annotations

import base64
from functools import lru_cache
from html import escape
from io import BytesIO
import mimetypes
from pathlib import Path
import re
from typing import Any

from fontTools.ttLib import TTFont

from modu_math.layout.text_layout import wrap_text

from ...renderer.models.primitive import RenderElement, RenderGroup, RenderText, RendererAST

_POOR_STORY_FONT_PATH = Path(__file__).resolve().parents[1] / "assets" / "PoorStory-Regular.ttf"
_POOR_STORY_EXTERNAL_SRC = "https://fonts.gstatic.com/s/poorstory/v24/jizfREFUsnUct9P6cDfd4Ok.ttf"


def _poor_story_font_face_css(src: str) -> str:
    return f"""@font-face {{
  font-family: 'Poor Story';
  font-style: normal;
  font-weight: 400;
  font-display: swap;
  src: url('{src}') format('truetype');
}}"""


def _iter_text_content(elements: list[RenderElement]) -> str:
    chunks: list[str] = []
    for element in elements:
        if isinstance(element, RenderText):
            chunks.append(element.text)
        elif isinstance(element, RenderGroup):
            chunks.append(_iter_text_content(element.elements))
    return "".join(chunks)


@lru_cache(maxsize=256)
def _poor_story_subset_data_uri(text: str) -> str | None:
    if not _POOR_STORY_FONT_PATH.is_file():
        return None
    try:
        from fontTools import subset
    except Exception:
        return None

    options = subset.Options()
    options.name_IDs = ["*"]
    options.name_legacy = True
    options.name_languages = ["*"]

    font = subset.load_font(str(_POOR_STORY_FONT_PATH), options)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=text or " ")
    subsetter.subset(font)

    output = BytesIO()
    subset.save_font(font, output, options)
    encoded = base64.b64encode(output.getvalue()).decode("ascii")
    return f"data:font/ttf;base64,{encoded}"


def _svg_font_face_css(renderer_ast: RendererAST) -> str:
    text = _iter_text_content(renderer_ast.elements)
    unique_text = "".join(sorted(set(text)))
    src = _poor_story_subset_data_uri(unique_text)
    return _poor_story_font_face_css(src or _POOR_STORY_EXTERNAL_SRC)

def _float_str(value: float) -> str:
    ivalue = int(value)
    return str(ivalue) if value == ivalue else str(value)

def _attrs_to_str(attrs: dict[str, Any]) -> str:
    parts = []
    for key, value in attrs.items():
        if value is None:
            continue
        if key == "points" and isinstance(value, list):
            value = " ".join(
                f"{_float_str(float(point[0]))},{_float_str(float(point[1]))}"
                for point in value
            )
        if isinstance(value, (int, float)):
            value = _float_str(float(value))
        escaped = escape(str(value), quote=True).replace("\n", "&#10;").replace("\r", "&#13;").replace("\t", "&#9;")
        parts.append(f'{key}="{escaped}"')
    return " ".join(parts)

def _text_unit_width(ch: str, font_size: float) -> float:
    if ch.isspace():
        return font_size * 0.35
    code = ord(ch)
    if code < 128 or (0x00A0 <= code <= 0x02AF) or (0x0370 <= code <= 0x052F):
        return font_size * 0.58
    return font_size * 0.92

@lru_cache(maxsize=1)
def _poor_story_metrics() -> tuple[dict[int, str], dict[str, tuple[int, int]], int] | None:
    try:
        font = TTFont(_POOR_STORY_FONT_PATH)
    except Exception:
        return None
    cmap: dict[int, str] = {}
    for table in font["cmap"].tables:
        if table.isUnicode():
            cmap.update(table.cmap)
    return cmap, font["hmtx"].metrics, font["head"].unitsPerEm

def _text_width(text: str, font_size: float) -> float:
    metrics = _poor_story_metrics()
    if metrics:
        cmap, hmtx, units_per_em = metrics
        total = 0
        for ch in text:
            glyph_name = cmap.get(ord(ch))
            if glyph_name is None:
                return sum(_text_unit_width(ch, font_size) for ch in text)
            total += hmtx.get(glyph_name, (units_per_em, 0))[0]
        return total / units_per_em * font_size
    return sum(_text_unit_width(ch, font_size) for ch in text)

def _wrap_long_token(token: str, max_width: float, font_size: float) -> list[str]:
    lines: list[str] = []
    current = ""
    for ch in token:
        trial = current + ch
        if current and _text_width(trial, font_size) > max_width:
            lines.append(current)
            current = ch
        else:
            current = trial
    if current:
        lines.append(current)
    return lines or [token]

def _wrap_text(text: str, max_width: float | None, font_size: float) -> list[str]:
    return wrap_text(text, max_width, font_size)


def _svg_paint_order(element: RenderElement) -> int:
    if isinstance(element, RenderText):
        return 100
    if isinstance(element, RenderGroup):
        return 80
    if element.type == "image":
        return 0
    return 50

def _ordered_for_svg(elements: list[RenderElement]) -> list[RenderElement]:
    return [element for _, element in sorted(enumerate(elements), key=lambda item: (_svg_paint_order(item[1]), item[0]))]

def _hatch_pattern_id(color: str) -> str:
    safe = re.sub(r"[^0-9a-zA-Z]", "", color.strip()).lower() or "ink"
    return f"onswim-hatch-{safe}"


def _parse_hatch_color(fill: Any) -> str | None:
    if not isinstance(fill, str):
        return None
    stripped = fill.strip()
    if not stripped.lower().startswith("hatch:"):
        return None
    color = stripped[6:].strip()
    return color or "#1E293B"


def _collect_hatch_colors(elements: list[RenderElement], out: dict[str, str]) -> None:
    for el in elements:
        if isinstance(el, RenderGroup):
            _collect_hatch_colors(el.elements, out)
            continue
        color = _parse_hatch_color(el.attributes.get("fill") if isinstance(el.attributes, dict) else None)
        if color:
            out[_hatch_pattern_id(color)] = color


def _element_to_svg_lines(element: RenderElement, depth: int = 1) -> list[str]:
    indent = "  " * depth
    attrs = {"id": element.id, **element.attributes}
    hatch_color = _parse_hatch_color(attrs.get("fill"))
    if hatch_color:
        attrs["fill"] = f"url(#{_hatch_pattern_id(hatch_color)})"

    if isinstance(element, RenderText):
        attrs.setdefault("xml:space", "preserve")
        attrs.setdefault("style", "white-space: pre")
        if element.type == "text_box":
            raw_width = attrs.pop("width", attrs.get("data-box-width", None))
            raw_height = attrs.pop("height", attrs.get("data-box-height", None))
            box_width = float(raw_width) if isinstance(raw_width, (int, float)) else 0.0
            box_height = float(raw_height) if isinstance(raw_height, (int, float)) else 0.0
            x = float(attrs.get("x", 0))
            y = float(attrs.get("y", 0))
            font_size_raw = attrs.get("font-size", attrs.get("font_size", 26))
            font_size = float(font_size_raw) if isinstance(font_size_raw, (int, float)) else 26.0
            line_height_raw = attrs.get("data-line-height", 1.2)
            line_height = float(line_height_raw) if isinstance(line_height_raw, (int, float)) else 1.2
            line_step = font_size * line_height
            text_lines = _wrap_text(element.text, box_width if box_width > 0 else None, font_size)
            total_height = max(len(text_lines), 1) * line_step
            valign = str(attrs.pop("data-vertical-align", "top") or "top")
            align = str(attrs.pop("data-text-align", "left"))
            if align == "center":
                attrs["text-anchor"] = "middle"
                line_x = x + box_width / 2
            elif align == "right":
                attrs["text-anchor"] = "end"
                line_x = x + box_width
            else:
                attrs["text-anchor"] = "start"
                line_x = x
            if valign == "middle" and box_height > total_height:
                baseline_y = y + (box_height - total_height) / 2 + font_size
            elif valign == "bottom" and box_height > total_height:
                baseline_y = y + box_height - total_height + font_size
            else:
                baseline_y = y + font_size
            attrs["x"] = line_x
            attrs["y"] = baseline_y
            attrs_str = _attrs_to_str(attrs)
            if len(text_lines) <= 1:
                return [f'{indent}<text {attrs_str}>{escape(element.text)}</text>']
            attrs["data-raw-text"] = element.text
            attrs_str = _attrs_to_str(attrs)
            spans = []
            for i, line in enumerate(text_lines):
                line_y = baseline_y + i * line_step
                spans.append(f'<tspan x="{_float_str(line_x)}" y="{_float_str(line_y)}">{escape(line)}</tspan>')
            return [f'{indent}<text {attrs_str}>{"".join(spans)}</text>']

        font_size_raw = attrs.get("font-size", attrs.get("font_size", 26))
        font_size = float(font_size_raw) if isinstance(font_size_raw, (int, float)) else 26.0
        # Plain TextSlot is positioned text, not a text box. Keep SVG output in
        # Keep browser-editor previews stable by honoring only explicit newlines here; automatic
        # width-based wrapping belongs to text_box.
        text_lines = element.text.split("\n")
        attrs_str = _attrs_to_str(attrs)
        if len(text_lines) <= 1:
            return [f"{indent}<text {attrs_str}>{escape(element.text)}</text>"]

        attrs["data-raw-text"] = element.text
        attrs_str = _attrs_to_str(attrs)
        x = attrs.get("x", 0)
        spans = []
        for i, line in enumerate(text_lines):
            dy = "0" if i == 0 else "1.2em"
            spans.append(f'<tspan x="{_float_str(float(x))}" dy="{dy}">{escape(line)}</tspan>')
        return [f'{indent}<text {attrs_str}>{"".join(spans)}</text>']
    attrs_str = _attrs_to_str(attrs)
    if isinstance(element, RenderGroup):
        lines = [f"{indent}<g {attrs_str}>"] if attrs_str else [f"{indent}<g>"]
        for child in _ordered_for_svg(element.elements):
            lines.extend(_element_to_svg_lines(child, depth + 1))
        lines.append(f"{indent}</g>")
        return lines

    tag = "path" if element.type == "fill_path" else element.type
    if tag == "interactive_widget":
        wx = float(attrs.get("x", 0))
        wy = float(attrs.get("y", 0))
        ww = float(attrs.get("width", 320))
        wh = float(attrs.get("height", 220))
        wspec = element.widget if isinstance(getattr(element, "widget", None), dict) else {}
        wkind = str(wspec.get("kind") or "widget")
        cx = wx + ww / 2.0
        cy = wy + wh / 2.0
        return [
            f'{indent}<g id="{escape(element.id)}">',
            f'{indent}  <rect x="{_float_str(wx)}" y="{_float_str(wy)}" width="{_float_str(ww)}" height="{_float_str(wh)}" rx="12" fill="#F0FDF4" stroke="#0F766E" stroke-width="2" stroke-dasharray="6 4" />',
            f'{indent}  <text x="{_float_str(cx)}" y="{_float_str(cy)}" text-anchor="middle" dominant-baseline="middle" font-size="18" fill="#0F766E">{escape(wkind)}</text>',
            f"{indent}</g>",
        ]
    if tag == "image" and "href" in attrs and "xlink:href" not in attrs:
        attrs["xlink:href"] = attrs["href"]
        attrs_str = _attrs_to_str(attrs)
    if tag in {"rect", "circle", "line", "polygon", "path", "image"}:
        fill_val = str(attrs.get("fill", "")).strip().lower()
        stroke_val = str(attrs.get("stroke", "")).strip().lower()
        stroke_w = attrs.get("stroke-width", attrs.get("stroke_width", 1))
        if tag != "image" and fill_val == "none" and (stroke_val == "none" or stroke_val == "" or stroke_w == 0):
            return []
        return [f"{indent}<{tag} {attrs_str} />"]
    return [f"{indent}<!-- Unsupported element type: {escape(tag)} -->"]

def render_svg(renderer: RendererAST | dict[str, Any]) -> str:
    if isinstance(renderer, dict):
        renderer_ast = RendererAST.from_dict(renderer)
    else:
        renderer_ast = renderer

    width = _float_str(float(renderer_ast.view_box.width))
    height = _float_str(float(renderer_ast.view_box.height))
    hatch_colors: dict[str, str] = {}
    _collect_hatch_colors(renderer_ast.elements, hatch_colors)

    lines: list[str] = [
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
        f"<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"{width}\" height=\"{height}\" viewBox=\"0 0 {width} {height}\">",
        f"  <metadata><problem_id>{escape(renderer_ast.problem_id)}</problem_id></metadata>",
        "  <defs>",
        f"    <style>{_svg_font_face_css(renderer_ast)}</style>",
        *[
            f'    <pattern id="{escape(pid, quote=True)}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
            f'<line x1="0" y1="0" x2="0" y2="8" stroke="{escape(color, quote=True)}" stroke-width="1.6" stroke-opacity="0.65" />'
            f'</pattern>'
            for pid, color in hatch_colors.items()
        ],
        "  </defs>",
    ]
    
    if renderer_ast.view_box.background:
        lines.append(
            f"  <rect x=\"0\" y=\"0\" width=\"{width}\" height=\"{height}\" fill=\"{escape(renderer_ast.view_box.background, quote=True)}\" />"
        )

    for element in _ordered_for_svg(renderer_ast.elements):
        lines.extend(_element_to_svg_lines(element, depth=1))

    lines.append("</svg>")
    return "\n".join(lines) + "\n"


def inline_local_image_hrefs(svg: str, base_dir: Path) -> str:
    """Embed local image hrefs as data URIs so saved SVG files are standalone."""
    resolved_base = base_dir.resolve()
    cache: dict[str, str] = {}

    def data_uri_for(href: str) -> str | None:
        if (
            not href
            or href.startswith("#")
            or href.startswith("/")
            or href.startswith("data:")
            or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*:", href)
        ):
            return None
        if "/" in href or "\\" in href:
            return None
        if href in cache:
            return cache[href]
        image_path = (resolved_base / href).resolve()
        if image_path.parent != resolved_base or not image_path.is_file():
            return None
        mime = mimetypes.guess_type(image_path.name)[0] or "image/png"
        encoded = base64.b64encode(image_path.read_bytes()).decode("ascii")
        cache[href] = f"data:{mime};base64,{encoded}"
        return cache[href]

    def replace(match: re.Match[str]) -> str:
        attr = match.group("attr")
        quote = match.group("quote")
        href = match.group("href")
        embedded = data_uri_for(href)
        if embedded is None:
            return match.group(0)
        return f"{attr}={quote}{embedded}{quote}"

    return re.sub(
        r"(?P<attr>\b(?:href|xlink:href))=(?P<quote>['\"])(?P<href>.*?)(?P=quote)",
        replace,
        svg,
    )
