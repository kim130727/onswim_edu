"""Immutable private editor payloads, addressed by both DB content digests."""

import base64
import json
import re

from . import object_storage as storage
from .repository import digest, encode


def key(artifacts_hash, dsl_hash):
    if not all(re.fullmatch("[0-9a-f]{64}", h) for h in (artifacts_hash, dsl_hash)):
        raise storage.StorageError("Invalid bank content digest")
    return f"bank/v1/{artifacts_hash}/{dsl_hash}.json"


def write(raw, dsl):
    path = key(digest(raw.encode()), digest(dsl))
    data = encode({"artifacts": raw, "dsl": base64.b64encode(dsl).decode("ascii")})
    storage.verified(storage.bucket("CONTENT"), path, data.encode())


def read(artifacts_hash, dsl_hash):
    path = key(artifacts_hash, dsl_hash)
    try:
        data = storage.bucket("CONTENT").get(path)
    except (OSError, storage.StorageError) as exc:
        if storage.mode() == "hybrid":
            return None
        if isinstance(exc, storage.StorageQuotaExceededError):
            raise
        raise storage.StorageError("Bank payload unavailable") from None
    try:
        obj = json.loads(data)
        raw = obj["artifacts"]
        dsl = base64.b64decode(obj["dsl"], validate=True)
        if digest(raw.encode()) != artifacts_hash or digest(dsl) != dsl_hash:
            raise ValueError
        return json.loads(raw), dsl
    except (KeyError, ValueError, TypeError, AttributeError):
        raise storage.StorageError("Corrupt bank payload") from None
