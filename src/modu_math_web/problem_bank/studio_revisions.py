"""Isolated local Studio storage for drafts and verifiable revisions."""

import json
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path
from uuid import uuid4

from .object_storage import externalize, resolve
from .repository import Conflict, digest, encode
from .revision_delta import apply_delta, make_delta
from .scoring import VALID_ACTOR_TYPES, compute_human_score, normalize_issue_tags, normalize_rubric

_APPLICATION_ID = 0x4F535354
_CHECKPOINT_INTERVAL = 5
_STATUS = """CASE WHEN a.revision_id IS NOT NULL THEN 'approved'
                  WHEN x.revision_id IS NOT NULL THEN 'rejected'
                  WHEN s.revision_id IS NOT NULL THEN 'submitted'
                  ELSE 'committed' END"""
_REVIEW_JOINS = """LEFT JOIN studio_submissions s ON s.revision_id=r.id
                   LEFT JOIN studio_approvals a ON a.revision_id=r.id
                   LEFT JOIN studio_rejections x ON x.revision_id=r.id"""


class RevisionIntegrityError(ValueError):
    pass


class StudioRevisionStore:
    _payload_size = "length(CAST(payload AS BLOB))"
    _snapshot_size = "length(CAST(snapshot AS BLOB))"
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
                schema = (
                    self._schema("schema_studio.sql")
                    + "\n"
                    + self._schema("schema_studio_v2.sql")
                    + "\n"
                    + self._schema("schema_studio_v3.sql")
                )
                with closing(sqlite3.connect(self.path)) as db:
                    db.executescript(
                        f"BEGIN IMMEDIATE;\n{schema}\n"
                        f"PRAGMA application_id={_APPLICATION_ID}; PRAGMA user_version=3; COMMIT;"
                    )
        with closing(sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True)) as db:
            if db.execute("PRAGMA application_id").fetchone()[0] != _APPLICATION_ID:
                raise ValueError("Expected a separate Studio revision database")
            version = db.execute("PRAGMA user_version").fetchone()[0]
        if version == 1 and initialize:
            self._backup_v1()
            with closing(sqlite3.connect(f"{self.path.as_uri()}?mode=rw", uri=True)) as db:
                db.executescript(
                    f"BEGIN IMMEDIATE;\n{self._schema('schema_studio_v2.sql')}\n"
                    f"{self._schema('schema_studio_v3.sql')}\nPRAGMA user_version=3; COMMIT;"
                )
        elif version == 2 and initialize:
            self._backup_v1()
            with closing(sqlite3.connect(f"{self.path.as_uri()}?mode=rw", uri=True)) as db:
                db.executescript(
                    f"BEGIN IMMEDIATE;\n{self._schema('schema_studio_v3.sql')}\nPRAGMA user_version=3; COMMIT;"
                )
            version = 3
        elif version not in (2, 3):
            raise ValueError("Studio database schema needs explicit initialization or upgrade")
        self._has_scores_table = version >= 3

    @staticmethod
    def _schema(name):
        return Path(__file__).with_name(name).read_text(encoding="utf-8")

    def _backup_v1(self):
        backup = self.path.with_name(f"{self.path.name}.v1.bak")
        try:
            with backup.open("xb"):
                pass
        except FileExistsError:
            backup = self.path.with_name(f"{self.path.name}.v1.{uuid4().hex}.bak")
            with backup.open("xb"):
                pass
        with (
            closing(sqlite3.connect(f"{self.path.as_uri()}?mode=ro", uri=True)) as source,
            closing(sqlite3.connect(backup)) as target,
        ):
            source.backup(target)
            if target.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise ValueError("Cannot verify Studio schema upgrade backup")

    @contextmanager
    def _connection(self, *, write=False, problem_keys=(), global_write=False):
        mode = "rw" if write else "ro"
        with closing(sqlite3.connect(f"{self.path.as_uri()}?mode={mode}", uri=True)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield db

    def seed_approved(self, editor_id, artifacts, *, actor, reason):
        """Explicitly import a baseline already chosen as approved for this pilot."""
        return self.seed_approved_batch([(editor_id, artifacts)], actor=actor, reason=reason)[editor_id]

    def seed_approved_batch(self, items, *, actor, reason, keep_existing=False):
        items = list(items)
        revisions = {}
        with self._connection(write=True, global_write=True) as db:
            for editor_id, artifacts in items:
                approved = self._approved_id(db, editor_id)
                if approved is not None:
                    if keep_existing:
                        revisions[editor_id] = approved
                        continue
                    raise Conflict(f"The problem already has an approved baseline: {editor_id}")
                raw = encode(artifacts)
                stored = externalize(editor_id, raw, "revisions")
                revision = db.execute(
                    """INSERT INTO studio_revisions (editor_id, author, reason, digest, payload)
                       VALUES (?, ?, ?, ?, ?) RETURNING id""",
                    (editor_id, actor, reason, digest(raw.encode()), stored),
                ).fetchone()["id"]
                db.execute(
                    "INSERT INTO studio_approvals (revision_id, reviewer, reason, snapshot) VALUES (?, ?, ?, ?)",
                    (revision, actor, reason, stored),
                )
                revisions[editor_id] = revision
        return revisions

    def save_draft(self, editor_id, author, *, parent_revision, expected_version, artifacts):
        raw = encode(artifacts)
        with self._connection(write=True, problem_keys=[editor_id]) as db:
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
                (editor_id, author, version, parent_revision, approved_base, externalize(editor_id, raw, "drafts")),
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
                    "artifacts": json.loads(resolve(draft["payload"])),
                }
        return None

    def commit(
        self, editor_id, author, *, expected_version, reason, checkpoint_interval=_CHECKPOINT_INTERVAL
    ):
        if not reason.strip():
            raise ValueError("A commit requires a reason")
        with self._connection(write=True, problem_keys=[editor_id]) as db:
            draft = self._draft(db, editor_id, author)
            if not draft or draft["version"] != expected_version:
                raise Conflict("The draft changed in another session")
            if draft["approved_base_id"] != self._approved_id(db, editor_id):
                raise Conflict("The approved revision changed while you were editing")
            parent = self._revision(db, editor_id, draft["parent_id"])
            before = self._restore(db, parent)
            raw = resolve(draft["payload"])
            after = json.loads(raw)
            patch = make_delta(before, after)
            if patch is None:
                raise Conflict("The draft has no changes")
            delta = encode(patch)
            depth = parent["depth"] + 1
            if depth >= max(1, int(checkpoint_interval)) or len(delta.encode()) >= len(raw.encode()):
                payload, depth = raw, 0
            else:
                payload = delta
            revision = db.execute(
                """INSERT INTO studio_revisions
                   (editor_id, parent_id, approved_base_id, author, reason, depth, digest, payload)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id""",
                (editor_id, parent["id"], draft["approved_base_id"], author, reason, depth,
                 digest(raw.encode()), externalize(editor_id, payload, "revisions")),
            ).fetchone()["id"]
            db.execute("DELETE FROM studio_drafts WHERE editor_id=? AND author=?", (editor_id, author))
            return revision

    def submit_for_review(self, editor_id, revision, *, author):
        with self._connection(write=True, problem_keys=[editor_id]) as db:
            item = self._revision(db, editor_id, revision)
            if item["author"] != author or item["approved_base_id"] != self._approved_id(db, editor_id):
                raise Conflict("Submit your own revision based on the current approved version")
            if db.execute("SELECT 1 FROM studio_rejections WHERE revision_id=?", (revision,)).fetchone():
                raise Conflict("A rejected revision must be revised before submitting again")
            self._restore(db, item)
            db.execute(
                "INSERT INTO studio_submissions (revision_id) VALUES (?) ON CONFLICT (revision_id) DO NOTHING",
                (revision,),
            )

    def approve(self, editor_id, revision, *, reviewer, expected_approved, reason):
        if not reason.strip():
            raise ValueError("An approval requires a reason")
        with self._connection(write=True, problem_keys=[editor_id]) as db:
            item = self._revision(db, editor_id, revision)
            current = self._approved_id(db, editor_id)
            if current != expected_approved or item["approved_base_id"] != current:
                raise Conflict("The approved revision changed while you were reviewing")
            if reviewer == item["author"]:
                raise Conflict("An editor cannot approve their own commit")
            self._require_pending(db, revision)
            raw = encode(self._restore(db, item))
            db.execute(
                "INSERT INTO studio_approvals (revision_id, reviewer, reason, snapshot) VALUES (?, ?, ?, ?)",
                (revision, reviewer, reason, externalize(editor_id, raw, "revisions")),
            )

    def reject(self, editor_id, revision, *, reviewer, reason):
        if not reason.strip():
            raise ValueError("A rejection requires a reason")
        with self._connection(write=True, problem_keys=[editor_id]) as db:
            item = self._revision(db, editor_id, revision)
            if reviewer == item["author"]:
                raise Conflict("An editor cannot review their own commit")
            self._require_pending(db, revision)
            db.execute(
                "INSERT INTO studio_rejections (revision_id, reviewer, reason) VALUES (?, ?, ?)",
                (revision, reviewer, reason),
            )

    @staticmethod
    def _require_pending(db, revision):
        row = db.execute(
            f"""SELECT {_STATUS} AS status FROM studio_revisions r {_REVIEW_JOINS} WHERE r.id=?""",
            (revision,),
        ).fetchone()
        if row["status"] == "committed":
            raise Conflict("The revision has not been submitted for review")
        if row["status"] != "submitted":
            raise Conflict("The revision already has a review decision")

    def revision_history(self, editor_id, *, author, reviewer=False, offset=0, limit=25):
        with self._connection() as db:
            if getattr(self, "_has_scores_table", True):
                rows = [dict(row) for row in db.execute(
                    f"""SELECT r.id AS revision, r.approved_base_id AS approved_base, r.author,
                               r.reason, r.digest AS sha256, r.created_at, {_STATUS} AS status,
                               x.reason AS rejection_reason,
                               sc.auto_score, sc.human_score, sc.issue_tags, sc.actor_type
                        FROM studio_revisions r {_REVIEW_JOINS}
                        LEFT JOIN studio_revision_scores sc ON sc.revision_id=r.id
                        WHERE r.editor_id=? AND (r.author=? OR a.revision_id IS NOT NULL
                                                  OR (? AND s.revision_id IS NOT NULL))
                        ORDER BY r.id DESC LIMIT ? OFFSET ?""",
                    (editor_id, author, reviewer, limit, offset),
                )]
            else:
                rows = [dict(row) for row in db.execute(
                    f"""SELECT r.id AS revision, r.approved_base_id AS approved_base, r.author,
                               r.reason, r.digest AS sha256, r.created_at, {_STATUS} AS status,
                               x.reason AS rejection_reason
                        FROM studio_revisions r {_REVIEW_JOINS}
                        WHERE r.editor_id=? AND (r.author=? OR a.revision_id IS NOT NULL
                                                  OR (? AND s.revision_id IS NOT NULL))
                        ORDER BY r.id DESC LIMIT ? OFFSET ?""",
                    (editor_id, author, reviewer, limit, offset),
                )]
            for row in rows:
                raw_tags = row.get("issue_tags")
                row["issue_tags"] = json.loads(raw_tags) if isinstance(raw_tags, str) else (raw_tags or [])
                row["actor_type"] = row.get("actor_type") or "human"
                row.setdefault("auto_score", None)
                row.setdefault("human_score", None)
            return rows

    def record_revision_score(
        self,
        revision_id,
        *,
        auto_score=None,
        auto_breakdown=None,
        human_score=None,
        human_rubric=None,
        issue_tags=None,
        actor_type="human",
        review_ref_id=None,
    ):
        if not getattr(self, "_has_scores_table", True):
            return None
        if actor_type not in VALID_ACTOR_TYPES:
            raise ValueError(f"Unsupported actor_type: {actor_type}")
        rubric = normalize_rubric(human_rubric)
        if human_score is None and rubric is not None:
            human_score = compute_human_score(rubric)
        if human_score is not None and (type(human_score) is not int or not 0 <= human_score <= 100):
            raise ValueError("human_score must be an integer between 0 and 100")
        if auto_score is not None and (type(auto_score) is not int or not 0 <= auto_score <= 100):
            raise ValueError("auto_score must be an integer between 0 and 100")
        tags = normalize_issue_tags(issue_tags) if issue_tags is not None else None

        with self._connection(write=True) as db:
            rev = db.execute("SELECT id FROM studio_revisions WHERE id=?", (revision_id,)).fetchone()
            if not rev:
                raise FileNotFoundError("Studio revision not found")
            existing = db.execute(
                "SELECT * FROM studio_revision_scores WHERE revision_id=?", (revision_id,)
            ).fetchone()
            final_auto = auto_score if auto_score is not None else (existing["auto_score"] if existing else 0)
            final_breakdown = (
                encode(auto_breakdown) if auto_breakdown is not None
                else (existing["auto_breakdown"] if existing else "{}")
            )
            final_human = human_score if human_score is not None else (existing["human_score"] if existing else None)
            final_rubric = (
                encode(rubric) if rubric is not None
                else (existing["human_rubric"] if existing else None)
            )
            final_tags = (
                encode(tags) if tags is not None
                else (existing["issue_tags"] if existing else "[]")
            )
            final_actor = actor_type if existing is None else (existing["actor_type"] or actor_type)
            final_ref = review_ref_id if review_ref_id is not None else (existing["review_ref_id"] if existing else None)
            db.execute(
                """INSERT INTO studio_revision_scores
                   (revision_id, auto_score, auto_breakdown, human_score, human_rubric, issue_tags, actor_type, review_ref_id)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT (revision_id) DO UPDATE SET
                       auto_score=excluded.auto_score,
                       auto_breakdown=excluded.auto_breakdown,
                       human_score=excluded.human_score,
                       human_rubric=excluded.human_rubric,
                       issue_tags=excluded.issue_tags,
                       actor_type=excluded.actor_type,
                       review_ref_id=excluded.review_ref_id""",
                (revision_id, final_auto, final_breakdown, final_human, final_rubric, final_tags, final_actor, final_ref),
            )
        return self.get_revision_score(revision_id)

    @staticmethod
    def _decode_score_row(row):
        if not row:
            return None
        data = dict(row)
        data["auto_breakdown"] = json.loads(data["auto_breakdown"]) if isinstance(data.get("auto_breakdown"), str) else {}
        data["human_rubric"] = json.loads(data["human_rubric"]) if isinstance(data.get("human_rubric"), str) else None
        data["issue_tags"] = json.loads(data["issue_tags"]) if isinstance(data.get("issue_tags"), str) else []
        return data

    def get_revision_score(self, revision_id):
        if not getattr(self, "_has_scores_table", True):
            return None
        with self._connection() as db:
            row = db.execute(
                "SELECT * FROM studio_revision_scores WHERE revision_id=?", (revision_id,)
            ).fetchone()
            return self._decode_score_row(row)

    def find_improvement_examples(self, *, issue_tag=None, min_delta=10, limit=10):
        """Find Before (low score) -> After (high score) revision pairs for MCP learning/benchmarking."""
        if not getattr(self, "_has_scores_table", True):
            return []
        limit = max(1, min(int(limit), 50))
        min_delta = int(min_delta)
        if issue_tag:
            issue_tag = normalize_issue_tags([issue_tag])[0]
        with self._connection() as db:
            rows = db.execute(
                """SELECT
                       after_r.id AS after_revision,
                       after_r.editor_id,
                       after_r.parent_id AS before_revision,
                       after_r.reason,
                       after_r.author,
                       after_r.created_at,
                       before_s.auto_score AS before_auto_score,
                       after_s.auto_score AS after_auto_score,
                       before_s.human_score AS before_human_score,
                       after_s.human_score AS after_human_score,
                       after_s.issue_tags AS after_issue_tags,
                       before_s.issue_tags AS before_issue_tags,
                       after_s.actor_type
                   FROM studio_revisions after_r
                   JOIN studio_revision_scores after_s ON after_s.revision_id = after_r.id
                   JOIN studio_revision_scores before_s ON before_s.revision_id = after_r.parent_id
                   WHERE after_r.parent_id IS NOT NULL
                   ORDER BY
                       (COALESCE(after_s.human_score, after_s.auto_score) - COALESCE(before_s.human_score, before_s.auto_score)) DESC,
                       after_r.id DESC
                   LIMIT 200"""
            ).fetchall()

            results = []
            for row in rows:
                before_eff = row["before_human_score"] if row["before_human_score"] is not None else row["before_auto_score"]
                after_eff = row["after_human_score"] if row["after_human_score"] is not None else row["after_auto_score"]
                delta = int(after_eff) - int(before_eff)
                if delta < min_delta:
                    continue
                after_tags = json.loads(row["after_issue_tags"]) if isinstance(row["after_issue_tags"], str) else []
                before_tags = json.loads(row["before_issue_tags"]) if isinstance(row["before_issue_tags"], str) else []
                tags = list(dict.fromkeys([*before_tags, *after_tags]))
                if issue_tag and issue_tag not in tags:
                    continue
                before_row = self._revision(db, row["editor_id"], row["before_revision"])
                after_row = self._revision(db, row["editor_id"], row["after_revision"])
                before_art = self._restore(db, before_row)
                after_art = self._restore(db, after_row)
                diff = make_delta(
                    {k: before_art[k] for k in ("layout", "solvable", "semantic") if k in before_art},
                    {k: after_art[k] for k in ("layout", "solvable", "semantic") if k in after_art},
                )
                results.append({
                    "editor_id": row["editor_id"],
                    "before_revision": row["before_revision"],
                    "after_revision": row["after_revision"],
                    "before_auto_score": row["before_auto_score"],
                    "after_auto_score": row["after_auto_score"],
                    "before_human_score": row["before_human_score"],
                    "after_human_score": row["after_human_score"],
                    "score_delta": delta,
                    "issue_tags": tags,
                    "actor_type": row["actor_type"],
                    "reason": row["reason"],
                    "diff": diff,
                })
                if len(results) >= limit:
                    break
            return results

    def review_queue(self, *, editor_ids=None, offset=0, limit=25):
        scope, params = self._queue_scope(editor_ids)
        with self._connection() as db:
            return [dict(row) for row in db.execute(
                f"""SELECT r.editor_id, r.id AS revision, r.author, r.reason, s.submitted_at,
                          r.approved_base_id AS approved_base,
                          (SELECT max(x.id) FROM studio_revisions x JOIN studio_approvals a1
                           ON a1.revision_id=x.id WHERE x.editor_id=r.editor_id) AS current_approved
                   FROM studio_submissions s JOIN studio_revisions r ON r.id=s.revision_id
                   LEFT JOIN studio_approvals a ON a.revision_id=r.id
                   LEFT JOIN studio_rejections x ON x.revision_id=r.id
                   WHERE a.revision_id IS NULL AND x.revision_id IS NULL {scope}
                   ORDER BY s.submitted_at, r.id LIMIT ? OFFSET ?""",
                (*params, limit, offset),
            )]

    def approved_catalog(self, *, prefix="", offset=0, limit=25):
        pattern = prefix.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
        with self._connection() as db:
            return [dict(row) for row in db.execute(
                """SELECT r.editor_id, max(r.id) AS revision
                   FROM studio_approvals a JOIN studio_revisions r ON a.revision_id=r.id
                   WHERE r.editor_id LIKE ? ESCAPE '!'
                   GROUP BY r.editor_id ORDER BY r.editor_id LIMIT ? OFFSET ?""",
                (pattern, limit, offset),
            )]

    def storage_summary(self):
        with self._connection() as db:
            row = db.execute(
                """SELECT count(DISTINCT editor_id) AS problems, count(*) AS revisions,
                           count(CASE WHEN depth > 0 THEN 1 END) AS deltas,
                           coalesce(sum({_size}), 0) AS revision_bytes,
                           (SELECT count(*) FROM studio_drafts) AS drafts,
                           (SELECT coalesce(sum({_size}), 0) FROM studio_drafts) AS draft_bytes,
                           (SELECT count(*) FROM studio_approvals) AS approvals,
                           (SELECT coalesce(sum({_snapshot}), 0) FROM studio_approvals) AS approved_bytes,
                           (SELECT count(*) FROM studio_rejections) AS rejected,
                           (SELECT count(*) FROM studio_submissions s
                            LEFT JOIN studio_approvals a ON a.revision_id=s.revision_id
                            LEFT JOIN studio_rejections x ON x.revision_id=s.revision_id
                            WHERE a.revision_id IS NULL AND x.revision_id IS NULL) AS submitted
                    FROM studio_revisions""".format(_size=self._payload_size, _snapshot=self._snapshot_size),
            ).fetchone()
            return {key: int(value) for key, value in dict(row).items()}

    @staticmethod
    def _queue_scope(editor_ids):
        if editor_ids is None:
            return "", ()
        return "AND r.editor_id IN (SELECT value FROM json_each(?))", (encode(editor_ids),)

    def revision_for_user(self, editor_id, revision, *, author, reviewer=False):
        with self._connection() as db:
            item = db.execute(
                f"""SELECT r.*, {_STATUS} AS status FROM studio_revisions r {_REVIEW_JOINS}
                    WHERE r.editor_id=? AND r.id=? AND (r.author=? OR a.revision_id IS NOT NULL
                                                         OR (? AND s.revision_id IS NOT NULL))""",
                (editor_id, revision, author, reviewer),
            ).fetchone()
            if not item:
                raise FileNotFoundError("Studio revision not found")
            return dict(item), self._restore(db, item)

    def get_revision(self, editor_id, revision):
        with self._connection() as db:
            return self._restore(db, self._revision(db, editor_id, revision))

    def mathmd_snapshot(self, editor_id):
        """Read the verified local approval and pending state in one transaction."""
        with self._connection() as db:
            revision = self._approved_id(db, editor_id)
            if revision is None:
                raise ValueError("No Studio approval for this source")
            item = self._revision(db, editor_id, revision)
            raw = db.execute(
                "SELECT snapshot FROM studio_approvals WHERE revision_id=?", (revision,)
            ).fetchone()["snapshot"]
            if raw.startswith("object:v1:"):
                raise ValueError("MathMD requires a local inline approval snapshot")
            pending = db.execute(
                """SELECT EXISTS(SELECT 1 FROM studio_drafts WHERE editor_id=?)
                   OR EXISTS(SELECT 1 FROM studio_revisions r
                     LEFT JOIN studio_rejections x ON x.revision_id=r.id
                     WHERE r.editor_id=? AND r.id>? AND x.revision_id IS NULL)""",
                (editor_id, editor_id, revision),
            ).fetchone()[0]
            return revision, item["digest"], bool(pending), self._checked_payload(item, raw)

    def get_approved(self, editor_id):
        with self._connection() as db:
            revision = self._approved_id(db, editor_id)
            item = self._revision(db, editor_id, revision)
            snapshot = db.execute(
                "SELECT snapshot FROM studio_approvals WHERE revision_id=?", (revision,)
            ).fetchone()["snapshot"]
            return revision, self._checked_payload(item, snapshot)

    def approved_revisions(self, editor_ids):
        with self._connection() as db:
            return {editor_id: self._approved_id(db, editor_id) for editor_id in editor_ids}

    def release_approval_headers(self, *, editor_ids=(), pinned=None):
        """Pin approved revision IDs and hashes without retrieving content payloads."""
        if pinned is not None:
            return self._pinned_release(pinned, include_artifacts=False)
        if len(set(editor_ids)) != len(editor_ids):
            raise ValueError("A Studio release cannot include the same editor ID twice.")
        scope, params = self._queue_scope(list(editor_ids) if editor_ids else None)
        with self._connection() as db:
            headers = [dict(row) for row in db.execute(
                f"""WITH heads AS (
                        SELECT r.editor_id, max(r.id) AS revision
                        FROM studio_revisions r JOIN studio_approvals a ON a.revision_id=r.id
                        WHERE 1=1 {scope} GROUP BY r.editor_id
                    )
                    SELECT h.editor_id, h.revision, r.digest AS sha256
                    FROM heads h JOIN studio_revisions r ON r.id=h.revision
                    ORDER BY h.editor_id""",
                params,
            )]
        if editor_ids and len(headers) != len(editor_ids):
            raise RevisionIntegrityError("Every Studio release problem needs an approved revision.")
        if not headers:
            raise ValueError("A Studio release needs at least one approved revision")
        return headers

    def release_approvals(self, *, editor_ids=(), pinned=None):
        """Read verified payloads for the exact pinned approvals."""
        if pinned is None:
            pinned = self.release_approval_headers(editor_ids=editor_ids)
        return self._pinned_release(pinned, include_artifacts=True)

    def _pinned_release(self, pinned, *, include_artifacts):
        pinned = list(pinned)
        if not pinned:
            raise ValueError("A Studio release needs at least one approved revision")
        if len({item["editor_id"] for item in pinned}) != len(pinned):
            raise ValueError("Duplicate release problem")
        result = []
        snapshot = ", a.snapshot" if include_artifacts else ""
        with self._connection() as db:
            for offset in range(0, len(pinned), 500):
                batch = pinned[offset:offset + 500]
                revisions = [item["revision"] for item in batch]
                placeholders = ", ".join("?" for _ in revisions)
                rows = {row["id"]: row for row in db.execute(
                    f"""SELECT r.id, r.editor_id, r.digest{snapshot} FROM studio_revisions r JOIN studio_approvals a
                        ON a.revision_id=r.id WHERE r.id IN ({placeholders})""",
                    revisions,
                )}
                for item in batch:
                    editor_id, revision, expected_digest = item["editor_id"], item["revision"], item["sha256"]
                    row = rows.get(revision)
                    if not row or (row["editor_id"], row["digest"]) != (editor_id, expected_digest):
                        raise RevisionIntegrityError(f"Release does not match an approved revision: {editor_id}")
                    header = {"editor_id": editor_id, "revision": revision, "sha256": row["digest"]}
                    if include_artifacts:
                        header["artifacts"] = self._checked_payload(row, row["snapshot"])
                    result.append(header)
        return result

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

    def editor_activity(self):
        with self._connection(write=False) as db:
            rev_rows = db.execute(
                f"""SELECT r.author,
                           COUNT(*) AS commits,
                           SUM(CASE WHEN s.revision_id IS NOT NULL AND a.revision_id IS NULL AND x.revision_id IS NULL THEN 1 ELSE 0 END) AS submitted,
                           SUM(CASE WHEN a.revision_id IS NOT NULL THEN 1 ELSE 0 END) AS approved,
                           SUM(CASE WHEN x.revision_id IS NOT NULL THEN 1 ELSE 0 END) AS rejected
                    FROM studio_revisions r {_REVIEW_JOINS}
                    WHERE r.parent_id IS NOT NULL
                    GROUP BY r.author"""
            ).fetchall()
            draft_rows = db.execute(
                "SELECT author, COUNT(*) AS drafts FROM studio_drafts GROUP BY author"
            ).fetchall()
        by_author = {}
        for row in rev_rows:
            by_author[row["author"]] = {
                "author": row["author"],
                "commits": int(row["commits"] or 0),
                "submitted": int(row["submitted"] or 0),
                "approved": int(row["approved"] or 0),
                "rejected": int(row["rejected"] or 0),
                "drafts": 0,
            }
        for row in draft_rows:
            entry = by_author.setdefault(
                row["author"],
                {"author": row["author"], "commits": 0, "submitted": 0, "approved": 0, "rejected": 0, "drafts": 0},
            )
            entry["drafts"] = int(row["drafts"] or 0)
        return sorted(
            by_author.values(),
            key=lambda item: (-item["commits"], -item["drafts"], item["author"]),
        )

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
        raw = resolve(raw)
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
            after = apply_delta(before, json.loads(resolve(row["payload"])))
            return self._checked_payload(row, encode(after))
        except RevisionIntegrityError:
            raise
        except (FileNotFoundError, ValueError, KeyError, TypeError, AttributeError) as exc:
            raise RevisionIntegrityError(f"Revision {row['id']} has an invalid delta") from exc
