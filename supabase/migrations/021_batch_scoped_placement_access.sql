-- INTERVIEWIQ: College batch model and placement-staff batch-scoped access.
-- Migration 021. Existing student profiles remain valid with a NULL batch_id until
-- an authorized college administrator assigns them to a batch.
--
-- Security model:
--   * college_admin / placement_head: institution-wide access.
--   * placement_staff: only students in explicitly assigned batches.
--   * student: own profile, sessions, reports, and own batch metadata only.
--   * No direct client-side writes to batch or assignment tables; use validated RPCs.

create table if not exists public.college_batches (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  start_year integer,
  end_year integer,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint college_batches_year_range_check
    check (
      (start_year is null and end_year is null)
      or (start_year is not null and end_year is not null and end_year >= start_year)
    ),
  constraint college_batches_id_college_id_key unique (id, college_id),
  constraint college_batches_college_name_key unique (college_id, name)
);

alter table public.student_profiles
  add column if not exists batch_id uuid;

do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'student_profiles_batch_college_fkey'
      and conrelid = 'public.student_profiles'::regclass
  ) then
    alter table public.student_profiles
      add constraint student_profiles_batch_college_fkey
      foreign key (batch_id, college_id)
      references public.college_batches (id, college_id)
      on delete restrict;
  end if;
end
$migration$;

create table if not exists public.placement_staff_batch_assignments (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  batch_id uuid not null,
  staff_user_id uuid not null,
  assigned_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint placement_staff_batch_assignments_batch_fkey
    foreign key (batch_id, college_id)
    references public.college_batches(id, college_id)
    on delete cascade,
  constraint placement_staff_batch_assignments_staff_fkey
    foreign key (college_id, staff_user_id)
    references public.college_memberships(college_id, user_id)
    on delete cascade,
  constraint placement_staff_batch_assignments_unique
    unique (college_id, batch_id, staff_user_id)
);

create index if not exists idx_college_batches_college
  on public.college_batches(college_id, name);

create index if not exists idx_student_profiles_batch_college
  on public.student_profiles(batch_id, college_id);

create index if not exists idx_staff_batch_assignments_staff
  on public.placement_staff_batch_assignments(college_id, staff_user_id);

create index if not exists idx_staff_batch_assignments_batch
  on public.placement_staff_batch_assignments(college_id, batch_id);

alter table public.college_batches enable row level security;
alter table public.placement_staff_batch_assignments enable row level security;

-- Helpers live in a non-exposed schema and use fixed search_path.
create or replace function app_private.is_staff_assigned_to_batch(
  target_college uuid,
  target_batch uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.placement_staff_batch_assignments a
    join public.college_memberships m
      on m.college_id = a.college_id
     and m.user_id = a.staff_user_id
     and m.role = 'placement_staff'
    where a.college_id = target_college
      and a.batch_id = target_batch
      and a.staff_user_id = (select auth.uid())
  );
$function$;

create or replace function app_private.is_student_assigned_to_batch(
  target_college uuid,
  target_batch uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.student_profiles s
    join public.college_memberships m
      on m.college_id = s.college_id
     and m.user_id = s.user_id
     and m.role = 'student'
    where s.college_id = target_college
      and s.batch_id = target_batch
      and s.user_id = (select auth.uid())
  );
$function$;

create or replace function app_private.can_access_student(
  target_student uuid,
  target_college uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.student_profiles s
    where s.id = target_student
      and s.college_id = target_college
      and (
        (
          s.user_id = (select auth.uid())
          and app_private.has_college_role(target_college, array['student'])
        )
        or app_private.has_college_role(target_college, array['college_admin', 'placement_head'])
        or (
          s.batch_id is not null
          and app_private.is_staff_assigned_to_batch(target_college, s.batch_id)
        )
      )
  );
$function$;

revoke all on function app_private.is_staff_assigned_to_batch(uuid, uuid) from public, anon;
revoke all on function app_private.is_student_assigned_to_batch(uuid, uuid) from public, anon;
revoke all on function app_private.can_access_student(uuid, uuid) from public, anon;
grant execute on function app_private.is_staff_assigned_to_batch(uuid, uuid) to authenticated;
grant execute on function app_private.is_student_assigned_to_batch(uuid, uuid) to authenticated;
grant execute on function app_private.can_access_student(uuid, uuid) to authenticated;

-- Batch metadata is visible only to institution leaders, assigned staff, or
-- students who belong to that exact batch.
drop policy if exists "College members can view batches" on public.college_batches;
create policy "Authorized members can view batches"
on public.college_batches
for select
to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head'])
  or app_private.is_staff_assigned_to_batch(college_id, id)
  or app_private.is_student_assigned_to_batch(college_id, id)
);

-- Assignment rows are visible only to institution leaders and the assigned staff member.
drop policy if exists "Leaders and assigned staff can view assignments" on public.placement_staff_batch_assignments;
create policy "Leaders and assigned staff can view assignments"
on public.placement_staff_batch_assignments
for select
to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head'])
  or staff_user_id = (select auth.uid())
);

