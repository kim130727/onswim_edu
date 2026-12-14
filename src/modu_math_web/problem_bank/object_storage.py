"""Private, immutable object storage. Credentials never leave the server."""

import base64
from collections import OrderedDict
from datetime import datetime, timedelta, timezone
import json
import os
import re
import sqlite3
import threading
import time
import urllib.error
import urllib.request
from contextlib import closing
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Protocol

from .repository import digest, encode


class ContentStorage(Protocol):
    def get(self, key: str) -> bytes: ...
    def put(self, key: str, data: bytes, mime: str = "application/json") -> None: ...
    def exists(self, key: str) -> bool: ...
    def list_objects(self, prefix: str = "") -> list[str]: ...
    def delete(self, key: str) -> None: ...


class StorageError(RuntimeError):
    pass


class StorageQuotaExceededError(StorageError):
    pass


_KST = timezone(timedelta(hours=9))


def b2_quota_exceeded_message(now: datetime | None = None) -> str:
    current_utc = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    next_reset_utc = (current_utc + timedelta(days=1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    remaining_seconds = max(0, int((next_reset_utc - current_utc).total_seconds()))
    current_kst = current_utc.astimezone(_KST)
    next_reset_kst = next_reset_utc.astimezone(_KST)
    day_label = "오늘" if next_reset_kst.date() == current_kst.date() else "내일"
    hours, rem = divmod(remaining_seconds, 3600)
    minutes = rem // 60
    if hours and minutes:
        remaining = f"{hours}시간 {minutes}분"
    elif hours:
        remaining = f"{hours}시간"
    elif minutes:
        remaining = f"{minutes}분"
    else:
        remaining = "1분 미만"
    return (
        f"B2 한도를 모두 소진했습니다. {day_label} 오전 9시(UTC 00:00)까지 "
        f"기다려 주세요. ({remaining} 남음)"
    )


def _is_b2_cap_exceeded(exc: BaseException) -> bool:
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        error = response.get("Error") or {}
        code = str(error.get("Code", "")).lower()
        message = str(error.get("Message", "")).lower()
        if "cap_exceeded" in code:
            return True
        if "cap exceeded" in message and (
            code in ("accessdenied", "403", "")
            or any(
                token in message
                for token in ("bandwidth", "transaction", "storage", "caps & alerts")
            )
        ):
            return True
    if isinstance(exc, urllib.error.HTTPError) and exc.code == 403:
        try:
            body = exc.read().decode("utf-8", errors="ignore").lower()
        except Exception:
            body = ""
        if "cap_exceeded" in body or "cap exceeded" in body:
            return True
    return False


def mode():
    value = os.getenv("STORAGE_BACKEND", "local")
    if value not in {"local", "hybrid", "b2"}:
        raise StorageError("Invalid storage backend")
    return value


def checked(key):
    if not re.fullmatch(r"[a-zA-Z0-9_./-]+", key) or any(
        p in ("", ".", "..") or p.endswith(".") for p in key.split("/")
    ):
        raise StorageError("Invalid object key")
    return key


class MockStorageAdapter:
    def __init__(self):
        self.data = {}

    def get(self, key):
        try:
            return self.data[checked(key)]
        except KeyError:
            raise FileNotFoundError(key) from None

    def put(self, key, data, mime="application/json"):
        self.data[checked(key)] = data

    def exists(self, key):
        return checked(key) in self.data

    def list_objects(self, prefix=""):
        return sorted(k for k in self.data if k.startswith(prefix))

    def delete(self, key):
        self.data.pop(checked(key), None)


class LocalStorageAdapter:
    def __init__(self, root):
        self.root = Path(root).resolve()

    def path(self, key):
        path = self.root / checked(key)
        if not path.resolve().is_relative_to(self.root):
            raise StorageError("Storage path escaped root")
        return path

    def get(self, key):
        return self.path(key).read_bytes()

    def put(self, key, data, mime="application/json"):
        path = self.path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
            tmp.write(data)
        os.replace(tmp.name, path)

    def exists(self, key):
        return self.path(key).is_file()

    def list_objects(self, prefix=""):
        return sorted(
            k
            for p in self.root.rglob("*")
            if p.is_file()
            and (k := p.relative_to(self.root).as_posix()).startswith(prefix)
        )

    def delete(self, key):
        self.path(key).unlink(missing_ok=True)


def authorize(role):
    """Check exact bucket scope and privacy using the native API before S3."""
    prefix = "B2_" + role + "_"
    bucket = os.environ["B2_" + ("PUBLISHED" if role == "READER" else role) + "_BUCKET"]
    kid, secret = (os.environ[prefix + k] for k in ("KEY_ID", "APPLICATION_KEY"))
    token = base64.b64encode(f"{kid}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://api.backblazeb2.com/b2api/v4/b2_authorize_account",
        headers={"Authorization": "Basic " + token},
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        auth = json.load(response)
    api = auth["apiInfo"]["storageApi"]
    scope = api["allowed"]
    caps = set(scope["capabilities"])
    allowed = scope.get("buckets") or []
    if (
        len(allowed) != 1
        or allowed[0]["name"] != bucket
        or scope.get("namePrefix")
        or "readFiles" not in caps
        or (role != "READER" and not {"writeFiles", "listFiles"} <= caps)
        or (
            role == "READER"
            and any(c.startswith(("write", "delete", "share")) for c in caps)
        )
    ):
        raise StorageError("Check bucket scope and key permissions")
    if not re.fullmatch(r"https://api[\w-]*\.backblazeb2\.com", api["apiUrl"]):
        raise StorageError("Unexpected B2 API host")
    req = urllib.request.Request(
        api["apiUrl"] + "/b2api/v4/b2_list_buckets",
        data=encode(
            {"accountId": auth["accountId"], "bucketId": allowed[0]["id"]}
        ).encode(),
        headers={
            "Authorization": auth["authorizationToken"],
            "Content-Type": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        items = json.load(response)["buckets"]
    if (
        len(items) != 1
        or items[0]["bucketType"] != "allPrivate"
        or items[0]["bucketName"] != bucket
    ):
        raise StorageError("Private bucket required")
    endpoint = api["s3ApiUrl"]
    if (
        not re.fullmatch(r"https://s3\.[a-z0-9-]+\.backblazeb2\.com", endpoint)
        or os.getenv("B2_ENDPOINT_URL", "").rstrip("/")
        not in ("", endpoint, endpoint.removeprefix("https://"))
        or os.getenv("B2_REGION") not in (None, "", endpoint.split(".")[1])
    ):
        raise StorageError("Check region and endpoint")
    return bucket, kid, secret, endpoint, caps, auth["accountId"]


class _ImmutableObjectCache:
    """Thread-safe byte-bounded LRU cache for immutable B2 objects."""

    def __init__(self):
        self._lock = threading.Lock()
        self._items: OrderedDict[tuple[str, str], bytes] = OrderedDict()
        self._bytes = 0

    @staticmethod
    def _limit() -> int:
        raw = os.getenv("B2_CACHE_MAX_MB", "32").strip()
        try:
            mb = float(raw) if raw else 32.0
        except ValueError:
            mb = 32.0
        return max(0, int(mb * 1024 * 1024))

    def get(self, bucket_name: str, key: str) -> bytes | None:
        if self._limit() <= 0:
            return None
        cache_key = (bucket_name, key)
        with self._lock:
            data = self._items.get(cache_key)
            if data is not None:
                self._items.move_to_end(cache_key)
            return data

    def put(self, bucket_name: str, key: str, data: bytes) -> None:
        limit = self._limit()
        if limit <= 0 or len(data) > limit:
            return
        cache_key = (bucket_name, key)
        with self._lock:
            prev = self._items.pop(cache_key, None)
            if prev is not None:
                self._bytes -= len(prev)
            self._items[cache_key] = data
            self._bytes += len(data)
            while self._bytes > limit and self._items:
                _, evicted = self._items.popitem(last=False)
                self._bytes -= len(evicted)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()
            self._bytes = 0


_B2_OBJECT_CACHE = _ImmutableObjectCache()


class BackblazeB2StorageAdapter:
    def __init__(self, role):
        import boto3
        from botocore.config import Config

        self.role = role
        self.bucket, kid, secret, endpoint, self.caps, self.account = authorize(role)
        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            region_name=endpoint.split(".")[1],
            aws_access_key_id=kid,
            aws_secret_access_key=secret,
            config=Config(
                signature_version="s3v4",
                connect_timeout=4,
                read_timeout=12,
                retries={"mode": "standard", "total_max_attempts": 3},
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
            ),
        )

    def _get_remote(self, key):
        try:
            with closing(
                self.client.get_object(Bucket=self.bucket, Key=checked(key))["Body"]
            ) as body:
                return body.read()
        except self.client.exceptions.NoSuchKey:
            raise FileNotFoundError(key) from None
        except Exception as exc:
            if _is_b2_cap_exceeded(exc):
                raise StorageQuotaExceededError(b2_quota_exceeded_message()) from None
            raise StorageError("Object retrieval failed") from None

    def _disk_cache_path(self, key: str) -> Path | None:
        if _B2_OBJECT_CACHE._limit() <= 0:
            return None
        if not key.startswith("bank/v1/"):
            return None
        bucket_name = getattr(self, "bucket", None)
        if not bucket_name:
            return None
        base = (root() / "cache" / bucket_name).resolve()
        candidate = (base / key).resolve()
        if not candidate.is_relative_to(base):
            return None
        return candidate

    def get(self, key):
        checked_key = checked(key)
        cached = _B2_OBJECT_CACHE.get(self.bucket, checked_key)
        if cached is not None:
            return cached
        disk_path = self._disk_cache_path(checked_key)
        if disk_path is not None and disk_path.is_file():
            try:
                data = disk_path.read_bytes()
                _B2_OBJECT_CACHE.put(self.bucket, checked_key, data)
                return data
            except OSError:
                pass
        data = self._get_remote(checked_key)
        _B2_OBJECT_CACHE.put(self.bucket, checked_key, data)
        if disk_path is not None:
            try:
                disk_path.parent.mkdir(parents=True, exist_ok=True)
                with NamedTemporaryFile(dir=disk_path.parent, delete=False) as tmp:
                    tmp.write(data)
                os.replace(tmp.name, disk_path)
            except OSError:
                pass
        return data

    def exists(self, key):
        from botocore.exceptions import ClientError

        try:
            self.client.head_object(Bucket=self.bucket, Key=checked(key))
            return True
        except ClientError as exc:
            if exc.response["Error"]["Code"] in ("404", "NoSuchKey"):
                return False
            if _is_b2_cap_exceeded(exc):
                raise StorageQuotaExceededError(b2_quota_exceeded_message()) from None
            raise StorageError("Object check failed") from None
        except Exception:
            raise StorageError("Object check failed") from None

    def list_objects(self, prefix=""):
        return [
            o["Key"]
            for page in self.client.get_paginator("list_objects_v2").paginate(
                Bucket=self.bucket, Prefix=prefix
            )
            for o in page.get("Contents", [])
        ]

    def versions(self):
        for page in self.client.get_paginator("list_object_versions").paginate(
            Bucket=self.bucket
        ):
            yield from page.get("Versions", [])

    def put(self, key, data, mime="application/json"):
        if self.role == "READER":
            raise StorageError("Read only")
        with closing(ledger()) as db:
            db.execute("BEGIN IMMEDIATE")
            try:
                stats = usage(db)
                if not self.exists(key):
                    if stats["total"] + len(data) > stats["limit"]:
                        raise StorageError("B2 storage limit reached")
                    self.client.put_object(
                        Bucket=self.bucket,
                        Key=checked(key),
                        Body=data,
                        ContentType=mime,
                    )
                    stats[self.role] += len(data)
                    stats["total"] += len(data)
                    stats["last"] = key
                    if "/assets/" in key:
                        stats["images"] += len(data)
                    if "/revisions/" in key:
                        stats["revisions"] += 1
                    save_stats(db, stats)
                if self._get_remote(key) != data:
                    raise StorageError("Object verification failed")
                _B2_OBJECT_CACHE.put(self.bucket, checked(key), data)
                db.commit()
            except Exception as exc:
                db.execute("DELETE FROM usage")
                db.execute("INSERT INTO failures VALUES (?,?)", (int(time.time()), key))
                db.commit()
                if isinstance(exc, StorageQuotaExceededError):
                    raise
                if _is_b2_cap_exceeded(exc):
                    raise StorageQuotaExceededError(
                        b2_quota_exceeded_message()
                    ) from None
                raise StorageError(
                    str(exc) if isinstance(exc, StorageError) else "Upload failed"
                ) from None

    def delete(self, key):
        raise StorageError("Remote deletion disabled")


@lru_cache(maxsize=6)
def remote(role, window):
    try:
        return BackblazeB2StorageAdapter(role)
    except StorageError:
        raise
    except Exception as exc:
        if _is_b2_cap_exceeded(exc):
            raise StorageQuotaExceededError(b2_quota_exceeded_message()) from None
        raise StorageError("B2 connection or configuration failed") from None


def bucket(role) -> ContentStorage:
    if mode() == "local":
        return LocalStorageAdapter(root() / role)
    raw_ttl = os.getenv("B2_AUTH_TTL_SECONDS", "3600").strip()
    try:
        ttl = max(60, int(raw_ttl)) if raw_ttl else 3600
    except ValueError:
        ttl = 3600
    return remote(role, int(time.time() // ttl))


def root():
    return Path(
        os.getenv("B2_STATE_DIR")
        or Path(__file__).resolve().parents[3] / "data/problem-bank/objects"
    )


def ledger():
    root().mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(root() / "usage.sqlite", timeout=45)
    db.execute("CREATE TABLE IF NOT EXISTS usage (stats TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS audit (ts INTEGER, result TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS failures (ts INTEGER, key TEXT)")
    return db


def save_stats(db, stats):
    db.execute("DELETE FROM usage")
    db.execute("INSERT INTO usage VALUES (?)", (encode(stats),))


def usage(db, refresh=False):
    stores = {role: bucket(role) for role in ("CONTENT", "PUBLISHED")}
    a, b = stores.values()
    if a.account != b.account or a.bucket == b.bucket:
        raise StorageError("Require two separate buckets in one account")
    scope = digest((a.bucket + " " + b.bucket).encode())
    row = db.execute("SELECT stats FROM usage").fetchone()
    stats = json.loads(row[0]) if row else {}
    if refresh or stats.get("scope") != scope or time.time() - stats["sync"] > 300:
        stats = dict(
            scope=scope, sync=int(time.time()), images=0, revisions=0, last="", total=0
        )
        latest = 0
        for role, store in stores.items():
            stats[role] = 0
            for v in store.versions():
                k, n = v["Key"], v["Size"]
                stats[role] += n
                stats["total"] += n
                if "/assets/" in k or k.endswith((".jpg", ".png", ".svg", ".webp")):
                    stats["images"] += n
                if "/revisions/" in k:
                    stats["revisions"] += 1
                if v["LastModified"].timestamp() > latest:
                    latest = v["LastModified"].timestamp()
                    stats["last"] = k
        save_stats(db, stats)
    stats["limit"] = int(float(os.getenv("B2_STORAGE_LIMIT_GB", "9")) * 10**9)
    warn = int(float(os.getenv("B2_STORAGE_WARNING_GB", "8")) * 10**9)
    if not 0 < warn <= stats["limit"] <= 10**10:
        raise StorageError("Invalid free storage limits")
    stats["warning"] = stats["total"] >= warn
    stats["failures"] = [
        row[0]
        for row in db.execute("SELECT key FROM failures ORDER BY rowid DESC LIMIT 5")
    ]
    audit = db.execute(
        "SELECT ts, result FROM audit ORDER BY rowid DESC LIMIT 1"
    ).fetchone()
    if audit:
        stats["audit"] = dict(ts=audit[0], **json.loads(audit[1]))
    return stats


def verified(store: ContentStorage, key, raw, mime="application/json"):
    if isinstance(store, BackblazeB2StorageAdapter):
        # The quota lock also serializes immutable writes across local workers.
        store.put(key, raw, mime)
        return
    if not store.exists(key):
        store.put(key, raw, mime)
    if store.get(key) != raw:
        raise StorageError("Immutable object mismatch")


def externalize(editor_id, raw, kind):
    if mode() == "local":
        return raw
    data = raw.encode()
    sha = digest(data)
    key = f"problems/{digest(editor_id.encode())}/{kind}/{sha}.json"
    verified(bucket("CONTENT"), key, data)
    # Keep an independent verified copy for immediate local rollback.
    verified(LocalStorageAdapter(root() / "CONTENT"), key, data)
    return "object:v1:" + encode(dict(key=key, sha256=sha, size=len(data)))


def resolve(raw):
    if not raw.startswith("object:v1:"):
        return raw
    ref = json.loads(raw[10:])
    try:
        data = bucket("CONTENT").get(ref["key"])
    except (StorageError, OSError) as exc:
        if mode() != "hybrid":
            if isinstance(exc, StorageQuotaExceededError):
                raise
            raise StorageError("Revision unavailable") from None
        data = LocalStorageAdapter(root() / "CONTENT").get(ref["key"])
    if digest(data) != ref["sha256"] or len(data) != ref["size"]:
        raise StorageError("Corrupt revision object")
    return data.decode()
