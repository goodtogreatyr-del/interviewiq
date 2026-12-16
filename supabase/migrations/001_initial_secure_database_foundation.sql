-- INTERVIEWIQ: Initial secure database foundation
-- Historical migration 001.
-- This file records the initial schema that was manually applied to Supabase.
-- Do not run against the existing project; it is already applied there.
-- No real student data is inserted.

create extension if not exists pgcrypto;

create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  created_at timestamptz not null default now()
);

create table public.college_memberships (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (
    role in ('college_admin', 'placement_head', 'placement_staff', 'student')
  ),
  created_at timestamptz not null default now(),
  unique (college_id, user_id)
);

create table public.student_profiles (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null,
  email text not null,
  specialization text,
  admission_year integer,
  created_at timestamptz not null default now(),
  unique (college_id, email)
);

create table public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  interview_type text not null check (interview_type in ('HR', 'DOMAIN')),
  status text not null default 'scheduled' check (
    status in ('scheduled', 'in_progress', 'completed', 'cancelled')
  ),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, college_id)
);

create table public.assessment_reports (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  interview_id uuid not null,
  overall_score numeric(5, 2) check (overall_score between 0 and 100),
  rubric_scores jsonb not null default '{}'::jsonb,
  feedback text,
  created_at timestamptz not null default now(),
  foreign key (interview_id, college_id)
    references public.interview_sessions(id, college_id) on delete cascade
);

create index idx_memberships_user on public.college_memberships(user_id);
create index idx_memberships_college_role on public.college_memberships(college_id, role);
create index idx_students_college on public.student_profiles(college_id);
create index idx_students_user on public.student_profiles(user_id);
create index idx_interviews_college_status on public.interview_sessions(college_id, status);
create index idx_interviews_student on public.interview_sessions(student_id);
create index idx_reports_college on public.assessment_reports(college_id);

create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated;

create or replace function app_private.has_college_role(
  target_college uuid,
  allowed_roles text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.college_memberships m
    where m.college_id = target_college
      and m.user_id = (select auth.uid())
      and m.role = any(allowed_roles)
  );
$$;

revoke all on function app_private.has_college_role(uuid, text[]) from public;
grant execute on function app_private.has_college_role(uuid, text[]) to authenticated;

alter table public.colleges enable row level security;
alter table public.college_memberships enable row level security;
alter table public.student_profiles enable row level security;
alter table public.interview_sessions enable row level security;
alter table public.assessment_reports enable row level security;

create policy "Members can view their college"
on public.colleges for select to authenticated
using (
  app_private.has_college_role(
    id,
    array['college_admin', 'placement_head', 'placement_staff', 'student']
  )
);

create policy "Users can view permitted memberships"
on public.college_memberships for select to authenticated
using (
  user_id = (select auth.uid())
  or app_private.has_college_role(
    college_id,
    array['college_admin', 'placement_head']
  )
);

create policy "Students and placement team can view profiles"
on public.student_profiles for select to authenticated
using (
  user_id = (select auth.uid())
  or app_private.has_college_role(
    college_id,
    array['college_admin', 'placement_head', 'placement_staff']
  )
);

create policy "Students and placement team can view interviews"
on public.interview_sessions for select to authenticated
using (
  exists (
    select 1
    from public.student_profiles s
    where s.id = student_id
      and s.user_id = (select auth.uid())
  )
  or app_private.has_college_role(
    college_id,
    array['college_admin', 'placement_head', 'placement_staff']
  )
);

create policy "Students and placement team can view reports"
on public.assessment_reports for select to authenticated
using (
  exists (
    select 1
    from public.interview_sessions i
    join public.student_profiles s on s.id = i.student_id
    where i.id = interview_id
      and i.college_id = assessment_reports.college_id
      and s.user_id = (select auth.uid())
  )
  or app_private.has_college_role(
    college_id,
    array['college_admin', 'placement_head', 'placement_staff']
  )
);

-- No client-side INSERT, UPDATE, or DELETE policies in this initial version.
-- Writes are added through validated, server-side workflows.
