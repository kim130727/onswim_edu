from __future__ import annotations

import base64
from typing import Any
from urllib.parse import parse_qs, urlencode

AVATAR_URI_PREFIX = "avatar://v1"

INK = "#1E293B"
INK_SOFT = "#334155"
WHITE = "#FFFFFF"

SKIN_PALETTES: dict[str, tuple[str, str, str]] = {
    "porcelain": ("#FFF1E6", "#FDA4AF", "#F3D6C4"),
    "warm_peach": ("#FED7AA", "#FB7185", "#EAB683"),
    "golden_tan": ("#E7B17A", "#F43F5E", "#CE9358"),
    "olive_honey": ("#D4A373", "#E11D48", "#B88555"),
    "caramel": ("#A87146", "#BE123C", "#8B5833"),
    "espresso": ("#6C432B", "#9F1239", "#52301C"),
}

HAIR_COLOR_PALETTES: dict[str, str] = {
    "ink": "#1E293B",
    "espresso": "#3B1F14",
    "chestnut": "#6D3B1E",
    "blonde": "#EAB308",
    "ginger": "#EA580C",
    "slate": "#94A3B8",
    "navy": "#1E3A8A",
    "plum": "#6B21A8",
}

CLOTH_PALETTES: dict[str, tuple[str, str, str]] = {
    "indigo": ("#4F46E5", "#3730A3", "#E0E7FF"),
    "sky": ("#0EA5E9", "#0369A1", "#E0F2FE"),
    "rose": ("#EC4899", "#BE185D", "#FCE7F3"),
    "mint": ("#10B981", "#047857", "#D1FAE5"),
    "amber": ("#F59E0B", "#B45309", "#FEF3C7"),
    "violet": ("#8B5CF6", "#5B21B6", "#EDE9FE"),
    "coral": ("#F97316", "#C2410C", "#FFEDD5"),
    "charcoal": ("#334155", "#1E293B", "#E2E8F0"),
}

BACKDROP_PALETTES: dict[str, str] = {
    "none": "transparent",
    "cream": "#FEF9EE",
    "sky": "#EFF6FF",
    "mint": "#ECFDF5",
    "lavender": "#F5F3FF",
    "peach": "#FFF1F2",
}

VALID_FRAMING = {"head", "upper", "full"}
VALID_HAIR = {
    "dandy", "spiky", "parted", "curls", "afro", "buzz",
    "bob", "ponytail", "twintail", "wavy_long", "braids", "buns",
    "cap", "beanie", "hijab", "headband",
}
VALID_EYES = {"gentle", "sparkle", "smile", "wink", "thinking", "focus", "round", "sleepy"}
VALID_EYEBROWS = {"soft", "straight", "raised", "worried", "bold", "none"}
VALID_NOSE = {"curve", "dot", "round", "line", "none"}
VALID_MOUTH = {"smile", "grin", "talking", "curious", "smirk", "shy", "quiet"}
VALID_GLASSES = {"none", "round", "square", "sunglasses", "cat_eye"}
VALID_ACCESSORY = {"none", "freckles", "star_pin", "flower_clip", "ribbon", "headphones", "bandaid"}
VALID_POSE = {"thinking", "pencil", "pointing", "cheering", "waving", "standing"}

LEGACY_HAIR_MAP: dict[str, str] = {
    "boy_dandy": "dandy",
    "boy_spiky": "spiky",
    "boy_afro": "afro",
    "boy_wavy": "parted",
    "boy_curls": "curls",
    "boy_fade": "buzz",
    "boy_cap": "cap",
    "boy_beanie": "beanie",
    "girl_twintail": "twintail",
    "girl_braids": "braids",
    "girl_ponytail": "ponytail",
    "girl_wavy_long": "wavy_long",
    "girl_bob": "bob",
    "girl_curly_buns": "buns",
    "girl_headband": "headband",
    "girl_hijab": "hijab",
}

DEFAULT_AVATAR_FIELDS: dict[str, str] = {
    "framing": "upper",
    "skin": "warm_peach",
    "hair": "dandy",
    "hair_color": "chestnut",
    "eyes": "gentle",
    "eyebrows": "soft",
    "nose": "curve",
    "mouth": "smile",
    "glasses": "none",
    "accessory": "none",
    "pose": "thinking",
    "cloth_color": "indigo",
    "backdrop": "none",
}


def _resolve_skin_key(value: Any) -> str:
    raw = str(value or "").strip().lower()
    if raw in SKIN_PALETTES:
        return raw
    for key, (color, _, _) in SKIN_PALETTES.items():
        if color.lower() == raw:
            return key
    return DEFAULT_AVATAR_FIELDS["skin"]


