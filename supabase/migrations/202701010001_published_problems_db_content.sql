-- Store sanitized student problem content directly in PostgreSQL (public_content JSONB)
-- and relax problem_id uniqueness to (problem_id, language) per docs/architecture/database.md §6.
-- Eliminates the need to serve hundreds of individual JSON files for standard problems.

alter table public.published_problems
    add column if not exists public_content jsonb;

alter table public.published_problems
    alter column content_path drop not null;

-- Replace single-column problem_id unique constraint with (problem_id, language)
-- so Korean (ko) and Ukrainian (uk) translations of the same problem can coexist.
do $$
declare
    cname text;
begin
    for cname in
        select con.conname
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public'
          and rel.relname = 'published_problems'
          and con.contype = 'u'
          and pg_get_constraintdef(con.oid) = 'UNIQUE (problem_id)'
    loop
        execute format('alter table public.published_problems drop constraint if exists %I', cname);
    end loop;
end $$;

create unique index if not exists published_problems_problem_lang_uidx
    on public.published_problems (problem_id, language);
