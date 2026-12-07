create table public.review_reviewers (
    id uuid primary key references auth.users on delete cascade,
    display_name text not null,
    active boolean not null default true
);

create table public.review_builds (
    id text primary key,
    registered_at timestamptz not null default clock_timestamp()
);

create table public.review_build_items (
    build_id text references public.review_builds on delete restrict,
    problem_key text not null,
    language text not null,
    version text not null,
    static_id bigint not null,
    title text not null,
    grade text,
    category text,
    primary key (build_id, problem_key, language)
);

create table public.review_assignments (
    id bigint generated always as identity primary key,
    reviewer_id uuid not null references public.review_reviewers on delete restrict,
    batch text not null,
    build_id text not null,
    problem_key text not null,
    language text not null,
    version text not null,
    static_id bigint not null,
    title text not null,
    original_review_id bigint references public.review_assignments,
    draft_verdict text check (draft_verdict in ('fail', 'improve', 'pass')),
    draft_note text not null default '' check (char_length(draft_note) <= 4000),
    draft_version integer not null default 0,
    opened_at timestamptz,
    verdict text check (verdict in ('fail', 'improve', 'pass')),
    note text check (char_length(note) <= 4000),
    tested_build_id text references public.review_builds,
    submitted_at timestamptz,
    foreign key (build_id, problem_key, language)
        references public.review_build_items (build_id, problem_key, language),
    unique nulls not distinct (reviewer_id, problem_key, language, version, original_review_id)
);

create index on public.review_assignments (problem_key, language, version);

create table public.review_editor_notes (
    id bigint generated always as identity primary key,
    review_id bigint not null references public.review_assignments,
    editor_name text not null,
    note text not null check (char_length(note) between 1 and 4000),
    created_at timestamptz not null default clock_timestamp()
);

alter table public.review_reviewers enable row level security;
alter table public.review_builds enable row level security;
alter table public.review_build_items enable row level security;
alter table public.review_assignments enable row level security;
alter table public.review_editor_notes enable row level security;

revoke all on public.review_reviewers, public.review_builds, public.review_build_items,
    public.review_assignments, public.review_editor_notes from public, anon, authenticated;
grant select on public.review_reviewers, public.review_assignments to authenticated;

create policy review_own_active_profile on public.review_reviewers for select to authenticated
    using (id = (select auth.uid()) and active);
create policy review_own_assignments on public.review_assignments for select to authenticated
    using (reviewer_id = (select auth.uid()) and exists (
        select 1 from public.review_reviewers where id = (select auth.uid()) and active
    ));

create function public.review_open(assignment_id bigint) returns void
language sql security definer set search_path = '' as $$
    update public.review_assignments set opened_at = clock_timestamp()
    where id = assignment_id and reviewer_id = (select auth.uid()) and submitted_at is null
        and exists (select 1 from public.review_reviewers where id = (select auth.uid()) and active);
$$;

create function public.review_save(
    assignment_id bigint, expected_version integer, selected_verdict text, review_note text,
    submitted_build text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    assignment public.review_assignments;
    cleaned_note text := trim(coalesce(review_note, ''));
begin
    select * into assignment from public.review_assignments
    where id = assignment_id and reviewer_id = (select auth.uid())
        and exists (select 1 from public.review_reviewers where id = (select auth.uid()) and active)
    for update;
    if not found then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;
    if assignment.submitted_at is not null then
        if submitted_build = assignment.tested_build_id and selected_verdict = assignment.verdict
            and cleaned_note = assignment.note then
            return assignment.draft_version;
        end if;
        raise exception using errcode = 'PT409', message = 'review_already_submitted';
    end if;
    if expected_version is distinct from assignment.draft_version then
        if submitted_build is null and assignment.draft_version = expected_version + 1
            and selected_verdict is not distinct from assignment.draft_verdict
            and coalesce(review_note, '') = assignment.draft_note then
            return assignment.draft_version;
        end if;
        raise exception using errcode = 'PT409', message = 'review_draft_changed';
    end if;
    if char_length(coalesce(review_note, '')) > 4000 or selected_verdict not in ('fail', 'improve', 'pass') then
        raise exception using errcode = '22023', message = 'review_invalid_input';
    end if;
    if submitted_build is not null then
        if selected_verdict is null or (selected_verdict <> 'pass' and cleaned_note !~ '[^[:space:]]') then
            raise exception using errcode = '22023', message = 'review_verdict_and_note_required';
        end if;
        if not exists (select 1 from public.review_build_items item
            where item.build_id = submitted_build and item.problem_key = assignment.problem_key
                and item.language = assignment.language and item.version = assignment.version) then
            raise exception using errcode = 'PT409', message = 'review_build_mismatch';
        end if;
    end if;
    update public.review_assignments set
        draft_verdict = selected_verdict, draft_note = coalesce(review_note, ''),
        draft_version = draft_version + 1, opened_at = clock_timestamp(),
        verdict = case when submitted_build is not null then selected_verdict end,
        note = case when submitted_build is not null then cleaned_note end,
        tested_build_id = submitted_build,
        submitted_at = case when submitted_build is not null then clock_timestamp() end
    where id = assignment_id returning draft_version into assignment.draft_version;
    return assignment.draft_version;
end;
$$;

revoke all on function public.review_open(bigint), public.review_save(bigint, integer, text, text, text)
    from public, anon, authenticated;
grant execute on function public.review_open(bigint), public.review_save(bigint, integer, text, text, text)
    to authenticated;
