-- Student practice core schema for Supabase + Cloudflare/B2 student app mode.
-- Scope: student profile (username login), published problem catalog metadata,
-- private answer keys (service_role only), and student practice attempts / daily goal.

create table if not exists public.student_profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    username text not null unique check (char_length(trim(username)) between 2 and 64),
    email text,
    role text not null default 'student' check (role in ('student', 'teacher', 'admin')),
    locale text not null default 'ko' check (locale in ('ko', 'uk')),
    created_at timestamptz not null default clock_timestamp(),
    updated_at timestamptz not null default clock_timestamp()
);

create index if not exists student_profiles_username_lower_idx
    on public.student_profiles (lower(username));

alter table public.student_profiles enable row level security;
revoke all on public.student_profiles from public, anon, authenticated;
grant select, insert, update on public.student_profiles to authenticated;

drop policy if exists student_profiles_select_own on public.student_profiles;
create policy student_profiles_select_own
    on public.student_profiles for select to authenticated
    using (user_id = (select auth.uid()));

drop policy if exists student_profiles_insert_own on public.student_profiles;
create policy student_profiles_insert_own
    on public.student_profiles for insert to authenticated
    with check (user_id = (select auth.uid()) and role = 'student');

drop policy if exists student_profiles_update_own on public.student_profiles;
create policy student_profiles_update_own
    on public.student_profiles for update to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()) and role = 'student');

create table if not exists public.published_problems (
    numeric_id bigint primary key check (numeric_id > 0),
    problem_id text not null unique,
    language text not null default 'ko' check (language in ('ko', 'uk')),
    title text not null,
    grade text,
    category text,
    unit_category text,
    problem_type text,
    topic text,
    sub_unit text,
    revision text not null,
    content_path text not null,
    content_sha256 text not null check (char_length(content_sha256) = 64),
    is_active boolean not null default true,
    published_at timestamptz not null default clock_timestamp()
);

create index if not exists published_problems_catalog_idx
    on public.published_problems (language, is_active, grade, category);

create index if not exists published_problems_unit_idx
    on public.published_problems (language, is_active, grade, unit_category);

alter table public.published_problems enable row level security;
revoke all on public.published_problems from public, anon, authenticated;
grant select on public.published_problems to authenticated;

drop policy if exists published_problems_select_active on public.published_problems;
create policy published_problems_select_active
    on public.published_problems for select to authenticated
    using (is_active = true);

-- Private answer keys: strictly denied for anon and authenticated clients.
-- Only service_role (publish script and grade-practice Edge Function) can read/write.
create table if not exists public.problem_answer_keys (
    problem_numeric_id bigint primary key references public.published_problems(numeric_id) on delete cascade,
    revision text not null,
    answer_spec jsonb not null,
    updated_at timestamptz not null default clock_timestamp()
);

alter table public.problem_answer_keys enable row level security;
revoke all on public.problem_answer_keys from public, anon, authenticated;

create table if not exists public.student_practice_attempts (
    id bigint generated always as identity primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    problem_numeric_id bigint not null references public.published_problems(numeric_id) on delete restrict,
    content_revision text not null,
    submitted_answer jsonb not null,
    is_correct boolean not null,
    kst_date date not null default ((now() at time zone 'Asia/Seoul')::date),
    created_at timestamptz not null default clock_timestamp()
);

create index if not exists student_practice_attempts_goal_idx
    on public.student_practice_attempts (user_id, kst_date, is_correct);

create index if not exists student_practice_attempts_history_idx
    on public.student_practice_attempts (user_id, problem_numeric_id, created_at desc);

alter table public.student_practice_attempts enable row level security;
revoke all on public.student_practice_attempts from public, anon, authenticated;
grant select on public.student_practice_attempts to authenticated;

drop policy if exists student_practice_attempts_select_own on public.student_practice_attempts;
create policy student_practice_attempts_select_own
    on public.student_practice_attempts for select to authenticated
    using (user_id = (select auth.uid()));
