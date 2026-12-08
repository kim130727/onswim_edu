-- Allow reviewers to edit/overwrite their own submitted reviews (verdict, note, screenshots)
-- as long as the problem is NOT yet finally approved ('approved').

create or replace function public.review_save(
    assignment_id bigint, expected_version integer, selected_verdict text, review_note text,
    submitted_build text default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
    assignment public.review_assignments;
    reviewer_name text;
    problem_status text;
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
        or (selected_verdict is not null and selected_verdict not in ('fail', 'improve', 'pass')) then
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
        draft_version = draft_version + 1,
        opened_at = clock_timestamp(),
        verdict = case when submitted_build is not null then selected_verdict else verdict end,
        note = case when submitted_build is not null then cleaned_note else note end,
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

create or replace function public.review_add_screenshot(
    assignment_id bigint,
    p_storage_path text,
    p_content_type text,
    p_layout_type text,
    p_container_width integer,
    p_viewport_width integer,
    p_viewport_height integer,
    p_dpr numeric default 1.00,
    p_caption text default ''
) returns public.review_screenshots
language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := (select auth.uid());
    assignment public.review_assignments;
    problem_status text;
    existing_count integer;
    expected_prefix text;
    inserted public.review_screenshots;
begin
    if uid is null or not exists (
        select 1 from public.review_reviewers r where r.id = uid and r.active
    ) then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;

    select * into assignment
    from public.review_assignments
    where id = assignment_id and reviewer_id = uid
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

    expected_prefix := uid::text || '/' || assignment_id::text || '/';
    if p_storage_path is null or left(p_storage_path, char_length(expected_prefix)) <> expected_prefix
        or position('..' in p_storage_path) > 0 then
        raise exception using errcode = '22023', message = 'review_invalid_input';
    end if;

    select count(*) into existing_count
    from public.review_screenshots
    where review_id = assignment_id;
    if existing_count >= 3 then
        raise exception using errcode = '22023', message = 'review_screenshot_limit';
    end if;

    insert into public.review_screenshots (
        review_id, reviewer_id, storage_path, content_type,
        layout_type, container_width, viewport_width, viewport_height,
        device_pixel_ratio, caption
    )
    values (
        assignment_id, uid, p_storage_path, coalesce(nullif(p_content_type, ''), 'image/webp'),
        p_layout_type, p_container_width, p_viewport_width, p_viewport_height,
        greatest(0.5, least(6.0, coalesce(p_dpr, 1.0))),
        left(trim(coalesce(p_caption, '')), 200)
    )
    returning * into inserted;

    return inserted;
end;
$$;

create or replace function public.review_delete_screenshot(
    screenshot_id bigint
) returns text
language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := (select auth.uid());
    target public.review_screenshots;
    assignment public.review_assignments;
    problem_status text;
begin
    if uid is null or not exists (
        select 1 from public.review_reviewers r where r.id = uid and r.active
    ) then
        raise exception using errcode = '42501', message = 'review_assignment_unavailable';
    end if;

    select * into target
    from public.review_screenshots
    where id = screenshot_id and reviewer_id = uid
    for update;
    if not found then
        raise exception using errcode = '42501', message = 'review_screenshot_unavailable';
    end if;

    select * into assignment
    from public.review_assignments
    where id = target.review_id and reviewer_id = uid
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

    delete from public.review_screenshots where id = screenshot_id;
    return target.storage_path;
end;
$$;

revoke all on function
    public.review_save(bigint, integer, text, text, text),
    public.review_add_screenshot(bigint, text, text, text, integer, integer, integer, numeric, text),
    public.review_delete_screenshot(bigint)
    from public, anon, authenticated;

grant execute on function
    public.review_save(bigint, integer, text, text, text),
    public.review_add_screenshot(bigint, text, text, text, integer, integer, integer, numeric, text),
    public.review_delete_screenshot(bigint)
    to authenticated;