def _resolve_hair_color_key(value: Any) -> str:
    raw = str(value or "").strip().lower()
    if raw in HAIR_COLOR_PALETTES:
        return raw
    for key, color in HAIR_COLOR_PALETTES.items():
        if color.lower() == raw:
            return key
    return DEFAULT_AVATAR_FIELDS["hair_color"]


def _resolve_cloth_key(value: Any) -> str:
    raw = str(value or "").strip().lower()
    if raw in CLOTH_PALETTES:
        return raw
    for key, (color, _, _) in CLOTH_PALETTES.items():
        if color.lower() == raw:
            return key
    return DEFAULT_AVATAR_FIELDS["cloth_color"]


def normalize_avatar_fields(raw: dict[str, Any] | None = None) -> dict[str, str]:
    data = raw or {}
    framing = str(data.get("framing") or DEFAULT_AVATAR_FIELDS["framing"])
    if framing not in VALID_FRAMING:
        framing = DEFAULT_AVATAR_FIELDS["framing"]

    hair_raw = str(data.get("hair") or DEFAULT_AVATAR_FIELDS["hair"])
    hair = LEGACY_HAIR_MAP.get(hair_raw, hair_raw)
    if hair not in VALID_HAIR:
        hair = DEFAULT_AVATAR_FIELDS["hair"]

    eyes = str(data.get("eyes") or DEFAULT_AVATAR_FIELDS["eyes"])
    if eyes not in VALID_EYES:
        eyes = DEFAULT_AVATAR_FIELDS["eyes"]

    eyebrows = str(data.get("eyebrows") or DEFAULT_AVATAR_FIELDS["eyebrows"])
    if eyebrows not in VALID_EYEBROWS:
        eyebrows = DEFAULT_AVATAR_FIELDS["eyebrows"]

    nose = str(data.get("nose") or DEFAULT_AVATAR_FIELDS["nose"])
    if nose not in VALID_NOSE:
        nose = DEFAULT_AVATAR_FIELDS["nose"]

    mouth = str(data.get("mouth") or DEFAULT_AVATAR_FIELDS["mouth"])
    if mouth not in VALID_MOUTH:
        mouth = DEFAULT_AVATAR_FIELDS["mouth"]

    glasses = str(data.get("glasses") or DEFAULT_AVATAR_FIELDS["glasses"])
    if glasses not in VALID_GLASSES:
        glasses = DEFAULT_AVATAR_FIELDS["glasses"]

    accessory = str(data.get("accessory") or DEFAULT_AVATAR_FIELDS["accessory"])
    if accessory not in VALID_ACCESSORY:
        accessory = DEFAULT_AVATAR_FIELDS["accessory"]

    pose = str(data.get("pose") or DEFAULT_AVATAR_FIELDS["pose"])
    if pose not in VALID_POSE:
        pose = DEFAULT_AVATAR_FIELDS["pose"]

    backdrop = str(data.get("backdrop") or DEFAULT_AVATAR_FIELDS["backdrop"])
    if backdrop not in BACKDROP_PALETTES:
        backdrop = DEFAULT_AVATAR_FIELDS["backdrop"]

    return {
        "framing": framing,
        "skin": _resolve_skin_key(data.get("skin") or data.get("skinTone")),
        "hair": hair,
        "hair_color": _resolve_hair_color_key(data.get("hair_color") or data.get("hairColor")),
        "eyes": eyes,
        "eyebrows": eyebrows,
        "nose": nose,
        "mouth": mouth,
        "glasses": glasses,
        "accessory": accessory,
        "pose": pose,
        "cloth_color": _resolve_cloth_key(data.get("cloth_color") or data.get("clothColor")),
        "backdrop": backdrop,
    }


