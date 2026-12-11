"""Verify or copy a full local Studio store to an empty loopback PostgreSQL schema."""

from datetime import datetime, timezone
from hashlib import sha256
from itertools import islice

from .repository import encode
from .studio_revisions import RevisionIntegrityError

_TABLES = (
    ("studio_revisions", (
        "id", "editor_id", "parent_id", "approved_base_id", "author", "reason", "format_version",
        "depth", "digest", "payload", "created_at",
    ), "id"),
    ("studio_drafts", ("editor_id", "author", "version", "parent_id", "approved_base_id", "payload"), "editor_id, author"),
    ("studio_submissions", ("revision_id", "submitted_at"), "revision_id"),
    ("studio_approvals", ("revision_id", "reviewer", "reason", "snapshot", "approved_at"), "revision_id"),
    ("studio_rejections", ("revision_id", "reviewer", "reason", "rejected_at"), "revision_id"),
)


def _snapshot(db, table, columns, order):
    fields = ", ".join(columns)
    return db.execute(f"SELECT {fields} FROM {table} ORDER BY {order}")


def _canonical_row(row, columns):
    values = []
    for column in columns:
        value = row[column]
        if column.endswith("_at"):
            if isinstance(value, str):
                value = datetime.fromisoformat(value)
            value = value.astimezone(timezone.utc).isoformat(timespec="microseconds")
        values.append(value)
    return values


def _manifest(db):
    manifest = {}
    for table, columns, order in _TABLES:
        digest = sha256()
        count = 0
        for row in _snapshot(db, table, columns, order):
            digest.update(encode(_canonical_row(row, columns)).encode() + b"\n")
            count += 1
        manifest[table] = {"count": count, "sha256": digest.hexdigest()}
    return manifest


def _verify_history(store, db):
    for row in db.execute("SELECT * FROM studio_revisions ORDER BY id"):
        store._restore(db, row)
    for row in db.execute(
        "SELECT r.id, r.digest, a.snapshot FROM studio_revisions r JOIN studio_approvals a ON a.revision_id=r.id"
    ):
        store._checked_payload(row, row["snapshot"])


def transfer_studio_store(source, target, *, apply=False):
    """Read one immutable source view; roll back the destination on any mismatch."""
    with source._connection() as origin, target._connection(write=apply, global_write=apply) as destination:
        if origin.execute("PRAGMA foreign_key_check").fetchone() is not None:
            raise RevisionIntegrityError("Source Studio SQLite file has invalid references.")
        for table, _, _ in _TABLES:
            if destination.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone() is not None:
                raise ValueError("The target Studio PostgreSQL store must be empty.")
        manifest = _manifest(origin)
        _verify_history(source, origin)
        if not apply:
            return manifest
        for table, columns, order in _TABLES:
            fields = ", ".join(columns)
            placeholders = ", ".join("?" for _ in columns)
            rows = iter(_snapshot(origin, table, columns, order))
            while batch := list(islice(rows, 250)):
                destination.executemany(
                    f"INSERT INTO {table} ({fields}) VALUES ({placeholders})",
                    [tuple(_canonical_row(row, columns)) for row in batch],
                )
        if _manifest(destination) != manifest:
            raise RevisionIntegrityError("PostgreSQL counts or hashes differ from the SQLite source.")
        _verify_history(target, destination)
        destination.execute(
            """SELECT setval(pg_get_serial_sequence('studio_revisions', 'id'),
                             coalesce(max(id), 1), max(id) IS NOT NULL)
               FROM studio_revisions"""
        )
        return manifest
