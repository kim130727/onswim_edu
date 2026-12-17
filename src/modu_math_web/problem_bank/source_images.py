"""Source problem image WebP conversion, bulk B2 upload, and immutable-cache retrieval."""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
import os
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from PIL import Image, ImageOps

from . import object_storage as storage

MAX_SOURCE_IMAGE_BYTES = 20 * 1024 * 1024
DEFAULT_MAX_DIMENSION = 2000
DEFAULT_THUMB_MAX_DIMENSION = 320
DEFAULT_LOSSLESS_SOFT_LIMIT_BYTES = 250 * 1024
DEFAULT_LOSSY_QUALITY = 91
DEFAULT_THUMB_QUALITY = 78

_HEX64 = re.compile(r"^[0-9a-f]{64}$")
_ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}


@dataclass(frozen=True)
class ConvertedSourceImage:
    original_hash: str
    image_hash: str
    image_key: str
    image_bytes: bytes
    thumbnail_hash: str
    thumbnail_key: str
    thumbnail_bytes: bytes
    width: int
    height: int
    compression_mode: str  # "lossless" | "lossy"

    @property
    def image_size(self) -> int:
        return len(self.image_bytes)

    @property
    def thumbnail_size(self) -> int:
        return len(self.thumbnail_bytes)


def source_image_key(digest_hex: str) -> str:
    if not _HEX64.fullmatch(digest_hex):
        raise ValueError("Invalid source image SHA-256 hash.")
    return f"source-images/{digest_hex[:2]}/{digest_hex}.webp"


def thumbnail_image_key(digest_hex: str) -> str:
    if not _HEX64.fullmatch(digest_hex):
        raise ValueError("Invalid thumbnail SHA-256 hash.")
    return f"thumbnails/{digest_hex[:2]}/{digest_hex}.webp"


def _encode_webp(img: Image.Image, *, lossless: bool, quality: int, method: int = 4) -> bytes:
    buf = BytesIO()
    if lossless:
        img.save(buf, format="WEBP", lossless=True, quality=80, method=method)
    else:
        img.save(buf, format="WEBP", lossless=False, quality=quality, method=method)
    return buf.getvalue()


def _normalize_mode(img: Image.Image) -> Image.Image:
    if img.mode in ("RGB", "RGBA"):
        return img
    if img.mode in ("LA", "PA") or (img.mode == "P" and "transparency" in img.info):
        return img.convert("RGBA")
    return img.convert("RGB")


def convert_source_image(
    raw_bytes: bytes,
    *,
    policy: str = "auto",
    max_dimension: int = DEFAULT_MAX_DIMENSION,
    thumb_max_dimension: int = DEFAULT_THUMB_MAX_DIMENSION,
    lossy_quality: int = DEFAULT_LOSSY_QUALITY,
    thumb_quality: int = DEFAULT_THUMB_QUALITY,
    lossless_soft_limit_bytes: int = DEFAULT_LOSSLESS_SOFT_LIMIT_BYTES,
) -> ConvertedSourceImage:
    """Convert PNG/JPEG/WebP source image into authoring WebP + list thumbnail WebP.

    policy:
      - "auto" (default): prefers WebP lossless to preserve sharp math digits/fractions;
        falls back to high-quality lossy (quality=91) only when lossless exceeds the
        soft limit (250KB) AND lossy saves at least 35% (typical for noisy scans/photos).
      - "lossless": always encode authoring image with WebP lossless.
      - "lossy": always encode authoring image with high-quality WebP lossy.
    """
    if not raw_bytes:
        raise ValueError("Empty image payload.")
    if len(raw_bytes) > MAX_SOURCE_IMAGE_BYTES:
        raise ValueError(f"Source image exceeds {MAX_SOURCE_IMAGE_BYTES // (1024 * 1024)} MB limit.")
    if policy not in {"auto", "lossless", "lossy"}:
        raise ValueError("Compression policy must be 'auto', 'lossless', or 'lossy'.")

    original_hash = sha256(raw_bytes).hexdigest()

    try:
        with Image.open(BytesIO(raw_bytes)) as opened:
            src_format = (opened.format or "").upper()
            if src_format not in _ALLOWED_FORMATS:
                raise ValueError("Only PNG, JPEG, and WebP source images are supported.")
            opened.load()
            img = ImageOps.exif_transpose(opened)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(f"Invalid image file: {exc}") from exc

    img = _normalize_mode(img)
    if max_dimension > 0 and max(img.width, img.height) > max_dimension:
        img = img.copy()
        img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

    if policy == "lossy":
        image_bytes = _encode_webp(img, lossless=False, quality=lossy_quality)
        compression_mode = "lossy"
    elif policy == "lossless":
        image_bytes = _encode_webp(img, lossless=True, quality=80)
        compression_mode = "lossless"
    else:
        lossless_bytes = _encode_webp(img, lossless=True, quality=80)
        if len(lossless_bytes) <= lossless_soft_limit_bytes:
            image_bytes = lossless_bytes
            compression_mode = "lossless"
        else:
            lossy_bytes = _encode_webp(img, lossless=False, quality=lossy_quality)
            if len(lossy_bytes) <= int(len(lossless_bytes) * 0.65):
                image_bytes = lossy_bytes
                compression_mode = "lossy"
            else:
                image_bytes = lossless_bytes
                compression_mode = "lossless"

    thumb = img.copy()
    if thumb_max_dimension > 0 and max(thumb.width, thumb.height) > thumb_max_dimension:
        thumb.thumbnail((thumb_max_dimension, thumb_max_dimension), Image.Resampling.LANCZOS)
    if thumb.mode == "RGBA":
        background = Image.new("RGB", thumb.size, (255, 255, 255))
        background.paste(thumb, mask=thumb.getchannel("A"))
        thumb = background
    thumb_bytes = _encode_webp(thumb, lossless=False, quality=thumb_quality)

    image_hash = sha256(image_bytes).hexdigest()
    thumb_hash = sha256(thumb_bytes).hexdigest()
    return ConvertedSourceImage(
        original_hash=original_hash,
        image_hash=image_hash,
        image_key=source_image_key(image_hash),
        image_bytes=image_bytes,
        thumbnail_hash=thumb_hash,
        thumbnail_key=thumbnail_image_key(thumb_hash),
        thumbnail_bytes=thumb_bytes,
        width=img.width,
        height=img.height,
        compression_mode=compression_mode,
    )


