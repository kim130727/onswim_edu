CREATE TABLE studio_revisions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    editor_id TEXT NOT NULL,
    parent_id INTEGER REFERENCES studio_revisions(id),
    approved_base_id INTEGER REFERENCES studio_revisions(id),
    author TEXT NOT NULL,
    reason TEXT NOT NULL,
    format_version INTEGER NOT NULL DEFAULT 1 CHECK (format_version = 1),
    depth INTEGER NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 4),
    digest TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX studio_revision_history ON studio_revisions(editor_id, id);
CREATE INDEX studio_revision_parent ON studio_revisions(parent_id);
CREATE INDEX studio_revision_base ON studio_revisions(approved_base_id);

CREATE TABLE studio_drafts (
    editor_id TEXT NOT NULL,
    author TEXT NOT NULL,
    version TEXT NOT NULL,
    parent_id INTEGER NOT NULL REFERENCES studio_revisions(id),
    approved_base_id INTEGER NOT NULL REFERENCES studio_revisions(id),
    payload TEXT NOT NULL,
    PRIMARY KEY (editor_id, author)
);

CREATE TABLE studio_submissions (
    revision_id INTEGER PRIMARY KEY REFERENCES studio_revisions(id),
    submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE studio_approvals (
    revision_id INTEGER PRIMARY KEY REFERENCES studio_revisions(id),
    reviewer TEXT NOT NULL,
    reason TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    approved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TRIGGER studio_revision_immutable BEFORE UPDATE ON studio_revisions
BEGIN
    SELECT RAISE(ABORT, 'Revisions are immutable');
END;

CREATE TRIGGER studio_approval_immutable BEFORE UPDATE ON studio_approvals
BEGIN
    SELECT RAISE(ABORT, 'Approvals are immutable');
END;

CREATE TRIGGER studio_approval_retained BEFORE DELETE ON studio_approvals
BEGIN
    SELECT RAISE(ABORT, 'Approved snapshots are retained');
END;
