CREATE TABLE studio_rejections (
    revision_id INTEGER PRIMARY KEY REFERENCES studio_submissions(revision_id),
    reviewer TEXT NOT NULL,
    reason TEXT NOT NULL,
    rejected_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TRIGGER studio_rejection_immutable BEFORE UPDATE ON studio_rejections
BEGIN
    SELECT RAISE(ABORT, 'Review decisions are immutable');
END;

CREATE TRIGGER studio_rejection_retained BEFORE DELETE ON studio_rejections
BEGIN
    SELECT RAISE(ABORT, 'Review decisions are retained');
END;
