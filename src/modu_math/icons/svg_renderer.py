from __future__ import annotations

import base64
from html import escape
import re
from typing import Any
from urllib.parse import parse_qs, urlencode

ICON_URI_PREFIX = "icon://v1"

INK = "#1E293B"
GLASS = "#F8FAFC"
GLASS_EDGE = "#CBD5E1"

ICON_DEFAULT_COLORS: dict[str, str] = {
    "water_bottle": "#38BDF8",
    "milk_bottle": "#E0F2FE",
    "beaker": "#38BDF8",
    "measuring_cylinder": "#0EA5E9",
    "cup": "#38BDF8",
    "bowl": "#38BDF8",
    "shampoo_bottle": "#14B8A6",
    "shampoo_refill": "#2DD4BF",
    "thermos": "#F97316",
    "juice_bottle": "#8B5CF6",
    "pitcher": "#60A5FA",
    "bucket": "#3B82F6",
    "balance_scale": "#F59E0B",
    "spring_scale": "#10B981",
    "digital_scale": "#6366F1",
    "weight_block": "#475569",
    "cherry_box": "#E11D48",
    "meat_pack": "#DC2626",
    "sweet_potato": "#9333EA",
    "corn": "#FACC15",
    "potato": "#D97706",
    "watermelon": "#16A34A",
    "apple": "#EF4444",
    "notebook": "#3B82F6",
    "pencil_case": "#EC4899",
    "pencil": "#F59E0B",
    "backpack": "#6366F1",
    "truck": "#0EA5E9",
}

FILL_SUPPORTED_ICONS = {
    "water_bottle",
    "milk_bottle",
    "beaker",
    "measuring_cylinder",
    "cup",
    "bowl",
    "juice_bottle",
    "pitcher",
    "bucket",
}

TILT_SUPPORTED_ICONS = {"balance_scale"}


