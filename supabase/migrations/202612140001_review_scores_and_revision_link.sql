-- Link review build items to Studio revisions and store structured review scores & issue tags.

alter table public.review_build_items
    add column if not exists studio_revision_id bigint;

create index if not exists review_build_items_studio_revision_idx
    on public.review_build_items (studio_revision_id)
    where studio_revision_id is not null;

alter table public.review_assignments
    add column if not exists draft_issue_tags text[] not null default '{}',
    add column if not exists draft_rubric_scores jsonb,
    add column if not exists draft_human_score integer check (draft_human_score between 0 and 100),
    add column if not exists issue_tags text[] not null default '{}',
    add column if not exists rubric_scores jsonb,
    add column if not exists human_score integer check (human_score between 0 and 100),
    add column if not exists viewport_width integer check (viewport_width between 200 and 10000);

create or replace function public.review_save(
    assignment_id bigint,
    expected_version integer,
    selected_verdict text,
    review_note text,
    submitted_build text default null,
    p_issue_tags text[] default null,
    p_rubric_scores jsonb default null,
    p_human_score integer default null,
    p_viewport_width integer default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    assignment public.review_assignments;
    reviewer_name text;
    problem_status text;
    cleaned_note text := trim(coalesce(review_note, ''));
    normalized_tags text[] := coalesce(p_issue_tags, '{}');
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

    select s.status into problem_status
    from public.review_problem_states s
    where s.problem_key = assignment.problem_key
      and s.language = assignment.language;
    if problem_status = 'approved' then
        raise exception using errcode = 'PT409', message = 'review_already_approved';
    end if;

    if expected_version is distinct from assignment.draft_version then
        if submitted_build is null and assignment.draft_version = expected_version + 1
            and selected_verdict is not distinct from assignment.draft_verdict
            and coalesce(review_note, '') = assignment.draft_note then
            return assignment.draft_version;
        end if;
        if submitted_build is not null and assignment.submitted_at is not null
            and submitted_build = assignment.tested_build_id
            and selected_verdict = assignment.verdict
            and cleaned_note = assignment.note then
            return assignment.draft_version;
        end if;
        raise exception using errcode = 'PT409', message = 'review_draft_changed';
    end if;

    if char_length(coalesce(review_note, '')) > 4000
        or (selected_verdict is not null and selected_verdict not in ('fail', 'improve', 'pass'))
        or (p_human_score is not null and (p_human_score < 0 or p_human_score > 100))
        or (p_viewport_width is not null and (p_viewport_width < 200 or p_viewport_width > 10000))
        or coalesce(array_length(normalized_tags, 1), 0) > 12 then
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
        draft_verdict = selected_verdict,
        draft_note = coalesce(review_note, ''),
        draft_issue_tags = case when p_issue_tags is not null then normalized_tags else draft_issue_tags end,
        draft_rubric_scores = case
            when p_rubric_scores is not null then p_rubric_scores
            when selected_verdict <> 'pass' and draft_verdict = 'pass' and draft_human_score = 100 then null
            else draft_rubric_scores
        end,
        draft_human_score = case
            when p_human_score is not null then p_human_score
            when selected_verdict <> 'pass' and draft_verdict = 'pass' and draft_human_score = 100 then null
            else draft_human_score
        end,
        draft_version = draft_version + 1,
        opened_at = clock_timestamp(),
        verdict = case when submitted_build is not null then selected_verdict else verdict end,
        note = case when submitted_build is not null then cleaned_note else note end,
        issue_tags = case when submitted_build is not null then coalesce(p_issue_tags, draft_issue_tags, '{}') else issue_tags end,
        rubric_scores = case
            when submitted_build is not null then
                case
                    when p_rubric_scores is not null then p_rubric_scores
                    when selected_verdict <> 'pass' and verdict = 'pass' and human_score = 100 then null
                    else draft_rubric_scores
                end
            else rubric_scores
        end,
        human_score = case
            when submitted_build is not null then
                case
                    when p_human_score is not null then p_human_score
                    when selected_verdict <> 'pass' and verdict = 'pass' and human_score = 100 then null
                    else draft_human_score
                end
            else human_score
        end,
        viewport_width = case when p_viewport_width is not null then p_viewport_width else viewport_width end,
        tested_build_id = case when submitted_build is not null then submitted_build else tested_build_id end,
        submitted_at = case when submitted_build is not null then clock_timestamp() else submitted_at end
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

revoke all on function public.review_save(bigint, integer, text, text, text, text[], jsonb, integer, integer)
    from public, anon, authenticated;
grant execute on function public.review_save(bigint, integer, text, text, text, text[], jsonb, integer, integer)
    to authenticated;

create or replace function public.review_previous_context(assignment_id bigint)
returns table (
    previous_id bigint,
    verdict text,
    human_score integer,
    rubric_scores jsonb,
    issue_tags text[],
    note text,
    submitted_at timestamptz
)
language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := (select auth.uid());
    orig_id bigint;
begin
    if uid is null or not exists (
        select 1 from public.review_reviewers r where r.id = uid and r.active
    ) then
        return;
    end if;

    select a.original_review_id into orig_id
    from public.review_assignments a
    where a.id = assignment_id and a.reviewer_id = uid;

    if orig_id is null then
        return;
    end if;

    return query
    select p.id, p.verdict, p.human_score, p.rubric_scores, p.issue_tags, p.note, p.submitted_at
    from public.review_assignments p
    where p.id = orig_id;
end;
$$;

revoke all on function public.review_previous_context(bigint) from public, anon, authenticated;
grant execute on function public.review_previous_context(bigint) to authenticated;
