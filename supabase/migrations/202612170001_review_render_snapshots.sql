-- Structured render layout snapshots for Before/After review comparison and MCP authoring training.
-- Stores measured DOM layout geometry + sanitized figure SVGs + deterministic metrics per review.

create table if not exists public.review_render_snapshots (
    id bigint generated always as identity primary key,
    review_id bigint not null references public.review_assignments(id) on delete cascade,
    reviewer_id uuid not null references public.review_reviewers(id) on delete restrict,
    problem_key text not null,
    language text not null,
    version text not null,
    studio_revision_id bigint,
    stage text not null check (stage in ('before', 'after', 'manual')),
    layout_type text not null check (layout_type in ('desktop', 'tablet', 'mobile')),
    container_width integer not null check (container_width > 0 and container_width <= 10000),
    snapshot_hash text not null check (char_length(snapshot_hash) between 8 and 128),
    snapshot jsonb not null,
    metrics jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default clock_timestamp(),
    constraint review_render_snapshots_unique_hash unique (review_id, stage, snapshot_hash)
);

create index if not exists review_render_snapshots_review_idx
    on public.review_render_snapshots (review_id, stage, created_at desc);

create index if not exists review_render_snapshots_problem_idx
    on public.review_render_snapshots (problem_key, language, version);

create index if not exists review_render_snapshots_revision_idx
    on public.review_render_snapshots (studio_revision_id)
    where studio_revision_id is not null;

alter table public.review_render_snapshots enable row level security;

revoke all on public.review_render_snapshots from public, anon, authenticated;
grant select on public.review_render_snapshots to authenticated;

drop policy if exists review_own_render_snapshots on public.review_render_snapshots;
create policy review_own_render_snapshots
    on public.review_render_snapshots for select to authenticated
    using (
        reviewer_id = (select auth.uid())
        and exists (
            select 1 from public.review_reviewers r
            where r.id = (select auth.uid()) and r.active
        )
    );

create or replace function public.review_save_render_snapshot(
    assignment_id bigint,
    p_stage text,
    p_layout_type text,
    p_container_width integer,
    p_snapshot_hash text,
    p_snapshot jsonb,
    p_metrics jsonb default '{}'::jsonb
) returns public.review_render_snapshots
language plpgsql security definer set search_path = '' as $$
declare
    uid uuid := (select auth.uid());
    assignment public.review_assignments;
    problem_status text;
    linked_revision_id bigint;
    snapshot_text text;
    saved public.review_render_snapshots;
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

    if p_stage not in ('before', 'after', 'manual')
        or p_layout_type not in ('desktop', 'tablet', 'mobile')
        or p_container_width is null or p_container_width <= 0 or p_container_width > 10000
        or p_snapshot_hash is null or char_length(p_snapshot_hash) not between 8 and 128
        or p_snapshot is null or jsonb_typeof(p_snapshot) <> 'object' then
        raise exception using errcode = '22023', message = 'review_invalid_input';
    end if;

    snapshot_text := p_snapshot::text;
    if octet_length(snapshot_text) > 65536
        or position('data:image/' in lower(snapshot_text)) > 0 then
        raise exception using errcode = '22023', message = 'review_render_snapshot_invalid';
    end if;

    select i.studio_revision_id into linked_revision_id
    from public.review_build_items i
    where i.build_id = coalesce(assignment.tested_build_id, assignment.build_id)
      and i.problem_key = assignment.problem_key
      and i.language = assignment.language
    limit 1;

    insert into public.review_render_snapshots (
        review_id, reviewer_id, problem_key, language, version, studio_revision_id,
        stage, layout_type, container_width, snapshot_hash, snapshot, metrics
    )
    values (
        assignment_id, uid, assignment.problem_key, assignment.language, assignment.version,
        linked_revision_id, p_stage, p_layout_type, p_container_width,
        p_snapshot_hash, p_snapshot, coalesce(p_metrics, '{}'::jsonb)
    )
    on conflict (review_id, stage, snapshot_hash) do update
        set studio_revision_id = coalesce(excluded.studio_revision_id, public.review_render_snapshots.studio_revision_id),
            metrics = excluded.metrics,
            created_at = clock_timestamp()
    returning * into saved;

    return saved;
end;
$$;

revoke all on function
    public.review_save_render_snapshot(bigint, text, text, integer, text, jsonb, jsonb)
    from public, anon, authenticated;

grant execute on function
    public.review_save_render_snapshot(bigint, text, text, integer, text, jsonb, jsonb)
    to authenticated;

-- Training dataset view pairing Before (original review) and After (fix-check review) render snapshots.
create or replace view public.review_render_diff_pairs as
select
    after_a.id as after_review_id,
    before_a.id as before_review_id,
    after_a.problem_key,
    after_a.language,
    before_a.version as before_version,
    after_a.version as after_version,
    before_s.studio_revision_id as before_studio_revision_id,
    after_s.studio_revision_id as after_studio_revision_id,
    before_a.verdict as before_verdict,
    after_a.verdict as after_verdict,
    before_a.human_score as before_human_score,
    after_a.human_score as after_human_score,
    before_a.issue_tags as before_issue_tags,
    after_a.issue_tags as after_issue_tags,
    before_a.note as before_note,
    after_a.note as after_note,
    before_s.layout_type as before_layout_type,
    after_s.layout_type as after_layout_type,
    before_s.container_width as before_container_width,
    after_s.container_width as after_container_width,
    before_s.snapshot as before_render_snapshot,
    after_s.snapshot as after_render_snapshot,
    before_s.metrics as before_render_metrics,
    after_s.metrics as after_render_metrics,
    after_a.submitted_at as resolved_at
from public.review_assignments after_a
join public.review_assignments before_a
    on before_a.id = after_a.original_review_id
left join lateral (
    select s.*
    from public.review_render_snapshots s
    where s.review_id = before_a.id
    order by (s.stage = 'before') desc, s.created_at desc
    limit 1
) before_s on true
left join lateral (
    select s.*
    from public.review_render_snapshots s
    where s.review_id = after_a.id
    order by (s.stage = 'after') desc, s.created_at desc
    limit 1
) after_s on true
where after_a.original_review_id is not null
  and after_a.submitted_at is not null;

revoke all on public.review_render_diff_pairs from public, anon, authenticated;
