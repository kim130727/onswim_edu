"""Isolated local Studio storage for drafts and verifiable revisions."""

import json
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
from uuid import uuid4

from .repository import Conflict, digest, encode
from .revision_delta import apply_delta, make_delta

_APPLICATION_ID = 0x4F535354
_CHECKPOINT_INTERVAL = 5


class RevisionIntegrityError(ValueError):
    pass


class StudioRevisionStore:
    def __init__(self, path: Path, *, initialize=False):
        self.path = path.resolve()
        if initialize:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            try:
                with self.path.open("xb"):
                    pass
            except FileExistsError:
                pass
            else:
                schema = Path(__file__).with_name("schema_studio.sql").read_text(encoding="utf-8")
                with closing(sqlite3.connect(self.path)) as db:
                    db.executescript(
                        f"BEGIN IMMEDIATE;\n{schema}\n"
                        f"PRAGMA application_id={_APPLICATION_ID}; PRAGMA user_version=1; COMMIT;"
                    )
        with closing(sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True)) as db:
            if (
                db.execute("PRAGMA application_id").fetchone()[0] != _APPLICATION_ID
                or db.execute("PRAGMA user_version").fetchone()[0] != 1
            ):
                raise ValueError("Expected a separate Studio revision database")

    @contextmanager
    def _connection(self, *, write=False):
        mode = "rw" if write else "ro"
        with closing(sqlite3.connect(f"{self.path.as_uri()}?mode={mode}", uri=True)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield db

    def seed_approved(self, editor_id, artifacts, *, actor, reason):
        """Explicitly import a baseline already chosen as approved for this pilot."""
        raw = encode(artifacts)
        with self._connection(write=True) as db:
            if self._approved_id(db, editor_id) is not None:
                raise Conflict("The problem already has an approved baseline")
            revision = db.execute(
                """INSERT INTO studio_revisions (editor_id, author, reason, digest, payload)
                   VALUES (?, ?, ?, ?, ?)""",
                (editor_id, actor, reason, digest(raw.encode()), raw),
            ).lastrowid
            db.execute("INSERT INTO studio_approvals (revision_id, reviewer, reason, snapshot) VALUES (?, ?, ?, ?)",
                       (revision, actor, reason, raw))
            return revision

    def save_draft(self, editor_id, author, *, parent_revision, expected_version, artifacts):
        raw = encode(artifacts)
        with self._connection(write=True) as db:
            draft = self._draft(db, editor_id, author)
            if (draft["version"] if draft else None) != expected_version:
                raise Conflict("The draft changed in another session")
            parent = self._revision(db, editor_id, parent_revision)
            approved_base = self._approved_id(db, editor_id)
            if parent_revision != approved_base:
                if parent["author"] != author or parent["approved_base_id"] != approved_base:
                    raise Conflict("Start the draft from the current approved revision or your own commit based on it")
            version = uuid4().hex
            db.execute(
                """INSERT INTO studio_drafts (editor_id, author, version, parent_id, approved_base_id, payload)
                   VALUES (?, ?, ?, ?, ?, ?)
                   ON CONFLICT (editor_id, author) DO UPDATE SET
                       version=excluded.version, parent_id=excluded.parent_id,
                       approved_base_id=excluded.approved_base_id, payload=excluded.payload""",
                (editor_id, author, version, parent_revision, approved_base, raw),
            )
            return version

    def get_draft(self, editor_id, author):
        with self._connection() as db:
            draft = self._draft(db, editor_id, author)
            if draft:
                return {
                    "version": draft["version"],
                    "parent_revision": draft["parent_id"],
                    "approved_base": draft["approved_base_id"],
                    "artifacts": json.loads(draft["payload"]),
                }
        return None

    def commit(self, editor_id, author, *, expected_version, reason):
        if not reason.strip():
            raise ValueError("A commit requires a reason")
        with self._connection(write=True) as db:
            draft = self._draft(db, editor_id, author)
            if not draft or draft["version"] != expected_version:
                raise Conflict("The draft changed in another session")
            if draft["approved_base_id"] != self._approved_id(db, editor_id):
                raise Conflict("The approved revision changed while you were editing")
            parent = self._revision(db, editor_id, draft["parent_id"])
            before = self._restore(db, parent)
            after = json.loads(draft["payload"])
            patch = make_delta(before, after)
            if patch is None:
                raise Conflict("The draft has no changes")
            raw = draft["payload"]
            delta = encode(patch)
            depth = parent["depth"] + 1
            if depth >= _CHECKPOINT_INTERVAL or len(delta.encode()) >= len(raw.encode()):
                payload, depth = raw, 0
            else:
                payload = delta
            revision = db.execute(
                """INSERT INTO studio_revisions
                   (editor_id, parent_id, approved_base_id, author, reason, depth, digest, payload)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (editor_id, parent["id"], draft["approved_base_id"], author, reason, depth,
                 digest(raw.encode()), payload),
            ).lastrowid
            db.execute("DELETE FROM studio_drafts WHERE editor_id=? AND author=?", (editor_id, author))
            return revision

    def submit_for_review(self, editor_id, revision, *, author):
        with self._connection(write=True) as db:
            item = self._revision(db, editor_id, revision)
            if item["author"] != author or item["approved_base_id"] != self._approved_id(db, editor_id):
                raise Conflict("Submit your own revision based on the current approved version")
            self._restore(db, item)
            db.execute("INSERT OR IGNORE INTO studio_submissions (revision_id) VALUES (?)", (revision,))

    def approve(self, editor_id, revision, *, reviewer, expected_approved, reason):
        if not reason.strip():
            raise ValueError("An approval requires a reason")
        with self._connection(write=True) as db:
            item = self._revision(db, editor_id, revision)
            current = self._approved_id(db, editor_id)
            if current != expected_approved or item["approved_base_id"] != current:
                raise Conflict("The approved revision changed while you were reviewing")
            if reviewer == item["author"]:
                raise Conflict("An editor cannot approve their own commit")
            if not db.execute("SELECT 1 FROM studio_submissions WHERE revision_id=?", (revision,)).fetchone():
                raise Conflict("The revision has not been submitted for review")
            raw = encode(self._restore(db, item))
            db.execute(
                "INSERT INTO studio_approvals (revision_id, reviewer, reason, snapshot) VALUES (?, ?, ?, ?)",
                (revision, reviewer, reason, raw),
            )

    def get_revision(self, editor_id, revision):
        with self._connection() as db:
            return self._restore(db, self._revision(db, editor_id, revision))

    def get_approved(self, editor_id):
        with self._connection() as db:
            revision = self._approved_id(db, editor_id)
            item = self._revision(db, editor_id, revision)
            snapshot = db.execute(
                "SELECT snapshot FROM studio_approvals WHERE revision_id=?", (revision,)
            ).fetchone()["snapshot"]
            return revision, self._checked_payload(item, snapshot)

    def preview_prune(self, editor_id, *, keep_recent=10):
        """List unreferenced old leaves for review without deleting records."""
        if keep_recent < 1:
            raise ValueError("Keep at least one recent revision")
        with self._connection() as db:
            return [
                row["id"] for row in db.execute(
                    """SELECT r.id FROM studio_revisions r
                       WHERE r.editor_id=? AND r.parent_id IS NOT NULL
                         AND r.id NOT IN (SELECT id FROM studio_revisions WHERE editor_id=? ORDER BY id DESC LIMIT ?)
                         AND NOT EXISTS (SELECT 1 FROM studio_revisions c WHERE c.parent_id=r.id)
                         AND NOT EXISTS (SELECT 1 FROM studio_drafts d WHERE d.parent_id=r.id)
                         AND NOT EXISTS (SELECT 1 FROM studio_submissions s WHERE s.revision_id=r.id)
                         AND NOT EXISTS (SELECT 1 FROM studio_approvals a WHERE a.revision_id=r.id)
                       ORDER BY r.id""",
                    (editor_id, editor_id, keep_recent),
                )
            ]

    @staticmethod
    def _draft(db, editor_id, author):
        return db.execute(
            "SELECT * FROM studio_drafts WHERE editor_id=? AND author=?", (editor_id, author)
        ).fetchone()

    @staticmethod
    def _approved_id(db, editor_id):
        row = db.execute(
            """SELECT r.id FROM studio_approvals a JOIN studio_revisions r ON r.id=a.revision_id
               WHERE r.editor_id=? ORDER BY r.id DESC LIMIT 1""", (editor_id,)
        ).fetchone()
        return row["id"] if row else None

    @staticmethod
    def _revision(db, editor_id, revision):
        row = db.execute(
            "SELECT * FROM studio_revisions WHERE editor_id=? AND id=?", (editor_id, revision)
        ).fetchone()
        if not row:
            raise FileNotFoundError("Studio revision not found")
        return row

    @staticmethod
    def _checked_payload(row, raw):
        if digest(raw.encode()) != row["digest"]:
            raise RevisionIntegrityError(f"Revision {row['id']} failed SHA-256 verification")
        return json.loads(raw)

    def _restore(self, db, row):
        if not row["depth"]:
            return self._checked_payload(row, row["payload"])
        try:
            parent = self._revision(db, row["editor_id"], row["parent_id"])
            if parent["depth"] != row["depth"] - 1:
                raise ValueError("Invalid delta depth")
            before = self._restore(db, parent)
            after = apply_delta(before, json.loads(row["payload"]))
            return self._checked_payload(row, encode(after))
        except RevisionIntegrityError:
            raise
        except (FileNotFoundError, ValueError, KeyError, TypeError, AttributeError) as exc:
            raise RevisionIntegrityError(f"Revision {row['id']} has an invalid delta") from exc