grant select on public.college_batches to authenticated;
grant select on public.placement_staff_batch_assignments to authenticated;
revoke insert, update, delete, truncate, references, trigger, maintain
on public.college_batches, public.placement_staff_batch_assignments
from anon, authenticated;

-- Replace broad same-college staff access with assigned-batch access.
drop policy if exists "Students and placement team can view profiles" on public.student_profiles;
create policy "Users can view authorized student profiles"
on public.student_profiles
for select
to authenticated
using (app_private.can_access_student(id, college_id));

drop policy if exists "Students and placement team can view interviews" on public.interview_sessions;
create policy "Users can view authorized interview sessions"
on public.interview_sessions
for select
to authenticated
using (app_private.can_access_student(student_id, college_id));

drop policy if exists "Students and placement team can view reports" on public.assessment_reports;
create policy "Users can view authorized assessment reports"
on public.assessment_reports
for select
to authenticated
using (
  exists (
    select 1
    from public.interview_sessions i
    where i.id = assessment_reports.interview_id
      and i.college_id = assessment_reports.college_id
      and app_private.can_access_student(i.student_id, i.college_id)
  )
);

-- Institution leaders create batches.
create or replace function public.create_college_batch(
  p_college_id uuid,
  p_name text,
  p_start_year integer default null,
  p_end_year integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_batch_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not app_private.has_college_role(p_college_id, array['college_admin', 'placement_head']) then
    raise exception 'Not authorized to create batches';
  end if;

  if p_name is null or length(trim(p_name)) < 2 or length(trim(p_name)) > 80 then
    raise exception 'Batch name must be between 2 and 80 characters';
  end if;

  if (p_start_year is null) <> (p_end_year is null)
     or (p_start_year is not null and p_end_year < p_start_year)
     or (p_start_year is not null and (p_start_year < 2000 or p_end_year > 2200)) then
    raise exception 'Invalid batch year range';
  end if;

  insert into public.college_batches (college_id, name, start_year, end_year, created_by)
  values (p_college_id, trim(p_name), p_start_year, p_end_year, auth.uid())
  returning id into v_batch_id;

  return v_batch_id;
end;
$function$;

-- Institution leaders assign or unassign one student to a batch.
create or replace function public.set_student_batch(
  p_college_id uuid,
  p_student_id uuid,
  p_batch_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not app_private.has_college_role(p_college_id, array['college_admin', 'placement_head']) then
    raise exception 'Not authorized to change student batch';
  end if;

  if not exists (
    select 1 from public.student_profiles s
    where s.id = p_student_id and s.college_id = p_college_id
  ) then
    raise exception 'Student does not belong to this college';
  end if;

  if p_batch_id is not null and not exists (
    select 1 from public.college_batches b
    where b.id = p_batch_id and b.college_id = p_college_id
  ) then
    raise exception 'Batch does not belong to this college';
  end if;

  update public.student_profiles
  set batch_id = p_batch_id
  where id = p_student_id and college_id = p_college_id;
end;
$function$;

-- Institution leaders assign/unassign a placement staff member to one batch.
create or replace function public.set_staff_batch_assignment(
  p_college_id uuid,
  p_staff_user_id uuid,
  p_batch_id uuid,
  p_assigned boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not app_private.has_college_role(p_college_id, array['college_admin', 'placement_head']) then
    raise exception 'Not authorized to manage staff assignments';
  end if;

  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id
      and m.user_id = p_staff_user_id
      and m.role = 'placement_staff'
  ) then
    raise exception 'Target user is not placement staff in this college';
  end if;

  if not exists (
    select 1 from public.college_batches b
    where b.id = p_batch_id and b.college_id = p_college_id
  ) then
    raise exception 'Batch does not belong to this college';
  end if;

  if coalesce(p_assigned, true) then
    insert into public.placement_staff_batch_assignments (
      college_id, batch_id, staff_user_id, assigned_by
    )
    values (p_college_id, p_batch_id, p_staff_user_id, auth.uid())
    on conflict (college_id, batch_id, staff_user_id) do nothing;
  else
    delete from public.placement_staff_batch_assignments
    where college_id = p_college_id
      and batch_id = p_batch_id
      and staff_user_id = p_staff_user_id;
  end if;
end;
$function$;

revoke all on function public.create_college_batch(uuid, text, integer, integer) from public, anon;
revoke all on function public.set_student_batch(uuid, uuid, uuid) from public, anon;
revoke all on function public.set_staff_batch_assignment(uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.create_college_batch(uuid, text, integer, integer) to authenticated;
grant execute on function public.set_student_batch(uuid, uuid, uuid) to authenticated;
grant execute on function public.set_staff_batch_assignment(uuid, uuid, uuid, boolean) to authenticated;