def is_icon_uri(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(ICON_URI_PREFIX)


def normalize_icon_fields(raw: dict[str, Any] | None = None) -> dict[str, Any]:
    data = raw or {}
    name = str(data.get("name") or "beaker").strip()
    if name not in ICON_DEFAULT_COLORS:
        name = "beaker"
    default_color = ICON_DEFAULT_COLORS[name]
    color_raw = str(data.get("color") or "").strip()
    color = color_raw if re.match(r"^#[0-9a-fA-F]{6}$", color_raw) else default_color
    label = str(data.get("label") or "").strip()[:20]
    fill_raw = data.get("fill_level", data.get("fillLevel"))
    if fill_raw is None:
        fill_level = 0.65 if name in FILL_SUPPORTED_ICONS else 0.0
    else:
        try:
            fill_level = max(0.0, min(1.0, round(float(fill_raw), 2)))
        except (TypeError, ValueError):
            fill_level = 0.65 if name in FILL_SUPPORTED_ICONS else 0.0
    tilt_raw = data.get("tilt", 0)
    try:
        t_val = int(tilt_raw)
    except (TypeError, ValueError):
        t_val = 0
    tilt = -1 if t_val < 0 else (1 if t_val > 0 else 0)
    return {
        "name": name,
        "color": color,
        "label": label,
        "fill_level": fill_level,
        "tilt": tilt,
    }


def encode_icon_uri(fields: dict[str, Any]) -> str:
    cfg = normalize_icon_fields(fields)
    name = cfg["name"]
    params: list[tuple[str, str]] = [("name", name)]
    if cfg["color"].lower() != ICON_DEFAULT_COLORS[name].lower():
        params.append(("color", cfg["color"]))
    if cfg["label"]:
        params.append(("label", cfg["label"]))
    if name in FILL_SUPPORTED_ICONS and cfg["fill_level"] != 0.65:
        params.append(("fill_level", str(cfg["fill_level"])))
    if name in TILT_SUPPORTED_ICONS and cfg["tilt"] != 0:
        params.append(("tilt", str(cfg["tilt"])))
    return f"{ICON_URI_PREFIX}?{urlencode(params)}"


def parse_icon_uri(uri: str) -> dict[str, Any]:
    if not is_icon_uri(uri) or "?" not in uri:
        return normalize_icon_fields({})
    qs = uri.split("?", 1)[1]
    parsed = {k: v[-1] for k, v in parse_qs(qs, keep_blank_values=False).items() if v}
    return normalize_icon_fields(parsed)


def _render_label_pill(label: str, y: int = 154) -> str:
    if not label:
        return ""
    w = min(144.0, max(46.0, len(label) * 11.0 + 20.0))
    x = (160.0 - w) / 2.0
    return (
        f'<g><rect x="{x:.1f}" y="{y - 16}" width="{w:.1f}" height="24" rx="12" fill="#FFFFFF" stroke="{INK}" stroke-width="2.2"/>'
        f'<text x="80" y="{y}" text-anchor="middle" font-family="\'Noto Sans KR\', sans-serif" font-size="13" font-weight="700" fill="{INK}">{escape(label)}</text></g>'
    )


def _render_artwork(cfg: dict[str, Any]) -> str:
    name: str = cfg["name"]
    color: str = cfg["color"]
    f: float = float(cfg["fill_level"])
    tilt: int = int(cfg["tilt"])

    if name == "water_bottle":
        liq_h = round(70 * f)
        liq_y = 128 - liq_h
        liq = (
            f'<path d="M53,{liq_y} Q80,{liq_y + 4} 107,{liq_y} L107,124 C107,129 103,131 98,131 L62,131 C57,131 53,129 53,124 Z" fill="{color}" opacity="0.72"/>'
            if liq_h > 0
            else ""
        )
        return f'<g><rect x="66" y="18" width="28" height="12" rx="4" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M68,30 L68,42 C54,48 50,58 50,70 L50,124 C50,131 55,134 62,134 L98,134 C105,134 110,131 110,124 L110,70 C110,58 106,48 92,42 L92,30 Z" fill="{GLASS}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<rect x="52" y="76" width="56" height="22" fill="#FFFFFF" opacity="0.88" stroke="{INK}" stroke-width="2"/><line x1="62" y1="87" x2="98" y2="87" stroke="{color}" stroke-width="3" stroke-linecap="round"/><path d="M60,58 L60,118" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" opacity="0.7"/></g>'
    if name == "milk_bottle":
        liq_h = round(68 * f)
        liq_y = 128 - liq_h
        liq = f'<rect x="55" y="{liq_y}" width="50" height="{liq_h}" rx="4" fill="{color}" opacity="0.85"/>' if liq_h > 0 else ""
        return f'<g><rect x="64" y="20" width="32" height="11" rx="4" fill="#3B82F6" stroke="{INK}" stroke-width="3"/><path d="M67,31 L67,46 L52,68 L52,126 C52,131 56,134 62,134 L98,134 C104,134 108,131 108,126 L108,68 L93,46 L93,31 Z" fill="#FFFFFF" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<rect x="55" y="78" width="50" height="24" fill="#EFF6FF" stroke="{INK}" stroke-width="2"/><text x="80" y="95" text-anchor="middle" font-family="\'Noto Sans KR\', sans-serif" font-size="13" font-weight="800" fill="#1D4ED8">MILK</text></g>'
    if name == "beaker":
        liq_h = round(78 * f)
        liq_y = 128 - liq_h
        liq = (
            f'<path d="M49,{liq_y} Q82,{liq_y + 5} 115,{liq_y} L115,124 C115,128 111,131 106,131 L58,131 C53,131 49,128 49,124 Z" fill="{color}" opacity="0.72"/>'
            if liq_h > 0
            else ""
        )
        return f'<g><path d="M36,34 L46,42 L46,124 C46,130 51,134 58,134 L106,134 C113,134 118,130 118,124 L118,34 Z" fill="{GLASS}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<g stroke="{INK}" stroke-width="2.2" stroke-linecap="round"><line x1="96" y1="54" x2="112" y2="54"/><line x1="102" y1="72" x2="112" y2="72"/><line x1="96" y1="90" x2="112" y2="90"/><line x1="102" y1="108" x2="112" y2="108"/></g><path d="M56,48 L56,120" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" opacity="0.75"/></g>'
    if name == "measuring_cylinder":
        liq_h = round(92 * f)
        liq_y = 122 - liq_h
        liq = f'<rect x="65" y="{liq_y}" width="30" height="{liq_h}" fill="{color}" opacity="0.75"/>' if liq_h > 0 else ""
        return f'<g><rect x="62" y="22" width="36" height="104" rx="4" fill="{GLASS}" stroke="{INK}" stroke-width="3"/>{liq}<rect x="46" y="124" width="68" height="10" rx="5" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="3"/><g stroke="{INK}" stroke-width="2" stroke-linecap="round"><line x1="84" y1="38" x2="94" y2="38"/><line x1="88" y1="52" x2="94" y2="52"/><line x1="84" y1="66" x2="94" y2="66"/><line x1="88" y1="80" x2="94" y2="80"/><line x1="84" y1="94" x2="94" y2="94"/><line x1="88" y1="108" x2="94" y2="108"/></g></g>'
    if name == "cup":
        liq_h = round(64 * f)
        liq_y = 126 - liq_h
        liq = (
            f'<path d="M52,{liq_y} Q80,{liq_y + 4} 108,{liq_y} L103,126 C102,129 99,131 94,131 L66,131 C61,131 58,129 57,126 Z" fill="{color}" opacity="0.72"/>'
            if liq_h > 0
            else ""
        )
        return f'<g><path d="M46,42 L54,126 C55,131 60,134 66,134 L94,134 C100,134 105,131 106,126 L114,42 Z" fill="{GLASS}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<ellipse cx="80" cy="42" rx="34" ry="7" fill="#FFFFFF" stroke="{INK}" stroke-width="2.8"/></g>'
    if name == "bowl":
        liq_h = round(36 * f)
        liq_y = 114 - liq_h
        liq = (
            f'<path d="M36,{liq_y} Q80,{liq_y + 6} 124,{liq_y} C118,108 102,120 80,120 C58,120 42,108 36,{liq_y} Z" fill="{color}" opacity="0.7"/>'
            if liq_h > 0
            else ""
        )
        return f'<g><path d="M26,64 C26,106 48,124 80,124 C112,124 134,106 134,64 Z" fill="#FFFFFF" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<ellipse cx="80" cy="64" rx="54" ry="11" fill="#F1F5F9" stroke="{INK}" stroke-width="3"/><rect x="60" y="122" width="40" height="10" rx="4" fill="#E2E8F0" stroke="{INK}" stroke-width="2.8"/></g>'
    if name == "shampoo_bottle":
        return f'<g><path d="M80,22 L106,22 L106,28 L86,28 L86,44 L74,44 L74,28 C74,24 76,22 80,22 Z" fill="#FFFFFF" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/><rect x="68" y="42" width="24" height="10" rx="3" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="2.8"/><rect x="48" y="52" width="64" height="82" rx="16" fill="{color}" stroke="{INK}" stroke-width="3"/><rect x="58" y="72" width="44" height="36" rx="8" fill="#FFFFFF" opacity="0.9" stroke="{INK}" stroke-width="2"/><circle cx="80" cy="86" r="7" fill="{color}" opacity="0.5"/><line x1="68" y1="100" x2="92" y2="100" stroke="{INK}" stroke-width="2.2" stroke-linecap="round"/></g>'
    if name == "shampoo_refill":
        return f'<g><path d="M98,26 L112,20 L118,30 L104,36 Z" fill="#FFFFFF" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/><path d="M48,38 L98,32 L114,48 L120,124 C120,131 114,134 106,134 L54,134 C46,134 40,131 40,124 L46,44 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><rect x="54" y="64" width="52" height="34" rx="8" fill="#FFFFFF" opacity="0.92" stroke="{INK}" stroke-width="2"/><text x="80" y="86" text-anchor="middle" font-family="\'Noto Sans KR\', sans-serif" font-size="13" font-weight="800" fill="{INK}">REFILL</text></g>'
    if name == "thermos":
        return f'<g><path d="M62,24 C62,18 68,16 80,16 C92,16 98,18 98,24 L98,42 L62,42 Z" fill="{INK}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><rect x="56" y="42" width="48" height="90" rx="12" fill="{color}" stroke="{INK}" stroke-width="3"/><rect x="56" y="54" width="48" height="10" fill="#FFFFFF" opacity="0.45"/><path d="M66,52 L66,122" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.4"/></g>'
    if name == "juice_bottle":
        liq_h = round(68 * f)
        liq_y = 128 - liq_h
        liq = (
            f'<path d="M51,{liq_y} Q80,{liq_y + 4} 109,{liq_y} L109,124 C109,129 104,131 98,131 L62,131 C56,131 51,129 51,124 Z" fill="{color}" opacity="0.82"/>'
            if liq_h > 0
            else ""
        )
        return f'<g><rect x="66" y="18" width="28" height="12" rx="4" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M68,30 L68,44 L48,66 L48,124 C48,131 54,134 62,134 L98,134 C106,134 112,131 112,124 L112,66 L92,44 L92,30 Z" fill="{GLASS}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<circle cx="80" cy="92" r="14" fill="#FFFFFF" opacity="0.9" stroke="{INK}" stroke-width="2"/><circle cx="76" cy="90" r="4" fill="{color}"/><circle cx="84" cy="90" r="4" fill="{color}"/><circle cx="80" cy="96" r="4" fill="{color}"/></g>'
    if name == "pitcher":
        liq_h = round(64 * f)
        liq_y = 126 - liq_h
        liq = f'<rect x="51" y="{liq_y}" width="58" height="{liq_h}" rx="4" fill="{color}" opacity="0.72"/>' if liq_h > 0 else ""
        return f'<g><path d="M110,54 C132,54 136,88 112,102" fill="none" stroke="{INK}" stroke-width="6" stroke-linecap="round"/><path d="M110,54 C132,54 136,88 112,102" fill="none" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/><path d="M34,42 L48,48 L48,124 C48,130 54,134 62,134 L100,134 C108,134 112,130 112,124 L112,42 Z" fill="{GLASS}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<rect x="44" y="34" width="72" height="10" rx="5" fill="{color}" stroke="{INK}" stroke-width="2.8"/></g>'
    if name == "bucket":
        liq_h = round(58 * f)
        liq_y = 126 - liq_h
        liq = f'<path d="M45,{liq_y} Q80,{liq_y + 5} 115,{liq_y} L108,126 L52,126 Z" fill="#FFFFFF" opacity="0.28"/>' if liq_h > 0 else ""
        return f'<g><path d="M40,56 C40,22 120,22 120,56" fill="none" stroke="{INK}" stroke-width="3.2" stroke-linecap="round"/><path d="M38,56 L50,126 C51,131 56,134 62,134 L98,134 C104,134 109,131 110,126 L122,56 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{liq}<ellipse cx="80" cy="56" rx="42" ry="9" fill="#DBEAFE" stroke="{INK}" stroke-width="3"/></g>'
    if name == "balance_scale":
        deg = tilt * 12
        return f'<g><path d="M52,134 L108,134 L100,120 L60,120 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><rect x="75" y="46" width="10" height="76" rx="4" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="3"/><g transform="rotate({deg} 80 54)"><line x1="28" y1="54" x2="132" y2="54" stroke="{INK}" stroke-width="4.5" stroke-linecap="round"/><line x1="34" y1="54" x2="24" y2="90" stroke="{INK}" stroke-width="2"/><line x1="34" y1="54" x2="44" y2="90" stroke="{INK}" stroke-width="2"/><path d="M18,90 L50,90 C48,100 20,100 18,90 Z" fill="{color}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/><line x1="126" y1="54" x2="116" y2="90" stroke="{INK}" stroke-width="2"/><line x1="126" y1="54" x2="136" y2="90" stroke="{INK}" stroke-width="2"/><path d="M110,90 L142,90 C140,100 112,100 110,90 Z" fill="{color}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/></g><circle cx="80" cy="54" r="7" fill="#FFFFFF" stroke="{INK}" stroke-width="3"/></g>'
    if name == "spring_scale":
        return f'<g><path d="M36,34 L124,34 L116,44 L44,44 Z" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><rect x="72" y="44" width="16" height="14" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="2.8"/><path d="M40,58 L120,58 L128,128 C128,132 124,134 118,134 L42,134 C36,134 32,132 32,128 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><circle cx="80" cy="96" r="28" fill="#FFFFFF" stroke="{INK}" stroke-width="3"/><line x1="80" y1="96" x2="96" y2="80" stroke="#EF4444" stroke-width="3" stroke-linecap="round"/><circle cx="80" cy="96" r="4" fill="{INK}"/></g>'
    if name == "digital_scale":
        return f'<g><rect x="28" y="44" width="104" height="16" rx="8" fill="{GLASS_EDGE}" stroke="{INK}" stroke-width="3"/><rect x="22" y="60" width="116" height="68" rx="14" fill="{color}" stroke="{INK}" stroke-width="3"/><rect x="40" y="76" width="80" height="34" rx="7" fill="#0F172A" stroke="{INK}" stroke-width="2.4"/><text x="80" y="99" text-anchor="middle" font-family="monospace" font-size="16" font-weight="700" fill="#34D399">0.0 g</text></g>'
    if name == "weight_block":
        return f'<g><circle cx="80" cy="34" r="12" fill="none" stroke="{INK}" stroke-width="4.5"/><path d="M50,48 L110,48 L122,124 C123,130 118,134 112,134 L48,134 C42,134 37,130 38,124 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><rect x="54" y="74" width="52" height="28" rx="6" fill="#FFFFFF" opacity="0.9" stroke="{INK}" stroke-width="2"/><text x="80" y="93" text-anchor="middle" font-family="\'Noto Sans KR\', sans-serif" font-size="14" font-weight="800" fill="{INK}">1 kg</text></g>'
    if name == "cherry_box":
        return f'<g><rect x="26" y="48" width="108" height="80" rx="12" fill="#FEF2F2" stroke="{INK}" stroke-width="3"/><rect x="26" y="48" width="108" height="22" rx="10" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M72,96 C74,80 82,76 86,74 C90,78 96,84 96,96" fill="none" stroke="#15803D" stroke-width="2.6" stroke-linecap="round"/><circle cx="68" cy="104" r="12" fill="{color}" stroke="{INK}" stroke-width="2.6"/><circle cx="94" cy="104" r="12" fill="{color}" stroke="{INK}" stroke-width="2.6"/><circle cx="64" cy="100" r="3" fill="#FFFFFF" opacity="0.65"/><circle cx="90" cy="100" r="3" fill="#FFFFFF" opacity="0.65"/></g>'
    if name == "meat_pack":
        return f'<g><rect x="22" y="42" width="116" height="84" rx="16" fill="#F8FAFC" stroke="{INK}" stroke-width="3"/><path d="M38,68 C44,54 78,52 104,58 C122,62 126,86 116,102 C104,116 58,118 42,106 C32,96 34,78 38,68 Z" fill="{color}" stroke="{INK}" stroke-width="2.8"/><path d="M52,72 C68,68 92,72 104,82 M48,90 C68,86 88,92 100,100" fill="none" stroke="#FECACA" stroke-width="3.2" stroke-linecap="round"/></g>'
    if name == "sweet_potato":
        return f'<g><path d="M30,104 C26,84 44,58 76,46 C106,36 128,44 132,62 C136,80 116,108 82,118 C52,126 34,120 30,104 Z" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M54,74 C70,66 94,62 110,64" fill="none" stroke="#E9D5FF" stroke-width="3" stroke-linecap="round" opacity="0.55"/><circle cx="62" cy="96" r="2.4" fill="{INK}" opacity="0.5"/><circle cx="96" cy="86" r="2.4" fill="{INK}" opacity="0.5"/></g>'
    if name == "corn":
        return f'<g><ellipse cx="80" cy="72" rx="22" ry="44" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M62,56 L98,56 M59,72 L101,72 M62,88 L98,88 M72,34 L72,106 M88,34 L88,106" stroke="#CA8A04" stroke-width="1.8"/><path d="M56,74 C44,96 52,124 80,130 C72,112 66,94 56,74 Z" fill="#22C55E" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/><path d="M104,74 C116,96 108,124 80,130 C88,112 94,94 104,74 Z" fill="#16A34A" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/></g>'
    if name == "potato":
        return f'<g><path d="M32,88 C30,62 56,44 86,46 C116,48 134,68 128,94 C122,118 94,126 64,122 C40,118 34,106 32,88 Z" fill="{color}" stroke="{INK}" stroke-width="3"/><circle cx="60" cy="74" r="3" fill="#92400E"/><circle cx="96" cy="68" r="2.5" fill="#92400E"/><circle cx="88" cy="100" r="3" fill="#92400E"/><circle cx="58" cy="100" r="2.2" fill="#92400E"/></g>'
    if name == "watermelon":
        return f'<g><circle cx="80" cy="82" r="46" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M58,42 C48,66 48,98 58,122 M80,36 C74,64 74,100 80,128 M102,42 C112,66 112,98 102,122" fill="none" stroke="#14532D" stroke-width="5" stroke-linecap="round"/><path d="M80,36 C82,26 90,22 96,24" fill="none" stroke="#15803D" stroke-width="3.2" stroke-linecap="round"/></g>'
    if name == "apple":
        return f'<g><path d="M80,46 C64,34 36,46 38,80 C40,112 62,130 80,124 C98,130 120,112 122,80 C124,46 96,34 80,46 Z" fill="{color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><path d="M80,46 C80,32 86,24 94,22" fill="none" stroke="#78350F" stroke-width="3.5" stroke-linecap="round"/><path d="M82,36 C96,26 108,32 104,44 C94,46 86,42 82,36 Z" fill="#22C55E" stroke="{INK}" stroke-width="2.4"/><path d="M54,64 C50,74 52,86 58,92" fill="none" stroke="#FFFFFF" stroke-width="3.5" stroke-linecap="round" opacity="0.55"/></g>'
    if name == "notebook":
        return f'<g><rect x="40" y="26" width="84" height="106" rx="10" fill="{color}" stroke="{INK}" stroke-width="3"/><rect x="40" y="26" width="16" height="106" rx="4" fill="#1E293B" opacity="0.22"/><rect x="64" y="46" width="46" height="28" rx="5" fill="#FFFFFF" stroke="{INK}" stroke-width="2.2"/><line x1="72" y1="57" x2="102" y2="57" stroke="{INK}" stroke-width="2.2" stroke-linecap="round"/><line x1="72" y1="65" x2="94" y2="65" stroke="{INK}" stroke-width="2.2" stroke-linecap="round"/></g>'
    if name == "pencil_case":
        return f'<g><rect x="24" y="54" width="112" height="56" rx="16" fill="{color}" stroke="{INK}" stroke-width="3"/><line x1="28" y1="74" x2="132" y2="74" stroke="{INK}" stroke-width="2.8" stroke-dasharray="6 4"/><circle cx="118" cy="74" r="6" fill="#FACC15" stroke="{INK}" stroke-width="2.4"/><rect x="44" y="84" width="48" height="12" rx="6" fill="#FFFFFF" opacity="0.85"/></g>'
    if name == "pencil":
        return f'<g transform="rotate(-38 80 80)"><rect x="68" y="34" width="24" height="86" rx="3" fill="{color}" stroke="{INK}" stroke-width="3"/><line x1="76" y1="34" x2="76" y2="120" stroke="{INK}" stroke-width="1.8" opacity="0.45"/><line x1="84" y1="34" x2="84" y2="120" stroke="{INK}" stroke-width="1.8" opacity="0.45"/><polygon points="68,120 92,120 80,144" fill="#FDE68A" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><polygon points="75,134 85,134 80,144" fill="{INK}"/><rect x="68" y="20" width="24" height="14" rx="4" fill="#FB7185" stroke="{INK}" stroke-width="3"/></g>'
    if name == "backpack":
        return f'<g><path d="M64,34 C64,20 96,20 96,34" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/><rect x="38" y="36" width="84" height="96" rx="22" fill="{color}" stroke="{INK}" stroke-width="3"/><rect x="50" y="76" width="60" height="42" rx="12" fill="#FFFFFF" opacity="0.88" stroke="{INK}" stroke-width="2.6"/><line x1="60" y1="90" x2="100" y2="90" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"/></g>'
    if name == "truck":
        return f'<g><rect x="18" y="46" width="76" height="58" rx="8" fill="{color}" stroke="{INK}" stroke-width="3"/><path d="M94,60 L124,60 L138,80 L138,104 L94,104 Z" fill="#FFFFFF" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><path d="M102,68 L120,68 L129,82 L102,82 Z" fill="#BAE6FD" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="44" cy="108" r="13" fill="#334155" stroke="{INK}" stroke-width="3"/><circle cx="44" cy="108" r="5" fill="#E2E8F0"/><circle cx="116" cy="108" r="13" fill="#334155" stroke="{INK}" stroke-width="3"/><circle cx="116" cy="108" r="5" fill="#E2E8F0"/></g>'
    return f'<circle cx="80" cy="80" r="44" fill="{color}" stroke="{INK}" stroke-width="3"/>'


def render_icon_svg(raw_fields: dict[str, Any] | None = None) -> str:
    cfg = normalize_icon_fields(raw_fields)
    height = 168 if cfg["label"] else 152
    art = _render_artwork(cfg)
    pill = _render_label_pill(cfg["label"], 154)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 {height}" width="160" height="{height}">{art}{pill}</svg>'


def render_icon_data_uri(raw_fields: dict[str, Any] | None = None) -> str:
    svg = render_icon_svg(raw_fields)
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"
