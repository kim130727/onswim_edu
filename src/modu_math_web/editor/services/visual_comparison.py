"""Read-only PNG diagnostics and advisory comparison against a local SVG preview."""
from io import BytesIO
from pathlib import Path
import re
import subprocess
from xml.etree import ElementTree

from PIL import Image, ImageChops, ImageStat

EDITOR = Path(__file__).resolve().parents[2] / "editor_next"
RASTERIZE = """
const {loadImage, createCanvas, GlobalFonts} = require('@napi-rs/canvas');
GlobalFonts.registerFromPath('../../modu_math/renderer/assets/PoorStory-Regular.ttf', 'Poor Story');
const input = require('node:fs').readFileSync(0);
const svgText = input.toString('utf8');
loadImage(input).then(async img => {
  const canvas = createCanvas(img.width, img.height);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  for (const tag of svgText.match(/<image\\b[^>]*>/gi) || []) {
    const get = (k) => (tag.match(new RegExp(k + '="([^"]+)"')) || [])[1];
    const href = get('href') || get('xlink:href');
    if (href && href.startsWith('data:image/')) {
      const sub = await loadImage(Buffer.from(href.split(',')[1], 'base64'));
      ctx.drawImage(sub, Number(get('x') || 0), Number(get('y') || 0), Number(get('width') || sub.width), Number(get('height') || sub.height));
    }
  }
  process.stdout.write(canvas.toBuffer('image/png'));
}).catch(() => process.exit(1));
"""


def _read_png(path):
    with Image.open(path, formats=["PNG"]) as image:
        if image.width * image.height > 24_000_000:
            raise ValueError("Image exceeds 24 megapixels")
        image.load()
        if "A" in image.getbands() or "transparency" in image.info:
            rgba = image.convert("RGBA")
            image = Image.alpha_composite(Image.new("RGBA", image.size, "white"), rgba)
        return image.convert("L")


def inspect_source(path):
    try:
        image = _read_png(path)
        low, high = image.getextrema()
        return {"status": "BLANK" if low == high else "READABLE", "size": image.size}
    except (OSError, ValueError, Image.DecompressionBombError) as exc:
        return {"status": "ERROR", "message": str(exc)[:200]}


def _ink(image):
    # Keep aspect ratio and remove peripheral whitespace before comparing blocks.
    mask = ImageChops.invert(image)
    bounds = mask.point(lambda pixel: 255 if pixel > 32 else 0).getbbox()
    if bounds is None:
        return None
    crop = mask.crop(bounds)
    scale = 128 / max(crop.size)
    w, h = (max(1, round(v * scale)) for v in crop.size)
    normalized = Image.new("L", (128, 128))
    normalized.paste(crop.resize((w, h), Image.Resampling.BOX), ((128-w)//2, (128-h)//2))
    return normalized.resize((32, 32), Image.Resampling.BOX)


def compare_preview(source: Path, svg: str, *, preview_png: BytesIO | None = None):
    """MATCH is similarity of ink distributions only, never content approval."""
    if not source.is_file() or not svg:
        return {"status": "NOT_CHECKED", "message": "Missing PNG or SVG"}
    try:
        original = _read_png(source)
        # Use the bundled font rather than resolving font URLs from a saved preview.
        svg = re.sub(r"<style>\s*@font-face\s*\{[^{}<]*\}\s*</style>", "", svg)
        # The SVG rasterizer cannot resolve a quoted CSS fallback list for Hangul.
        if re.search("[가-힣]", svg):
            svg = re.sub(r'font-family="[^"]*"', 'font-family="Poor Story"', svg)
        if len(svg) > 4_000_000 or re.search(
            r"<!|<\s*(?:[\w.-]+:)?(?:script|foreignObject|style)\b|@import|url\(", svg, re.I
        ):
            return {"status": "NOT_CHECKED", "message": "Unsupported SVG resources"}
        for href_match in re.finditer(r'(?:xlink:)?href\s*=\s*["\']([^"\']+)["\']', svg, re.I):
            if not re.match(r"^data:image/(?:png|webp);base64,[A-Za-z0-9+/=\s]+$", href_match.group(1)):
                return {"status": "NOT_CHECKED", "message": "Unsupported SVG href"}
        root = ElementTree.fromstring(svg)
        for attr in ("width", "height"):
            raw = root.get(attr, "").removesuffix("px")
            if not re.fullmatch(r"\d+(?:\.\d+)?", raw) or not 0 < float(raw) <= 4096:
                return {"status": "NOT_CHECKED", "message": "Unsupported SVG dimensions"}
        raster = subprocess.run(
            ["node", "-e", RASTERIZE], input=svg.encode("utf-8"), cwd=EDITOR,
            capture_output=True, timeout=8, check=True,
        )
        preview = _read_png(BytesIO(raster.stdout))
        if preview_png is not None:
            preview_png.write(raster.stdout)
        a, b = _ink(original), _ink(preview)
        if a is None or b is None:
            return {"status": "REVIEW", "message": "No visible content in source or preview"}
        delta = ImageStat.Stat(ImageChops.difference(a, b)).sum[0]
        total = ImageStat.Stat(a).sum[0] + ImageStat.Stat(b).sum[0]
        difference = delta / max(total, 1)
        return {"status": "MATCH" if total and difference <= 0.10 else "REVIEW",
                "ink_difference": round(difference, 4), "source_size": list(original.size),
                "preview_size": list(preview.size)}
    except (OSError, ValueError, ElementTree.ParseError, subprocess.SubprocessError,
            Image.DecompressionBombError) as exc:
        return {"status": "ERROR", "message": type(exc).__name__}