def is_avatar_uri(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(AVATAR_URI_PREFIX)


def encode_avatar_uri(fields: dict[str, Any]) -> str:
    norm = normalize_avatar_fields(fields)
    pairs = [
        (key, norm[key])
        for key in DEFAULT_AVATAR_FIELDS
        if norm[key] != DEFAULT_AVATAR_FIELDS[key]
    ]
    if not pairs:
        return AVATAR_URI_PREFIX
    return f"{AVATAR_URI_PREFIX}?{urlencode(pairs)}"


def parse_avatar_uri(uri: str) -> dict[str, str]:
    if not is_avatar_uri(uri):
        return dict(DEFAULT_AVATAR_FIELDS)
    if "?" not in uri:
        return dict(DEFAULT_AVATAR_FIELDS)
    qs = uri.split("?", 1)[1]
    parsed = {k: v[-1] for k, v in parse_qs(qs, keep_blank_values=False).items() if v}
    return normalize_avatar_fields(parsed)


def _render_backdrop(backdrop: str, framing: str) -> str:
    color = BACKDROP_PALETTES.get(backdrop, "transparent")
    if color == "transparent":
        return ""
    if framing == "head":
        return f'<circle cx="120" cy="120" r="108" fill="{color}" stroke="#E2E8F0" stroke-width="2"/>'
    if framing == "upper":
        return f'<rect x="12" y="12" width="216" height="256" rx="28" fill="{color}" stroke="#E2E8F0" stroke-width="2"/>'
    return f'<rect x="12" y="12" width="216" height="336" rx="28" fill="{color}" stroke="#E2E8F0" stroke-width="2"/>'


def _render_hair_back(hair: str, hair_color: str) -> str:
    if hair == "afro":
        return f'<path d="M52,118 C40,94 46,60 72,44 C88,28 152,28 168,44 C194,60 200,94 188,118 C194,136 184,154 166,154 L74,154 C56,154 46,136 52,118 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    if hair == "bob":
        return f'<path d="M62,102 C56,128 56,154 68,168 C78,176 92,174 98,168 L142,168 C148,174 162,176 172,168 C184,154 184,128 178,102 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    if hair == "ponytail":
        return (
            f'<g><path d="M150,58 C182,50 204,76 198,114 C194,134 180,144 170,136 C176,118 176,94 160,80 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<ellipse cx="156" cy="68" rx="8" ry="6" fill="#F43F5E" stroke="{INK}" stroke-width="2.4"/></g>'
        )
    if hair == "twintail":
        return (
            f'<g><path d="M68,94 C44,96 32,126 40,162 C44,174 56,174 60,160 C62,140 66,120 74,108 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M172,94 C196,96 208,126 200,162 C196,174 184,174 180,160 C178,140 174,120 166,108 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<circle cx="67" cy="98" r="6" fill="#F59E0B" stroke="{INK}" stroke-width="2.4"/>'
            f'<circle cx="173" cy="98" r="6" fill="#F59E0B" stroke="{INK}" stroke-width="2.4"/></g>'
        )
    if hair == "wavy_long":
        return f'<path d="M62,92 C52,116 58,136 52,158 C48,176 58,194 74,196 L166,196 C182,194 192,176 188,158 C182,136 188,116 178,92 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    if hair == "braids":
        return (
            f'<g fill="{hair_color}" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round">'
            '<ellipse cx="64" cy="134" rx="10" ry="12"/><ellipse cx="62" cy="154" rx="9.5" ry="11"/><ellipse cx="63" cy="173" rx="8.5" ry="10"/><path d="M58,182 L63,198 L69,182 Z"/>'
            '<ellipse cx="176" cy="134" rx="10" ry="12"/><ellipse cx="178" cy="154" rx="9.5" ry="11"/><ellipse cx="177" cy="173" rx="8.5" ry="10"/><path d="M171,182 L177,198 L182,182 Z"/>'
            '<rect x="57" y="179" width="12" height="5" rx="2.5" fill="#EC4899"/><rect x="171" y="179" width="12" height="5" rx="2.5" fill="#EC4899"/></g>'
        )
    if hair == "buns":
        return (
            f'<g fill="{hair_color}" stroke="{INK}" stroke-width="3">'
            '<circle cx="66" cy="60" r="20"/><circle cx="174" cy="60" r="20"/>'
            '<path d="M58,52 C62,47 70,47 74,52" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" stroke-linecap="round"/>'
            '<path d="M166,52 C170,47 178,47 182,52" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="2.2" stroke-linecap="round"/></g>'
        )
    if hair == "hijab":
        return f'<path d="M56,110 C54,54 84,36 120,36 C156,36 186,54 184,110 C186,150 176,184 156,196 L84,196 C64,184 54,150 56,110 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    return ""


def _render_hair_front(hair: str, hair_color: str, cloth: str) -> str:
    sheen = '<path d="M88,62 C104,53 134,53 150,62" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="3" stroke-linecap="round"/>'
    if hair == "dandy":
        return f'<g><path d="M64,108 C62,62 86,42 120,42 C154,42 178,62 176,108 C170,88 158,82 146,82 C138,88 128,88 120,80 C110,89 96,89 88,82 C78,84 70,92 64,108 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{sheen}</g>'
    if hair == "spiky":
        return f'<g><path d="M64,106 C60,72 72,56 78,46 L94,54 L106,34 L122,49 L138,34 L148,54 L166,46 C172,58 180,74 176,106 C168,88 156,82 144,82 L134,74 L120,84 L106,74 L94,82 C82,82 72,88 64,106 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{sheen}</g>'
    if hair == "parted":
        return f'<g><path d="M64,110 C60,64 84,42 120,42 C156,42 180,64 176,110 C170,86 156,74 134,72 C122,84 102,88 84,84 C74,88 68,96 64,110 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/><path d="M134,72 C130,58 136,48 144,45" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>{sheen}</g>'
    if hair == "curls":
        return f'<g><path d="M64,108 C56,92 60,72 74,62 C78,46 98,38 118,44 C136,36 158,44 166,60 C180,70 184,90 176,108 C168,94 158,86 148,88 C140,78 128,78 120,86 C112,78 98,78 90,88 C80,86 70,94 64,108 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{sheen}</g>'
    if hair == "afro":
        return f'<path d="M72,96 C82,78 100,72 120,74 C140,72 158,78 168,96 C158,84 142,80 120,82 C98,80 82,84 72,96 Z" fill="{hair_color}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
    if hair == "buzz":
        return f'<path d="M68,100 C68,62 90,46 120,46 C150,46 172,62 172,100 C162,80 144,74 120,74 C96,74 78,80 68,100 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
    if hair in {"bob", "ponytail", "twintail", "wavy_long", "braids", "buns"}:
        return f'<g><path d="M64,112 C62,62 86,42 120,42 C154,42 178,62 176,112 C168,88 156,78 144,78 C134,88 126,86 120,76 C114,86 104,88 94,78 C82,78 72,88 64,112 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>{sheen}</g>'
    if hair == "headband":
        return (
            f'<g><path d="M64,110 C62,62 86,42 120,42 C154,42 178,62 176,110 C168,88 156,80 144,80 C134,86 126,86 120,78 C114,86 106,86 96,80 C84,80 72,88 64,110 Z" fill="{hair_color}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M66,86 C74,50 166,50 174,86 C164,62 76,62 66,86 Z" fill="{cloth}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/></g>'
        )
    if hair == "cap":
        return (
            f'<g><path d="M66,104 C66,88 74,80 86,78 L154,78 C166,80 174,88 174,104 C166,90 156,86 144,86 L96,86 C84,86 74,90 66,104 Z" fill="{hair_color}" stroke="{INK}" stroke-width="2.6"/>'
            f'<path d="M64,82 C66,46 90,34 120,34 C150,34 174,46 176,82 Z" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M58,82 C88,72 152,72 190,82 C194,84 192,90 184,90 L66,88 C58,88 55,84 58,82 Z" fill="{INK_SOFT}" stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"/>'
            f'<circle cx="120" cy="34" r="4" fill="{INK_SOFT}" stroke="{INK}" stroke-width="2"/></g>'
        )
    if hair == "beanie":
        return (
            f'<g><path d="M64,106 C66,92 76,86 88,86 L152,86 C164,86 174,92 176,106 C168,94 156,90 144,92 L96,92 C84,90 72,94 64,106 Z" fill="{hair_color}" stroke="{INK}" stroke-width="2.6"/>'
            f'<path d="M64,84 C66,44 90,32 120,32 C150,32 174,44 176,84 Z" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<rect x="60" y="72" width="120" height="18" rx="9" fill="{cloth}" stroke="{INK}" stroke-width="3"/>'
            f'<line x1="82" y1="73" x2="82" y2="89" stroke="{INK}" stroke-width="2" opacity="0.45"/>'
            f'<line x1="101" y1="73" x2="101" y2="89" stroke="{INK}" stroke-width="2" opacity="0.45"/>'
            f'<line x1="120" y1="73" x2="120" y2="89" stroke="{INK}" stroke-width="2" opacity="0.45"/>'
            f'<line x1="139" y1="73" x2="139" y2="89" stroke="{INK}" stroke-width="2" opacity="0.45"/>'
            f'<line x1="158" y1="73" x2="158" y2="89" stroke="{INK}" stroke-width="2" opacity="0.45"/>'
            f'<circle cx="120" cy="28" r="8" fill="{cloth}" stroke="{INK}" stroke-width="2.8"/></g>'
        )
    if hair == "hijab":
        return f'<path d="M68,120 C68,72 90,56 120,56 C150,56 172,72 172,120 C172,148 156,170 120,174 C84,170 68,148 68,120 Z" fill="none" stroke="{INK}" stroke-width="3"/>'
    return ""


def _render_eyes(eyes: str) -> str:
    if eyes == "gentle":
        return f'<g><ellipse cx="97" cy="116" rx="5.2" ry="6.2" fill="{INK}"/><ellipse cx="143" cy="116" rx="5.2" ry="6.2" fill="{INK}"/><circle cx="98.8" cy="113.8" r="1.8" fill="{WHITE}"/><circle cx="144.8" cy="113.8" r="1.8" fill="{WHITE}"/></g>'
    if eyes == "sparkle":
        return f'<g><circle cx="97" cy="116" r="7" fill="{INK}"/><circle cx="143" cy="116" r="7" fill="{INK}"/><circle cx="99.5" cy="113.2" r="2.6" fill="{WHITE}"/><circle cx="94.5" cy="118.4" r="1.2" fill="{WHITE}"/><circle cx="145.5" cy="113.2" r="2.6" fill="{WHITE}"/><circle cx="140.5" cy="118.4" r="1.2" fill="{WHITE}"/></g>'
    if eyes == "smile":
        return f'<g fill="none" stroke="{INK}" stroke-width="3.2" stroke-linecap="round"><path d="M89,118 C92,110 102,110 105,118"/><path d="M135,118 C138,110 148,110 151,118"/></g>'
    if eyes == "wink":
        return f'<g><ellipse cx="97" cy="116" rx="5.2" ry="6.2" fill="{INK}"/><circle cx="98.8" cy="113.8" r="1.8" fill="{WHITE}"/><path d="M135,117 C139,110 147,110 151,117" fill="none" stroke="{INK}" stroke-width="3.2" stroke-linecap="round"/></g>'
    if eyes == "thinking":
        return f'<g><ellipse cx="97" cy="116" rx="5.4" ry="5.8" fill="{WHITE}" stroke="{INK}" stroke-width="2.4"/><circle cx="99" cy="114.5" r="2.8" fill="{INK}"/><ellipse cx="143" cy="116" rx="5.4" ry="5.8" fill="{WHITE}" stroke="{INK}" stroke-width="2.4"/><circle cx="145" cy="114.5" r="2.8" fill="{INK}"/></g>'
    if eyes == "focus":
        return f'<g><path d="M90,113 L105,115" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"/><path d="M150,113 L135,115" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"/><circle cx="97.5" cy="117.5" r="4.5" fill="{INK}"/><circle cx="142.5" cy="117.5" r="4.5" fill="{INK}"/><circle cx="99" cy="116" r="1.4" fill="{WHITE}"/><circle cx="144" cy="116" r="1.4" fill="{WHITE}"/></g>'
    if eyes == "round":
        return f'<g><circle cx="97" cy="116" r="7.2" fill="{WHITE}" stroke="{INK}" stroke-width="2.6"/><circle cx="97" cy="116" r="3.6" fill="{INK}"/><circle cx="98.4" cy="114.6" r="1.2" fill="{WHITE}"/><circle cx="143" cy="116" r="7.2" fill="{WHITE}" stroke="{INK}" stroke-width="2.6"/><circle cx="143" cy="116" r="3.6" fill="{INK}"/><circle cx="144.4" cy="114.6" r="1.2" fill="{WHITE}"/></g>'
    if eyes == "sleepy":
        return f'<g fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"><path d="M89,115 C93,121 101,121 105,115"/><path d="M135,115 C139,121 147,121 151,115"/></g>'
    return ""


def _render_eyebrows(eyebrows: str) -> str:
    if eyebrows == "soft":
        return f'<g fill="none" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"><path d="M87,102 C92,98 101,98 106,101"/><path d="M134,101 C139,98 148,98 153,102"/></g>'
    if eyebrows == "straight":
        return f'<g fill="none" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"><line x1="87" y1="101" x2="106" y2="101"/><line x1="134" y1="101" x2="153" y2="101"/></g>'
    if eyebrows == "raised":
        return f'<g fill="none" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"><path d="M87,100 C92,94 101,94 106,99"/><path d="M134,101 C139,98 148,97 153,100"/></g>'
    if eyebrows == "worried":
        return f'<g fill="none" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"><path d="M87,103 C93,101 101,98 106,96"/><path d="M134,96 C139,98 147,101 153,103"/></g>'
    if eyebrows == "bold":
        return f'<g fill="none" stroke="{INK}" stroke-width="4.2" stroke-linecap="round"><path d="M86,102 C92,99 101,99 107,101"/><path d="M133,101 C139,99 148,99 154,102"/></g>'
    return ""


def _render_nose(nose: str) -> str:
    if nose == "curve":
        return f'<path d="M119,122 C122,126 122,130 118,131" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
    if nose == "dot":
        return f'<circle cx="120" cy="128" r="2.2" fill="{INK}"/>'
    if nose == "round":
        return f'<path d="M116,128 C118,132 122,132 124,128" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
    if nose == "line":
        return f'<path d="M120,119 L118,130 L123,130" fill="none" stroke="{INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>'
    return ""


def _render_mouth(mouth: str) -> str:
    if mouth == "smile":
        return f'<path d="M108,142 C114,149 126,149 132,142" fill="none" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"/>'
    if mouth == "grin":
        return f'<g><path d="M105,140 C109,153 131,153 135,140 Z" fill="{WHITE}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/></g>'
    if mouth == "talking":
        return f'<g><path d="M108,140 C110,153 130,153 132,140 Z" fill="#E11D48" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M114,149 C118,146 122,146 126,149" fill="#FB7185"/></g>'
    if mouth == "curious":
        return f'<ellipse cx="120" cy="145" rx="5.5" ry="6.5" fill="#E11D48" stroke="{INK}" stroke-width="2.6"/>'
    if mouth == "smirk":
        return f'<path d="M110,145 C118,146 126,144 132,139" fill="none" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"/>'
    if mouth == "shy":
        return f'<path d="M111,143 C114,147 118,147 120,144 C122,147 126,147 129,143" fill="none" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"/>'
    if mouth == "quiet":
        return f'<line x1="112" y1="144" x2="128" y2="144" stroke="{INK}" stroke-width="2.6" stroke-linecap="round"/>'
    return ""


def _render_glasses(glasses: str) -> str:
    if glasses == "round":
        return f'<g fill="rgba(255,255,255,0.22)" stroke="{INK}" stroke-width="2.8"><circle cx="96" cy="116" r="14.5"/><circle cx="144" cy="116" r="14.5"/><path d="M110.5,116 C115,113 125,113 129.5,116" fill="none"/><line x1="73" y1="114" x2="81.5" y2="115"/><line x1="158.5" y1="115" x2="167" y2="114"/></g>'
    if glasses == "square":
        return f'<g fill="rgba(255,255,255,0.18)" stroke="{INK}" stroke-width="3"><rect x="80" y="104" width="31" height="23" rx="5"/><rect x="129" y="104" width="31" height="23" rx="5"/><line x1="111" y1="114" x2="129" y2="114"/><line x1="72" y1="113" x2="80" y2="113"/><line x1="160" y1="113" x2="168" y2="113"/></g>'
    if glasses == "sunglasses":
        return f'<g stroke="{INK}" stroke-width="2.8" stroke-linejoin="round"><path d="M78,106 L112,106 L109,124 C108,128 103,130 95,130 C86,130 81,127 80,122 Z" fill="#0F172A"/><path d="M128,106 L162,106 L160,122 C159,127 154,130 145,130 C137,130 132,128 131,124 Z" fill="#0F172A"/><line x1="112" y1="111" x2="128" y2="111"/><line x1="85" y1="111" x2="94" y2="111" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/><line x1="135" y1="111" x2="144" y2="111" stroke="rgba(255,255,255,0.45)" stroke-width="2.2" stroke-linecap="round"/></g>'
    if glasses == "cat_eye":
        return '<g fill="rgba(255,255,255,0.18)" stroke="#BE185D" stroke-width="2.8" stroke-linejoin="round"><path d="M76,105 L112,109 L109,124 C107,128 96,129 88,127 C80,124 78,116 76,105 Z"/><path d="M164,105 L128,109 L131,124 C133,128 144,129 152,127 C160,124 162,116 164,105 Z"/><line x1="112" y1="113" x2="128" y2="113"/></g>'
    return ""


def _render_skin_accessory(accessory: str) -> str:
    if accessory == "freckles":
        return '<g fill="#9A5B3A" opacity="0.65"><circle cx="84" cy="131" r="1.5"/><circle cx="90" cy="134" r="1.5"/><circle cx="86" cy="137" r="1.4"/><circle cx="156" cy="131" r="1.5"/><circle cx="150" cy="134" r="1.5"/><circle cx="154" cy="137" r="1.4"/></g>'
    if accessory == "bandaid":
        return f'<g transform="translate(143,128) rotate(-14)"><rect x="0" y="0" width="18" height="8" rx="3" fill="#FDE68A" stroke="{INK}" stroke-width="1.8"/><line x1="6" y1="1" x2="6" y2="7" stroke="#D97706" stroke-width="1.2"/><line x1="12" y1="1" x2="12" y2="7" stroke="#D97706" stroke-width="1.2"/></g>'
    return ""


def _render_top_accessory(accessory: str) -> str:
    if accessory == "star_pin":
        return f'<polygon points="154,70 157,77 165,78 159,83 161,91 154,87 147,91 149,83 143,78 151,77" fill="#FACC15" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/>'
    if accessory == "flower_clip":
        return f'<g transform="translate(154,80)"><circle cx="0" cy="-7" r="5" fill="#F472B6" stroke="{INK}" stroke-width="2"/><circle cx="7" cy="-2" r="5" fill="#F472B6" stroke="{INK}" stroke-width="2"/><circle cx="4" cy="6" r="5" fill="#F472B6" stroke="{INK}" stroke-width="2"/><circle cx="-4" cy="6" r="5" fill="#F472B6" stroke="{INK}" stroke-width="2"/><circle cx="-7" cy="-2" r="5" fill="#F472B6" stroke="{INK}" stroke-width="2"/><circle cx="0" cy="0" r="4" fill="#FDE047" stroke="{INK}" stroke-width="1.8"/></g>'
    if accessory == "ribbon":
        return f'<g transform="translate(154,76) rotate(16)"><path d="M0,0 L-13,-7 C-16,-2 -16,4 -13,8 Z" fill="#FB7185" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/><path d="M0,0 L13,-7 C16,-2 16,4 13,8 Z" fill="#FB7185" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="0" cy="0" r="4" fill="#F43F5E" stroke="{INK}" stroke-width="2.2"/></g>'
    if accessory == "headphones":
        return f'<g><path d="M62,110 C60,52 86,34 120,34 C154,34 180,52 178,110" fill="none" stroke="{INK_SOFT}" stroke-width="7" stroke-linecap="round"/><path d="M62,110 C60,52 86,34 120,34 C154,34 180,52 178,110" fill="none" stroke="#38BDF8" stroke-width="3" stroke-linecap="round"/><rect x="53" y="102" width="14" height="30" rx="7" fill="#38BDF8" stroke="{INK}" stroke-width="2.6"/><rect x="173" y="102" width="14" height="30" rx="7" fill="#38BDF8" stroke="{INK}" stroke-width="2.6"/></g>'
    return ""


def _render_body_and_pose(
    pose: str,
    skin: str,
    cloth: str,
    cloth_shadow: str,
    cloth_accent: str,
    include_legs: bool,
) -> tuple[str, str]:
    legs = (
        f'<g><path d="M88,266 L84,328 C84,334 90,336 96,336 L108,336 C112,336 114,332 114,326 L116,266 Z" fill="#334155" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        f'<path d="M124,266 L126,326 C126,332 128,336 132,336 L144,336 C150,336 156,334 156,328 L152,266 Z" fill="#334155" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        f'<path d="M78,336 C78,328 90,326 108,326 C113,326 116,330 116,336 L116,344 C116,347 113,348 108,348 L82,348 C79,348 78,345 78,336 Z" fill="{WHITE}" stroke="{INK}" stroke-width="3"/>'
        f'<path d="M124,336 C124,330 127,326 132,326 C150,326 162,328 162,336 C162,345 161,348 158,348 L132,348 C127,348 124,347 124,344 Z" fill="{WHITE}" stroke="{INK}" stroke-width="3"/></g>'
        if include_legs
        else ""
    )
    torso = (
        f'<g><path d="M78,194 C86,182 104,178 120,178 C136,178 154,182 162,194 L168,268 C168,274 162,276 154,276 L86,276 C78,276 72,274 72,268 Z" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
        f'<path d="M104,179 L120,196 L136,179" fill="{cloth_accent}" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round"/>'
        f'<path d="M150,194 L158,272 L166,270 L161,196 Z" fill="{cloth_shadow}" opacity="0.35"/></g>'
    )
    arms_back = ""
    arms_front = ""
    if pose == "thinking":
        arms_back = f'<path d="M78,196 C58,206 56,232 76,242 L114,242 C122,242 124,230 114,228 L86,226" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
        arms_front = f'<g><path d="M160,196 C178,210 176,236 152,238 C142,238 134,216 134,178" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="131" cy="166" r="11" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M126,158 L124,148" stroke="{INK}" stroke-width="2.8" stroke-linecap="round"/></g>'
    elif pose == "pencil":
        arms_back = f'<g><path d="M78,196 C60,210 58,236 74,252" fill="none" stroke="{cloth}" stroke-width="20" stroke-linecap="round"/><path d="M78,196 C60,210 58,236 74,252" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/><circle cx="75" cy="254" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/></g>'
        arms_front = f'<g><path d="M162,196 C182,206 188,224 172,236" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><g transform="translate(174,218) rotate(-36)"><rect x="-4" y="-34" width="8" height="44" rx="2" fill="#FACC15" stroke="{INK}" stroke-width="2.4"/><polygon points="-4,-34 4,-34 0,-44" fill="#FDE68A" stroke="{INK}" stroke-width="2.2" stroke-linejoin="round"/><polygon points="-1.5,-40 1.5,-40 0,-44" fill="{INK}"/><rect x="-4" y="6" width="8" height="6" rx="1" fill="#FB7185" stroke="{INK}" stroke-width="2.2"/></g><circle cx="171" cy="233" r="10.5" fill="{skin}" stroke="{INK}" stroke-width="2.8"/></g>'
    elif pose == "pointing":
        arms_back = f'<g><path d="M78,196 C62,214 62,238 74,252" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linecap="round"/><circle cx="75" cy="252" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/></g>'
        arms_front = f'<g><path d="M160,196 C178,192 192,180 198,166" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M160,196 C178,192 192,180 198,166" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="201" cy="161" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M203,152 L208,136" stroke="{INK}" stroke-width="5.5" stroke-linecap="round"/><path d="M203,152 L208,136" stroke="{skin}" stroke-width="2.4" stroke-linecap="round"/></g>'
    elif pose == "cheering":
        arms_back = f'<g><path d="M78,196 C54,180 44,158 48,136" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M78,196 C54,180 44,158 48,136" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="48" cy="130" r="10.5" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M162,196 C186,180 196,158 192,136" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M162,196 C186,180 196,158 192,136" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="192" cy="130" r="10.5" fill="{skin}" stroke="{INK}" stroke-width="2.8"/></g>'
    elif pose == "waving":
        arms_back = f'<g><path d="M78,196 C62,214 62,238 74,252" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M78,196 C62,214 62,238 74,252" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="75" cy="254" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M162,196 C186,186 198,166 194,142" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M162,196 C186,186 198,166 194,142" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="193" cy="135" r="11" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M206,122 C210,126 211,132 209,138" fill="none" stroke="#94A3B8" stroke-width="2.4" stroke-linecap="round"/></g>'
    else:
        arms_back = f'<g><path d="M78,196 C62,216 62,240 72,254" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M78,196 C62,216 62,240 72,254" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="73" cy="256" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M162,196 C178,216 178,240 168,254" fill="none" stroke="{INK}" stroke-width="22" stroke-linecap="round"/><path d="M162,196 C178,216 178,240 168,254" fill="none" stroke="{cloth}" stroke-width="16" stroke-linecap="round"/><circle cx="167" cy="256" r="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/></g>'
    return f"{legs}{arms_back}{torso}", arms_front


def render_avatar_svg(raw_fields: dict[str, Any] | None = None) -> str:
    cfg = normalize_avatar_fields(raw_fields)
    skin, blush, skin_shadow = SKIN_PALETTES[cfg["skin"]]
    hair_color = HAIR_COLOR_PALETTES[cfg["hair_color"]]
    cloth, cloth_shadow, cloth_accent = CLOTH_PALETTES[cfg["cloth_color"]]

    framing = cfg["framing"]
    height = 240 if framing == "head" else 280 if framing == "upper" else 360
    head_shift_y = 12 if framing == "head" else 0

    backdrop = _render_backdrop(cfg["backdrop"], framing)
    if framing == "head":
        body_back = (
            f'<path d="M84,218 C92,196 106,190 120,190 C134,190 148,196 156,218 L160,238 L80,238 Z" fill="{cloth}" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>'
            f'<path d="M105,191 L120,206 L135,191" fill="{cloth_accent}" stroke="{INK}" stroke-width="2.4" stroke-linejoin="round"/>'
        )
        body_front = ""
    else:
        body_back, body_front = _render_body_and_pose(
            cfg["pose"], skin, cloth, cloth_shadow, cloth_accent, framing == "full"
        )

    neck = (
        f'<g><rect x="108" y="162" width="24" height="24" rx="10" fill="{skin}" stroke="{INK}" stroke-width="2.8"/>'
        f'<path d="M109,169 C116,174 124,174 131,169 L131,175 C124,180 116,180 109,175 Z" fill="{skin_shadow}" opacity="0.65"/></g>'
    )
    ears = (
        ""
        if cfg["hair"] == "hijab"
        else f'<g><circle cx="67" cy="122" r="11" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M64,119 C67,120 67,125 64,126" fill="none" stroke="{skin_shadow}" stroke-width="2" stroke-linecap="round"/><circle cx="173" cy="122" r="11" fill="{skin}" stroke="{INK}" stroke-width="2.8"/><path d="M176,119 C173,120 173,125 176,126" fill="none" stroke="{skin_shadow}" stroke-width="2" stroke-linecap="round"/></g>'
    )
    head = f'<path d="M68,116 C68,72 90,54 120,54 C150,54 172,72 172,116 C172,150 152,172 120,172 C88,172 68,150 68,116 Z" fill="{skin}" stroke="{INK}" stroke-width="3"/>'
    cheeks = f'<g fill="{blush}" opacity="0.34"><ellipse cx="86" cy="133" rx="9" ry="5.5"/><ellipse cx="154" cy="133" rx="9" ry="5.5"/></g>'

    inner = "".join(
        [
            _render_hair_back(cfg["hair"], hair_color),
            body_back,
            neck,
            ears,
            head,
            cheeks,
            _render_skin_accessory(cfg["accessory"]),
            _render_eyes(cfg["eyes"]),
            _render_eyebrows(cfg["eyebrows"]),
            _render_nose(cfg["nose"]),
            _render_mouth(cfg["mouth"]),
            _render_hair_front(cfg["hair"], hair_color, cloth),
            _render_glasses(cfg["glasses"]),
            _render_top_accessory(cfg["accessory"]),
            body_front,
        ]
    )
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 {height}" width="240" height="{height}">{backdrop}<g transform="translate(0,{head_shift_y})">{inner}</g></svg>'


def render_avatar_data_uri(raw_fields: dict[str, Any] | None = None) -> str:
    svg = render_avatar_svg(raw_fields)
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"
