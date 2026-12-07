alter table public.review_reviewers
    add column if not exists can_review_all boolean not null default false;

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

create or replace function public.review_collaborative_status(target_build_id text)
returns table (
    problem_key text,
    language text,
    fail_count integer,
    improve_count integer,
    pass_count integer,
    workflow_status text,
    workflow_updated_by text,
    workflow_note text
)
language sql security definer set search_path = '' as $$
    select
        item.problem_key,
        item.language,
        count(*) filter (where a.verdict = 'fail')::integer as fail_count,
        count(*) filter (where a.verdict = 'improve')::integer as improve_count,
        count(*) filter (where a.verdict = 'pass')::integer as pass_count,
        coalesce(s.status, 'open') as workflow_status,
        coalesce(s.updated_by, '') as workflow_updated_by,
        coalesce(s.note, '') as workflow_note
    from public.review_build_items item
    left join public.review_assignments a
        on a.problem_key = item.problem_key
       and a.language = item.language
       and a.version = item.version
       and a.submitted_at is not null
    left join public.review_problem_states s
        on s.problem_key = item.problem_key
       and s.language = item.language
    where item.build_id = target_build_id
      and exists (
          select 1 from public.review_reviewers r
          where r.id = (select auth.uid()) and r.active
      )
    group by item.problem_key, item.language, s.status, s.updated_by, s.note;
$$;

create or replace function public.review_ensure_assignment(
    target_build_id text,
    target_problem_key text,
    target_language text
) returns public.review_assignments
language plpgsql security definer set search_path = '' as $$
declare
    reviewer public.review_reviewers;
    item public.review_build_items;
    assignment public.review_assignments;
begin
    select * into reviewer
    from public.review_reviewers
    where id = (select auth.uid()) and active;
    if not found then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;

    select * into item
    from public.review_build_items
    where build_id = target_build_id
      and problem_key = target_problem_key
      and language = target_language;
    if not found then
        raise exception using errcode = 'PT409', message = 'review_build_mismatch';
    end if;

    select * into assignment
    from public.review_assignments
    where reviewer_id = reviewer.id
      and problem_key = item.problem_key
      and language = item.language
      and version = item.version
    order by (submitted_at is null) desc, id desc
    limit 1;

    if found then
        if assignment.submitted_at is null then
            update public.review_assignments
            set opened_at = clock_timestamp()
            where id = assignment.id
            returning * into assignment;
        end if;
        return assignment;
    end if;

    if not reviewer.can_review_all then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;

    insert into public.review_assignments
        (reviewer_id, batch, build_id, problem_key, language, version, static_id, title, opened_at)
    values
        (reviewer.id, '전체 협업 검토', item.build_id, item.problem_key, item.language,
         item.version, item.static_id, item.title, clock_timestamp())
    on conflict (reviewer_id, problem_key, language, version, original_review_id)
    do update set opened_at = coalesce(public.review_assignments.opened_at, clock_timestamp())
    returning * into assignment;

    return assignment;
end;
$$;

create or replace function public.review_save(
    assignment_id bigint, expected_version integer, selected_verdict text, review_note text,
    submitted_build text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    assignment public.review_assignments;
    reviewer_name text;
    cleaned_note text := trim(coalesce(review_note, ''));
begin
    select r.display_name into reviewer_name
    from public.review_reviewers r
    where r.id = (select auth.uid()) and r.active;
    if not found then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;

    select * into assignment from public.review_assignments
    where id = assignment_id and reviewer_id = (select auth.uid())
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

    if submitted_build is not null then
        if selected_verdict = 'pass' then
            update public.review_problem_states
            set status = 'approved',
                updated_by = coalesce(reviewer_name, ''),
                updated_at = clock_timestamp(),
                note = left(coalesce(nullif(cleaned_note, ''), '검토자 수정 확인 확정'), 1000)
            where problem_key = assignment.problem_key
              and language = assignment.language
              and status = 'fixed_pending_deploy';
        else
            update public.review_problem_states
            set status = 'open',
                updated_by = coalesce(reviewer_name, ''),
                updated_at = clock_timestamp(),
                note = left(coalesce(nullif(cleaned_note, ''), note), 1000)
            where problem_key = assignment.problem_key
              and language = assignment.language
              and status = 'fixed_pending_deploy';
        end if;
    end if;

    return assignment.draft_version;
end;
$$;

revoke all on function
    public.review_collaborative_status(text),
    public.review_ensure_assignment(text, text, text),
    public.review_save(bigint, integer, text, text, text)
    from public, anon, authenticated;

grant execute on function
    public.review_collaborative_status(text),
    public.review_ensure_assignment(text, text, text),
    public.review_save(bigint, integer, text, text, text)
    to authenticated;
