"""Open Peeps semantic avatar URIs (avatar://peeps?...) and ink-line illustration assets (illus://...)."""
from __future__ import annotations

import base64
import hashlib
import json
import subprocess
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode

AVATAR_PEEPS_PREFIX = "avatar://peeps"
ILLUS_URI_PREFIX = "illus://"

DEFAULT_PEEPS_FIELDS: dict[str, str] = {
    "seed": "student",
    "head": "",
    "face": "smile",
    "accessories": "none",
    "clothingColor": "ffffff",
    "skinColor": "ffffff",
    "flip": "",
}

ALLOWED_HEADS: tuple[str, ...] = (
    "short1", "short2", "short3", "short4", "short5",
    "bangs", "bangs2", "bun", "bun2", "buns",
    "long", "longBangs", "longCurly",
    "medium1", "medium2", "medium3", "mediumBangs", "mediumBangs2", "mediumStraight",
    "hatBeanie", "hatHip", "pomp", "afro", "hijab",
)

ALLOWED_FACES: tuple[str, ...] = (
    "smile", "smileBig", "smileLOL", "smileTeethGap", "cute", "calm",
    "cheeky", "explaining", "awe", "driven", "eatingHappy", "lovingGrin1",
    "serious", "concerned", "eyesClosed", "blank",
)

ALLOWED_ACCESSORIES: tuple[str, ...] = (
    "none", "glasses", "glasses2", "glasses3", "glasses4", "glasses5",
    "sunglasses", "sunglasses2",
)

GIRL_DEFAULT_HEADS: tuple[str, ...] = ("bangs", "bangs2", "bun", "buns", "long", "longBangs", "mediumBangs", "mediumStraight")
BOY_DEFAULT_HEADS: tuple[str, ...] = ("short1", "short2", "short3", "short4", "short5", "medium1", "medium2", "hatBeanie")

_ILLUS_DIR = Path(__file__).resolve().parents[2] / "modu_math_web" / "editor_next" / "public" / "illustrations"
_MANIFEST_CACHE: dict[str, Any] | None = None


def is_peeps_uri(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(AVATAR_PEEPS_PREFIX)


def is_illustration_uri(value: Any) -> bool:
    return isinstance(value, str) and value.startswith(ILLUS_URI_PREFIX)


def normalize_peeps_fields(raw: dict[str, Any] | None = None) -> dict[str, str]:
    data = raw or {}
    seed = str(data.get("seed") or DEFAULT_PEEPS_FIELDS["seed"]).strip() or "student"
    head = str(data.get("head") or "").strip()
    if head and head not in ALLOWED_HEADS:
        head = ""
    face = str(data.get("face") or DEFAULT_PEEPS_FIELDS["face"]).strip()
    if face not in ALLOWED_FACES:
        face = DEFAULT_PEEPS_FIELDS["face"]
    accessories = str(data.get("accessories") or DEFAULT_PEEPS_FIELDS["accessories"]).strip()
    if accessories not in ALLOWED_ACCESSORIES:
        accessories = "none"
    clothing = str(data.get("clothingColor") or data.get("clothing") or DEFAULT_PEEPS_FIELDS["clothingColor"]).strip().lstrip("#")
    skin = str(data.get("skinColor") or data.get("skin") or DEFAULT_PEEPS_FIELDS["skinColor"]).strip().lstrip("#")
    flip = "1" if str(data.get("flip") or "").strip().lower() in {"1", "true", "yes"} else ""
    return {
        "seed": seed,
        "head": head,
        "face": face,
        "accessories": accessories,
        "clothingColor": clothing or "ffffff",
        "skinColor": skin or "ffffff",
        "flip": flip,
    }


def encode_peeps_uri(raw: dict[str, Any] | None = None) -> str:
    norm = normalize_peeps_fields(raw)
    params: list[tuple[str, str]] = [("seed", norm["seed"])]
    for key in ("head", "face", "accessories", "clothingColor", "skinColor", "flip"):
        val = norm[key]
        if val and val != DEFAULT_PEEPS_FIELDS[key]:
            params.append((key, val))
    return f"{AVATAR_PEEPS_PREFIX}?{urlencode(params)}"


def parse_peeps_uri(uri: str) -> dict[str, str]:
    if not is_peeps_uri(uri):
        return normalize_peeps_fields({})
    _, _, query = uri.partition("?")
    if not query:
        return normalize_peeps_fields({})
    parsed = dict(parse_qsl(query, keep_blank_values=False))
    return normalize_peeps_fields(parsed)


def render_peeps_svg(raw: dict[str, Any] | None = None) -> str:
    cfg = normalize_peeps_fields(raw)
    payload = json.dumps(cfg, sort_keys=True, ensure_ascii=False)
    digest = hashlib.sha256(payload.encode("utf-8")).hexdigest()[:16]
    repo_root = Path(__file__).resolve().parents[3]
    cache_dir = repo_root / ".modu-cache" / "openpeeps-avatars"
    cache_file = cache_dir / f"{digest}.svg"
    if cache_file.is_file():
        cached = cache_file.read_text(encoding="utf-8")
        if cached.lstrip().startswith("<svg"):
            return cached

    editor_dir = repo_root / "src" / "modu_math_web" / "editor_next"
    script = editor_dir / "scripts" / "render-openpeeps-avatar.mjs"
    proc = subprocess.run(
        ["node", str(script)],
        input=payload.encode("utf-8"),
        cwd=editor_dir,
        capture_output=True,
        check=True,
        timeout=20,
    )
    svg = proc.stdout.decode("utf-8").strip()
    if not svg.startswith("<svg"):
        raise RuntimeError(f"Open Peeps renderer returned invalid SVG: {svg[:120]}")
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(svg, encoding="utf-8")
    return svg


def render_peeps_data_uri(raw: dict[str, Any] | None = None) -> str:
    svg = render_peeps_svg(raw)
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def load_illustration_manifest() -> dict[str, dict[str, Any]]:
    global _MANIFEST_CACHE
    if _MANIFEST_CACHE is None:
        manifest_path = _ILLUS_DIR / "manifest.json"
        if manifest_path.is_file():
            _MANIFEST_CACHE = json.loads(manifest_path.read_text(encoding="utf-8"))
        else:
            _MANIFEST_CACHE = {}
    return _MANIFEST_CACHE


def resolve_illustration(asset_or_uri: str) -> dict[str, Any] | None:
    manifest = load_illustration_manifest()
    raw = str(asset_or_uri or "").strip()
    if not raw:
        return None
    if raw.startswith(ILLUS_URI_PREFIX):
        key = raw[len(ILLUS_URI_PREFIX):].strip("/")
        slug = key.split("/")[-1]
        if slug in manifest:
            return manifest[slug]
    if raw in manifest:
        return manifest[raw]
    lower = raw.lower()
    for entry in manifest.values():
        tags = [str(t).lower() for t in entry.get("tags") or []]
        if lower in tags or any(lower in t or t in lower for t in tags):
            return entry
    return None


def render_illustration_data_uri(asset_or_uri: str) -> str:
    entry = resolve_illustration(asset_or_uri)
    if not entry:
        raise ValueError(f"Unknown illustration asset: {asset_or_uri!r}")
    file_path = _ILLUS_DIR / str(entry["file"])
    data = file_path.read_bytes()
    ext = file_path.suffix.lstrip(".").lower()
    mime = "image/svg+xml" if ext == "svg" else f"image/{ext}"
    return f"data:{mime};base64,{base64.b64encode(data).decode('ascii')}"
