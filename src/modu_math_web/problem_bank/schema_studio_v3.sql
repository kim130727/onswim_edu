CREATE TABLE studio_revision_scores (
    revision_id INTEGER PRIMARY KEY REFERENCES studio_revisions(id) ON DELETE CASCADE,
    auto_score INTEGER NOT NULL CHECK (auto_score BETWEEN 0 AND 100),
    auto_breakdown TEXT NOT NULL DEFAULT '{}',
    human_score INTEGER CHECK (human_score BETWEEN 0 AND 100),
    human_rubric TEXT,
    issue_tags TEXT NOT NULL DEFAULT '[]',
    actor_type TEXT NOT NULL DEFAULT 'human' CHECK (actor_type IN ('human', 'mcp')),
    review_ref_id INTEGER,
    scored_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX studio_revision_scores_actor ON studio_revision_scores(actor_type, auto_score);
