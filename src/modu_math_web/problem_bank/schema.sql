CREATE TABLE IF NOT EXISTS problems (
    editor_id TEXT PRIMARY KEY,
    problem_id TEXT NOT NULL,
    language TEXT NOT NULL,
    source_path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    problem_type TEXT NOT NULL,
    current_revision INTEGER NOT NULL,
    FOREIGN KEY (editor_id, current_revision) REFERENCES revisions(editor_id, revision)
        DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX IF NOT EXISTS problem_identity ON problems(problem_id, language);
CREATE INDEX IF NOT EXISTS problem_language ON problems(language, editor_id);

CREATE TABLE IF NOT EXISTS revisions (
    editor_id TEXT NOT NULL REFERENCES problems(editor_id),
    revision INTEGER NOT NULL,
    previous_revision INTEGER,
    digest TEXT NOT NULL,
    artifacts TEXT NOT NULL,
    patches TEXT NOT NULL,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (editor_id, revision),
    FOREIGN KEY (editor_id, previous_revision) REFERENCES revisions(editor_id, revision)
);
CREATE TABLE IF NOT EXISTS source_files (
    path TEXT PRIMARY KEY,
    digest TEXT NOT NULL,
    encoding TEXT,
    bytes BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS problem_files (
    editor_id TEXT NOT NULL REFERENCES problems(editor_id),
    path TEXT NOT NULL REFERENCES source_files(path),
    PRIMARY KEY(editor_id,path)
);
CREATE TABLE IF NOT EXISTS assets (
    editor_id TEXT NOT NULL REFERENCES problems(editor_id),
    path TEXT NOT NULL,
    digest TEXT NOT NULL,
    mime TEXT NOT NULL,
    PRIMARY KEY(editor_id,path)
);
CREATE TABLE IF NOT EXISTS migration_runs (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    mode TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS migration_items (
    run_id INTEGER NOT NULL REFERENCES migration_runs(id),
    path TEXT NOT NULL,
    digest TEXT,
    status TEXT NOT NULL,
    detail TEXT NOT NULL,
    PRIMARY KEY(run_id,path)
);
CREATE TABLE IF NOT EXISTS reviews (
    review_id INTEGER NOT NULL,
    digest TEXT NOT NULL,
    problem_id TEXT NOT NULL,
    language TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    PRIMARY KEY(review_id,digest)
);
CREATE TABLE IF NOT EXISTS feature_requests (
    id INTEGER PRIMARY KEY,
    editor_id TEXT REFERENCES problems(editor_id),
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
PRAGMA user_version=1;
