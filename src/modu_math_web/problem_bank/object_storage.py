"""Private, immutable object storage. Credentials never leave the server."""

import base64
import json
import os
import re
import sqlite3
import time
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

    def get(self, key):
        try:
            with closing(
                self.client.get_object(Bucket=self.bucket, Key=checked(key))["Body"]
            ) as body:
                return body.read()
        except self.client.exceptions.NoSuchKey:
            raise FileNotFoundError(key) from None
        except Exception:
            raise StorageError("Object retrieval failed") from None

    def exists(self, key):
        from botocore.exceptions import ClientError

        try:
            self.client.head_object(Bucket=self.bucket, Key=checked(key))
            return True
        except ClientError as exc:
            if exc.response["Error"]["Code"] in ("404", "NoSuchKey"):
                return False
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
                if self.get(key) != data:
                    raise StorageError("Object verification failed")
                db.commit()
            except Exception as exc:
                db.execute("DELETE FROM usage")
                db.execute("INSERT INTO failures VALUES (?,?)", (int(time.time()), key))
                db.commit()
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
    except Exception:
        raise StorageError("B2 connection or configuration failed") from None


def bucket(role) -> ContentStorage:
    if mode() == "local":
        return LocalStorageAdapter(root() / role)
    return remote(role, int(time.time() // 300))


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
    except (StorageError, OSError):
        if mode() != "hybrid":
            raise StorageError("Revision unavailable") from None
        data = LocalStorageAdapter(root() / "CONTENT").get(ref["key"])
    if digest(data) != ref["sha256"] or len(data) != ref["size"]:
        raise StorageError("Corrupt revision object")
    return data.decode()