def _disk_cache_path(bucket_name: str, key: str) -> Path | None:
    if storage._B2_OBJECT_CACHE._limit() <= 0 or not bucket_name:
        return None
    base = (storage.root() / "cache" / bucket_name).resolve()
    candidate = (base / key).resolve()
    if not candidate.is_relative_to(base):
        return None
    return candidate


def _write_disk_cache(path: Path | None, data: bytes) -> None:
    if path is None:
        return
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            tmp.write(data)
        os.replace(tmp.name, path)
    except OSError:
        pass


def put_source_blob(key: str, data: bytes, *, mime: str = "image/webp") -> int:
    """Upload an immutable WebP blob without re-downloading it (0 Class B ops on B2).

    Returns the number of remote B2 API calls performed (0 for local/cache hit, 1 for S3 PUT).
    """
    checked_key = storage.checked(key)
    backend = storage.mode()
    if backend == "local":
        storage.LocalStorageAdapter(storage.root() / "CONTENT").put(checked_key, data, mime)
        return 0

    store = storage.bucket("CONTENT")
    if isinstance(store, storage.BackblazeB2StorageAdapter):
        disk_path = _disk_cache_path(store.bucket, checked_key)
        try:
            store.client.put_object(
                Bucket=store.bucket,
                Key=checked_key,
                Body=data,
                ContentType=mime,
            )
        except Exception as exc:
            if storage._is_b2_cap_exceeded(exc):
                raise storage.StorageQuotaExceededError(storage.b2_quota_exceeded_message()) from None
            raise storage.StorageError("Source image upload failed") from None
        storage._B2_OBJECT_CACHE.put(store.bucket, checked_key, data)
        _write_disk_cache(disk_path, data)
        if backend == "hybrid":
            storage.LocalStorageAdapter(storage.root() / "CONTENT").put(checked_key, data, mime)
        return 1

    store.put(checked_key, data, mime)
    return 1


def read_source_blob(kind: str, digest_hex: str) -> bytes:
    """Read an immutable WebP blob by kind ('source' | 'thumb') and SHA-256 digest."""
    if kind == "source":
        key = source_image_key(digest_hex)
    elif kind == "thumb":
        key = thumbnail_image_key(digest_hex)
    else:
        raise ValueError("Blob kind must be 'source' or 'thumb'.")

    backend = storage.mode()
    if backend == "local":
        data = storage.LocalStorageAdapter(storage.root() / "CONTENT").get(key)
    else:
        bucket_name = os.getenv("B2_CONTENT_BUCKET", "").strip()
        cached = storage._B2_OBJECT_CACHE.get(bucket_name, key) if bucket_name else None
        if cached is not None:
            data = cached
        else:
            disk_path = _disk_cache_path(bucket_name, key) if bucket_name else None
            if disk_path is not None and disk_path.is_file():
                data = disk_path.read_bytes()
                if bucket_name:
                    storage._B2_OBJECT_CACHE.put(bucket_name, key, data)
            else:
                store = storage.bucket("CONTENT")
                try:
                    data = store.get(key)
                except (FileNotFoundError, storage.StorageError):
                    if backend == "hybrid":
                        data = storage.LocalStorageAdapter(storage.root() / "CONTENT").get(key)
                    else:
                        raise
                else:
                    if isinstance(store, storage.BackblazeB2StorageAdapter):
                        _write_disk_cache(_disk_cache_path(store.bucket, key), data)

    if sha256(data).hexdigest() != digest_hex:
        raise storage.StorageError("Corrupt source image blob.")
    return data
