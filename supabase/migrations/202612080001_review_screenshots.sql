-- Review screenshots: Supabase Storage bucket + metadata table + reviewer RPCs

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'review-screenshots',
    'review-screenshots',
    false,
    1572864,
    array['image/webp', 'image/png', 'image/jpeg']
)
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists review_screenshots_storage_select on storage.objects;
create policy review_screenshots_storage_select
    on storage.objects for select to authenticated
    using (
        bucket_id = 'review-screenshots'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1 from public.review_reviewers r
            where r.id = (select auth.uid()) and r.active
        )
    );

drop policy if exists review_screenshots_storage_insert on storage.objects;
create policy review_screenshots_storage_insert
    on storage.objects for insert to authenticated
    with check (
        bucket_id = 'review-screenshots'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1 from public.review_reviewers r
            where r.id = (select auth.uid()) and r.active
        )
    );

drop policy if exists review_screenshots_storage_delete on storage.objects;
create policy review_screenshots_storage_delete
    on storage.objects for delete to authenticated
    using (
        bucket_id = 'review-screenshots'
        and (storage.foldername(name))[1] = (select auth.uid())::text
        and exists (
            select 1 from public.review_reviewers r
            where r.id = (select auth.uid()) and r.active
        )
    );

create table if not exists public.review_screenshots (
    id bigint generated always as identity primary key,
    review_id bigint not null references public.review_assignments(id) on delete cascade,
    reviewer_id uuid not null references public.review_reviewers(id) on delete restrict,
    storage_path text not null unique check (char_length(storage_path) between 1 and 500),
    content_type text not null default 'image/webp' check (content_type in ('image/webp', 'image/png', 'image/jpeg')),
    layout_type text not null check (layout_type in ('desktop', 'tablet', 'mobile')),
    container_width integer not null check (container_width > 0 and container_width <= 10000),
    viewport_width integer not null check (viewport_width > 0 and viewport_width <= 10000),
    viewport_height integer not null check (viewport_height > 0 and viewport_height <= 10000),
    device_pixel_ratio numeric(4, 2) not null default 1.00,
    caption text not null default '' check (char_length(caption) <= 200),
    created_at timestamptz not null default clock_timestamp()
);

create index if not exists review_screenshots_review_idx
    on public.review_screenshots (review_id, id);

alter table public.review_screenshots enable row level security;

revoke all on public.review_screenshots from public, anon, authenticated;
grant select on public.review_screenshots to authenticated;

drop policy if exists review_own_screenshots on public.review_screenshots;
create policy review_own_screenshots
    on public.review_screenshots for select to authenticated
    using (
        reviewer_id = (select auth.uid())
        and exists (
            select 1 from public.review_reviewers r
            where r.id = (select auth.uid()) and r.active
        )
    );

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
    if assignment.submitted_at is not null then
        raise exception using errcode = 'PT409', message = 'review_already_submitted';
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
    if not found or assignment.submitted_at is not null then
        raise exception using errcode = 'PT409', message = 'review_already_submitted';
    end if;

    delete from public.review_screenshots where id = screenshot_id;
    return target.storage_path;
end;
$$;

revoke all on function
    public.review_add_screenshot(bigint, text, text, text, integer, integer, integer, numeric, text),
    public.review_delete_screenshot(bigint)
    from public, anon, authenticated;

grant execute on function
    public.review_add_screenshot(bigint, text, text, text, integer, integer, integer, numeric, text),
    public.review_delete_screenshot(bigint)
    to authenticated;
