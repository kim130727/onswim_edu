create index review_build_items_build_static_idx on public.review_build_items (build_id, static_id);

create function public.review_can_read_detail(
    target_build_id text,
    target_static_id bigint,
    target_version text
) returns boolean
language sql stable security definer set search_path = '' as $$
    select exists (
        select 1
        from public.review_reviewers reviewer
        join public.review_build_items item
          on item.build_id = target_build_id
         and item.static_id = target_static_id
         and item.version = target_version
        where reviewer.id = (select auth.uid())
          and reviewer.active
          and (
              reviewer.can_review_all or exists (
                  select 1
                  from public.review_assignments assignment
                  where assignment.reviewer_id = reviewer.id
                    and assignment.problem_key = item.problem_key
                    and assignment.language = item.language
                    and assignment.version = item.version
              )
          )
    );
$$;

revoke all on function public.review_can_read_detail(text, bigint, text) from public, anon, authenticated;
grant execute on function public.review_can_read_detail(text, bigint, text) to authenticated;
