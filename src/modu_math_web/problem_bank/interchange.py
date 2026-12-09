"""Portable schema v1 interchange with an SHA-256 sidecar and exact source bytes."""

import base64
from pathlib import Path
import json

from .repository import Repository, digest, encode

TABLES = (
    "problems",
    "revisions",
    "source_files",
    "problem_files",
    "assets",
    "migration_runs",
    "migration_items",
    "reviews",
    "feature_requests",
)


def logical_export(repository, destination):
    with repository.connection() as db, destination.open("xb") as stream:
        db.execute("BEGIN")
        stream.write(b'{"schema_version":1}\n')
        for table in TABLES:
            for entry in db.execute(f"SELECT * FROM {table} ORDER BY rowid"):
                row = dict(entry)
                if table == "source_files":
                    row["bytes"] = base64.b64encode(row["bytes"]).decode()
                stream.write(encode({"table": table, "value": row}).encode() + b"\n")
    checksum = digest(destination.read_bytes())
    with destination.with_suffix(destination.suffix + ".sha256").open(
        "x", encoding="ascii"
    ) as sidecar:
        sidecar.write(checksum + "\n")
    return checksum


def logical_import(source: Path, destination: Path):
    if destination.exists():
        raise FileExistsError("Logical import requires a fresh database path")
    raw = source.read_bytes()
    checksum = (
        source.with_suffix(source.suffix + ".sha256")
        .read_text(encoding="ascii")
        .strip()
    )
    if digest(raw) != checksum:
        raise ValueError("Logical archive hash mismatch")
    lines = iter(raw.splitlines())
    if json.loads(next(lines)) != {"schema_version": 1}:
        raise ValueError("Unsupported logical archive schema")
    repository = Repository(destination, initialize=True)
    with repository.connection(write=True) as db:
        db.execute("PRAGMA defer_foreign_keys=ON")
        for line in lines:
            item = json.loads(line)
            table, row = item["table"], item["value"]
            if table not in TABLES:
                raise ValueError("Unsupported logical archive table")
            columns = [
                entry["name"] for entry in db.execute(f"PRAGMA table_info({table})")
            ]
            if set(row) != set(columns):
                raise ValueError("Unexpected logical archive fields")
            if table == "source_files":
                row["bytes"] = base64.b64decode(row["bytes"], validate=True)
                if digest(row["bytes"]) != row["digest"]:
                    raise ValueError("Logical archive source hash mismatch")
            if (
                table == "revisions"
                and digest(row["artifacts"].encode()) != row["digest"]
            ):
                raise ValueError("Logical archive revision hash mismatch")
            placeholders = ",".join("?" for _ in columns)
            db.execute(
                f"INSERT INTO {table} VALUES ({placeholders})",
                tuple(row[column] for column in columns),
            )
    repository.verify()
    return repository
