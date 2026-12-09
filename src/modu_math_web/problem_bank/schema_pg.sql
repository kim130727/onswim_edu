CREATE SCHEMA IF NOT EXISTS problem_bank;

CREATE TABLE IF NOT EXISTS problem_bank.problems (
    editor_id TEXT PRIMARY KEY,
    problem_id TEXT NOT NULL,
    language TEXT NOT NULL,
    source_path TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    problem_type TEXT NOT NULL,
    current_revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pb_problem_identity ON problem_bank.problems(problem_id, language);
CREATE INDEX IF NOT EXISTS pb_problem_language ON problem_bank.problems(language, editor_id);

CREATE TABLE IF NOT EXISTS problem_bank.revisions (
    editor_id TEXT NOT NULL REFERENCES problem_bank.problems(editor_id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    previous_revision INTEGER,
    digest TEXT NOT NULL,
    artifacts TEXT NOT NULL,
    patches TEXT NOT NULL,
    actor TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (editor_id, revision),
    FOREIGN KEY (editor_id, previous_revision) REFERENCES problem_bank.revisions(editor_id, revision)
);

CREATE TABLE IF NOT EXISTS problem_bank.source_files (
    path TEXT PRIMARY KEY,
    digest TEXT NOT NULL,
    encoding TEXT,
    bytes BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS problem_bank.problem_files (
    editor_id TEXT NOT NULL REFERENCES problem_bank.problems(editor_id) ON DELETE CASCADE,
    path TEXT NOT NULL REFERENCES problem_bank.source_files(path) ON DELETE CASCADE,
    PRIMARY KEY (editor_id, path)
);

CREATE TABLE IF NOT EXISTS problem_bank.assets (
    editor_id TEXT NOT NULL REFERENCES problem_bank.problems(editor_id) ON DELETE CASCADE,
    path TEXT NOT NULL,
    digest TEXT NOT NULL,
    mime TEXT NOT NULL,
    PRIMARY KEY (editor_id, path)
);

CREATE TABLE IF NOT EXISTS problem_bank.reviews (
    review_id INTEGER NOT NULL,
    digest TEXT NOT NULL,
    problem_id TEXT NOT NULL,
    language TEXT NOT NULL,
    snapshot TEXT NOT NULL,
    PRIMARY KEY (review_id, digest)
);

CREATE TABLE IF NOT EXISTS problem_bank.feature_requests (
    id BIGSERIAL PRIMARY KEY,
    editor_id TEXT REFERENCES problem_bank.problems(editor_id) ON DELETE SET NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
