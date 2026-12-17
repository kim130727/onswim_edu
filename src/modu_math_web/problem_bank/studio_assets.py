"""Local content-addressed files used by immutable Studio revisions."""

from .object_storage import bucket, mode, verified
from hashlib import sha256
from pathlib import Path
import re
from tempfile import TemporaryDirectory

_MAX_BYTES = 12 * 1024 * 1024
_CHUNK = 256 * 1024
_DIGEST = re.compile(r"[0-9a-f]{64}")


def _mime(header):
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
        return "image/webp"
    if header.startswith(b"RIFF") and header[8:12] == b"WAVE":
        return "audio/wav"
    if header.startswith(b"OggS"):
        return "audio/ogg"
    if header.startswith(b"ID3"):
        return "audio/mpeg"
    raise ValueError("Studio assets support PNG, JPEG, WebP, WAV, Ogg and tagged MP3 files.")


class StudioAssetStore:
    def __init__(self, root):
        self.root = Path(root).resolve()

    def _path(self, content_hash):
        if not isinstance(content_hash, str) or not _DIGEST.fullmatch(content_hash):
            raise ValueError("Invalid Studio asset hash.")
        path = self.root / content_hash[:2] / content_hash
        if path.is_symlink() or not path.resolve().is_relative_to(self.root):
            raise ValueError("Invalid Studio asset storage path.")
        return path

    def put(self, source):
        self.root.mkdir(parents=True, exist_ok=True)
        with TemporaryDirectory(prefix="pending-", dir=self.root) as directory:
            staged = Path(directory) / "asset"
            checksum = sha256()
            size = 0
            with staged.open("wb") as output:
                for data in iter(lambda: source.read(_CHUNK), b""):
                    size += len(data)
                    if size > _MAX_BYTES:
                        raise ValueError("Studio assets are limited to 12 MB.")
                    output.write(data)
                    checksum.update(data)
            with staged.open("rb") as incoming:
                content_type = _mime(incoming.read(16))
            metadata = {"sha256": checksum.hexdigest(), "bytes": size, "content_type": content_type}
            destination = self._path(metadata["sha256"])
            destination.parent.mkdir(parents=True, exist_ok=True)
            try:
                destination.hardlink_to(staged)
            except FileExistsError:
                self.verify(metadata)
            if mode() != "local":
                verified(bucket("CONTENT"), "studio/assets/" + metadata["sha256"], destination.read_bytes(), content_type)
            return metadata

    def verify(self, metadata):
        path = self._path(metadata["sha256"])
        if not path.exists() and mode() != "local":
            from .object_storage import LocalStorageAdapter, StorageError
            data = bucket("CONTENT").get("studio/assets/" + metadata["sha256"])
            if sha256(data).hexdigest() != metadata["sha256"]:
                raise StorageError("Corrupt Studio asset")
            LocalStorageAdapter(self.root).put(path.relative_to(self.root).as_posix(), data)
        checksum = sha256()
        with path.open("rb") as source:
            content_type = _mime(source.read(16))
            source.seek(0)
            for data in iter(lambda: source.read(_CHUNK), b""):
                checksum.update(data)
        if (
            path.stat().st_size != metadata["bytes"] or content_type != metadata["content_type"]
            or checksum.hexdigest() != metadata["sha256"]
        ):
            raise ValueError("Studio asset does not match its recorded hash.")
        return path
