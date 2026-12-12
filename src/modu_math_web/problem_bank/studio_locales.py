"""Small, versioned translation drafts in the private Studio schema."""
from .repository import Conflict, encode

SCHEMA = """
CREATE TABLE IF NOT EXISTS onswim_studio.locale_drafts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    editor_id text NOT NULL,
    source_id text NOT NULL,
    source_digest text NOT NULL,
    source_revision integer NOT NULL,
    target_revision integer NOT NULL,
    source_approval bigint,
    unit jsonb NOT NULL,
    strings jsonb NOT NULL,
    author text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS locale_draft_history ON onswim_studio.locale_drafts(editor_id, id DESC);
REVOKE ALL ON onswim_studio.locale_drafts FROM PUBLIC;
"""

# Only the selected document and source headers cross the pooler.
HEAD = """
SELECT t.editor_id, k.editor_id AS source_id, f.digest AS source_digest,
       k.current_revision AS source_revision, t.current_revision AS target_revision,
       (SELECT max(r.id) FROM onswim_studio.studio_revisions r
        JOIN onswim_studio.studio_approvals a ON a.revision_id=r.id
        WHERE r.editor_id=k.editor_id) AS source_approval
FROM problem_bank.problems t
JOIN problem_bank.problem_files tf ON tf.editor_id=t.editor_id
JOIN problem_bank.source_files f ON f.path=tf.path
JOIN problem_bank.problem_files kf ON kf.path=f.path
JOIN problem_bank.problems k ON k.editor_id=kf.editor_id AND k.problem_id=t.problem_id
WHERE t.editor_id=%s AND t.language='uk' AND k.language='ko' AND f.path LIKE '%%.dsl.py'
"""

def read_draft(db, editor_id, *, lock=False):
    if lock:
        db.execute("SELECT pg_advisory_xact_lock(1937012070, hashtext(%s))", (editor_id,))
    rows = db.execute(HEAD, (editor_id,)).fetchall()
    if len(rows) != 1:
        raise FileNotFoundError("Expected a single Korean source")
    head = rows[0]
    draft = db.execute(
        "SELECT * FROM onswim_studio.locale_drafts WHERE editor_id=%s ORDER BY id DESC LIMIT 1",
        (editor_id,),
    ).fetchone()
    if draft and any(draft[key] != value for key, value in head.items()):
        raise Conflict("Source changed. Rebuild the translation catalog before editing.")
    return head, draft


def append_draft(db, head, unit, strings, author):
    return db.execute(
        """INSERT INTO onswim_studio.locale_drafts
           (editor_id, source_id, source_digest, source_revision, target_revision,
            source_approval, unit, strings, author)
           VALUES (%s,%s,%s,%s,%s,%s,%s::jsonb,%s::jsonb,%s) RETURNING id""",
        (head["editor_id"], head["source_id"], head["source_digest"], head["source_revision"],
         head["target_revision"], head["source_approval"], encode(unit), encode(strings), author),
    ).fetchone()["id"]


def edit_strings(strings, edits):
    if not isinstance(edits, dict) or not edits or edits.keys() - strings.keys():
        raise ValueError("Only existing translation keys may be changed")
    updated = strings.copy()
    for key, text in edits.items():
        if not isinstance(text, str) or not text.strip() or len(text) > 4000 or "\x00" in text:
            raise ValueError("Invalid translated text")
        updated[key] = {**strings[key], "translation": text}
    return updated


def catalog(repo, editor_id, author, update=None):
    with repo.connection(write=update is not None) as db:
        head, draft = read_draft(db, editor_id, lock=update is not None)
        if not draft:
            raise FileNotFoundError("Translation catalog is not initialized")
        if update is not None:
            if not isinstance(update, dict) or update.get("version") != draft["id"]:
                raise Conflict("Translation changed in another session")
            strings = edit_strings(draft["strings"], update.get("translations"))
            if strings != draft["strings"]:
                draft["id"] = append_draft(db, head, draft["unit"], strings, author)
                draft["strings"] = strings
        return {"version": draft["id"], "unit": draft["unit"], "strings": draft["strings"]}
