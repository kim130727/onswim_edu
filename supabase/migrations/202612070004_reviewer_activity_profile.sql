alter table public.review_reviewers
    add column if not exists avatar_data text
    check (char_length(avatar_data) <= 40000 and avatar_data like 'data:image/jpeg;base64,%');

create index if not exists review_assignments_reviewer_submitted_idx
    on public.review_assignments (reviewer_id, submitted_at desc, id desc)
    where submitted_at is not null;

create index if not exists review_editor_notes_review_idx
    on public.review_editor_notes (review_id, id);
