"""Small, versioned translation drafts in the private Studio schema."""
import re

from .repository import Conflict, digest, encode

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
    if draft:
        changed = {key for key, value in head.items() if draft[key] != value}
        # First opening a new Korean problem seeds its unchanged bank snapshot.
        if changed == {"source_approval"} and draft["source_approval"] is None:
            baseline = db.execute(
                """SELECT 1 FROM onswim_studio.studio_revisions s
                   JOIN problem_bank.revisions r ON r.editor_id=s.editor_id AND r.digest=s.digest
                   WHERE s.id=%s AND s.editor_id=%s AND s.author='problem-bank'
                     AND s.parent_id IS NULL AND s.approved_base_id IS NULL AND r.revision=%s""",
                (head["source_approval"], head["source_id"], head["source_revision"]),
            ).fetchone()
            if baseline:
                changed.clear()
        if changed:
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


def offline_unit(source_id):
    grade = re.search(r"(\d+)학년", source_id)
    unit = re.search(r"/([12])학기_(\d+)단원_([^/]+)/", source_id)
    return {"grade": int(grade[1]) if grade else None,
            "semester": int(unit[1]) if unit else None, "number": int(unit[2]) if unit else None,
            "topic": unit[3] if unit else "", "label": "Українська"}


def check_uk_source(db, draft):
    approved = db.execute(
        """SELECT r.digest FROM onswim_studio.studio_revisions r
           JOIN onswim_studio.studio_approvals a ON a.revision_id=r.id
           WHERE r.editor_id=%s ORDER BY r.id DESC LIMIT 1""",
        (draft["source_id"],),
    ).fetchone()
    if approved and approved["digest"] != draft["source_digest"]:
        raise Conflict("Studio 한국어 승인본이 다릅니다. 최신 원문을 확인하세요.")
    if db.execute("SELECT 1 FROM onswim_studio.locale_drafts WHERE editor_id=%s LIMIT 1",
                  (draft["editor_id"],)).fetchone():
        raise Conflict("온라인 교정본이 이미 있습니다.")


def attach_uk(db, draft, *, postgres):
    """Insert a new UK variant inside the caller's bank transaction. Never update a translation."""
    pid = draft["catalog"]["problem_id"]
    target = draft["editor_id"]
    source = draft["source_id"]
    path = f"locales/uk/{pid}.json"
    raw = encode(draft["artifacts"])
    catalog = encode(draft["catalog"]).encode()
    author = draft["author"]

    def query(sql, args):
        if postgres:
            sql = sql.replace("bank.", "problem_bank.").replace("?", "%s")
        else:
            sql = sql.replace("bank.", "")
        return db.execute(sql, args)

    if postgres:
        db.execute("SELECT pg_advisory_xact_lock(1937012071, hashtext(%s))", ("uk/" + pid,))
        check_uk_source(db, draft)
    if query("""SELECT 1 FROM bank.problems WHERE (language='uk' AND problem_id=?) OR editor_id=?
                UNION ALL SELECT 1 FROM bank.source_files WHERE path=?""", (pid, target, path)).fetchone():
        raise Conflict("기존 우크라이나어 문항이나 번역 파일이 있습니다.")
    original = query("""SELECT f.path, f.bytes, f.digest, r.digest AS revision_digest
        FROM bank.problems p JOIN bank.problem_files pf ON pf.editor_id=p.editor_id
        JOIN bank.source_files f ON f.path=pf.path
        JOIN bank.revisions r ON r.editor_id=p.editor_id AND r.revision=p.current_revision
        WHERE p.editor_id=? AND p.language='ko' AND p.problem_id=? AND f.path LIKE ?"""
        + (" FOR UPDATE OF p" if postgres else ""), (source, pid, "%.dsl.py")).fetchall()
    if (len(original) != 1 or original[0]["revision_digest"] != draft["source_digest"]
            or original[0]["digest"] != draft["dsl_digest"]):
        raise Conflict("온라인 한국어 문항 또는 DSL이 변경되었습니다.")
    if postgres:
        from . import bank_objects, object_storage
        if object_storage.mode() != "local":
            bank_objects.write(raw, bytes(original[0]["bytes"]))
    semantic = draft["artifacts"]["semantic"]
    query("""INSERT INTO bank.problems
        (editor_id,problem_id,language,source_path,title,problem_type,current_revision)
        VALUES (?,?,'uk',?,?,?,1)""",
        (target, pid, "examples/problems/" + target, semantic["metadata"].get("title") or pid,
         semantic["problem_type"]))
    query("""INSERT INTO bank.revisions
        (editor_id,revision,previous_revision,digest,artifacts,patches,actor,reason)
        VALUES (?,1,NULL,?,?,'[]',?,'Offline Ukrainian draft')""",
        (target, digest(raw.encode()), raw, author))
    query("INSERT INTO bank.source_files (path,digest,encoding,bytes) VALUES (?,?,'utf-8',?)",
          (path, digest(catalog), catalog))
    for filename in (original[0]["path"], path):
        query("INSERT INTO bank.problem_files (editor_id,path) VALUES (?,?)", (target, filename))
    if postgres:
        head, previous = read_draft(db, target, lock=True)
        if previous:
            raise Conflict("온라인 교정본이 이미 있습니다.")
        append_draft(db, head, offline_unit(source), draft["catalog"]["strings"], author)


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
