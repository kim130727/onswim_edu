create table if not exists public.review_problem_states (
    problem_key text not null,
    language text not null,
    status text not null check (status in ('open', 'fixed_pending_deploy', 'approved')),
    updated_by text not null default '',
    updated_at timestamptz not null default clock_timestamp(),
    note text not null default '' check (char_length(note) <= 1000),
    primary key (problem_key, language)
);

alter table public.review_problem_states enable row level security;

revoke all on public.review_problem_states from public, anon, authenticated;
