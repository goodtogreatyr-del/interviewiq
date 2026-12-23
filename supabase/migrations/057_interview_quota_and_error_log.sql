-- INTERVIEWIQ migration 057: interview quotas and an in-app error log.
--
-- 1) Quotas. Every voice interview costs real money at OpenAI, and nothing stopped one student from running
--    them all night. Each student now gets a fixed number of HR and Domain interviews (5 each by default).
--    The limit is enforced by a trigger on interview_sessions, so it holds whichever code path inserts a row.
--    A failed start that recorded nothing is not counted against the student.
-- 2) Error log. The app had no way to see failures; the team only heard about them from students.
--    Errors are written to app_errors through a security-definer function and read on the workspace
--    health page by the college's admin or placement head.

-- ---------------------------------------------------------------- quotas
alter table public.colleges add column if not exists hr_interview_limit integer;
alter table public.colleges add column if not exists domain_interview_limit integer;
update public.colleges set hr_interview_limit = coalesce(hr_interview_limit, 5), domain_interview_limit = coalesce(domain_interview_limit, 5);
alter table public.colleges alter column hr_interview_limit set default 5;
alter table public.colleges alter column domain_interview_limit set default 5;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'colleges_interview_limit_check') then
    alter table public.colleges add constraint colleges_interview_limit_check
      check ((hr_interview_limit is null or hr_interview_limit between 0 and 100)
         and (domain_interview_limit is null or domain_interview_limit between 0 and 100));
  end if;
end;
$$;

-- the placement team can top a student up without raising the limit for everyone
alter table public.student_profiles add column if not exists extra_hr_interviews integer not null default 0;
alter table public.student_profiles add column if not exists extra_domain_interviews integer not null default 0;

-- An attempt counts when it produced something: a completed interview, a transcript, or a session started
-- in the last two hours (so a student cannot open ten tabs at once). Empty abandoned rows do not count.
create or replace function app_private.interview_attempts(p_student uuid, p_college uuid, p_type text)
returns integer
language sql
stable
security definer
set search_path = ''
as $function$
  select count(*)::integer
  from public.interview_sessions i
  where i.student_id = p_student
    and i.college_id = p_college
    and i.interview_type = p_type
    and (i.status = 'completed'
         or jsonb_array_length(coalesce(i.transcript, '[]'::jsonb)) > 0
         or i.started_at > now() - interval '2 hours');
$function$;

create or replace function app_private.enforce_interview_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_limit integer;
  v_extra integer;
  v_used integer;
begin
  if new.interview_type = 'HR' then
    select c.hr_interview_limit into v_limit from public.colleges c where c.id = new.college_id;
    select coalesce(s.extra_hr_interviews, 0) into v_extra from public.student_profiles s where s.id = new.student_id;
  else
    select c.domain_interview_limit into v_limit from public.colleges c where c.id = new.college_id;
    select coalesce(s.extra_domain_interviews, 0) into v_extra from public.student_profiles s where s.id = new.student_id;
  end if;

  if v_limit is null then
    return new; -- no limit set for this college
  end if;

  v_used := app_private.interview_attempts(new.student_id, new.college_id, new.interview_type);
  if v_used >= v_limit + coalesce(v_extra, 0) then
    raise exception 'You have used all % practice interviews of this type. Ask your placement team if you need more.', v_limit + coalesce(v_extra, 0)
      using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_enforce_interview_quota on public.interview_sessions;
create trigger trg_enforce_interview_quota
  before insert on public.interview_sessions
  for each row execute function app_private.enforce_interview_quota();

-- what the student portal shows before they press start
create or replace function public.get_my_interview_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_student uuid;
  v_hr_limit integer;
  v_dom_limit integer;
  v_hr_extra integer;
  v_dom_extra integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() and m.role = 'student' order by m.created_at limit 1;
  if v_college is null then
    raise exception 'Active student membership required';
  end if;
  select s.id, coalesce(s.extra_hr_interviews, 0), coalesce(s.extra_domain_interviews, 0)
    into v_student, v_hr_extra, v_dom_extra
  from public.student_profiles s where s.user_id = auth.uid() and s.college_id = v_college limit 1;
  if v_student is null then
    raise exception 'Student profile not found';
  end if;
  select c.hr_interview_limit, c.domain_interview_limit into v_hr_limit, v_dom_limit
  from public.colleges c where c.id = v_college;

  return jsonb_build_object(
    'hr', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'HR'),
      'limit', case when v_hr_limit is null then null else v_hr_limit + v_hr_extra end),
    'domain', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'DOMAIN'),
      'limit', case when v_dom_limit is null then null else v_dom_limit + v_dom_extra end));
end;
$function$;

revoke all on function public.get_my_interview_quota() from public, anon;
grant execute on function public.get_my_interview_quota() to authenticated;

-- a college admin or placement head can top up one student
create or replace function public.grant_extra_interviews(p_student_id uuid, p_track text, p_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_track not in ('HR', 'DOMAIN') then
    raise exception 'Track must be HR or DOMAIN';
  end if;
  if p_count is null or p_count < 0 or p_count > 50 then
    raise exception 'Extra interviews must be between 0 and 50';
  end if;
  select s.college_id into v_college from public.student_profiles s where s.id = p_student_id;
  if v_college is null then
    raise exception 'Student not found';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = v_college and m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head')
  ) then
    raise exception 'Only a college admin or placement head can grant extra interviews';
  end if;

  if p_track = 'HR' then
    update public.student_profiles set extra_hr_interviews = p_count where id = p_student_id;
  else
    update public.student_profiles set extra_domain_interviews = p_count where id = p_student_id;
  end if;
end;
$function$;

revoke all on function public.grant_extra_interviews(uuid, text, integer) from public, anon;
grant execute on function public.grant_extra_interviews(uuid, text, integer) to authenticated;

-- ---------------------------------------------------------------- error log
create table if not exists public.app_errors (
  id uuid primary key default gen_random_uuid(),
  college_id uuid references public.colleges(id) on delete set null,
  user_id uuid,
  source text not null check (source in ('server', 'client')),
  area text not null,
  message text not null,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists idx_app_errors_created on public.app_errors(created_at desc);
create index if not exists idx_app_errors_college on public.app_errors(college_id, created_at desc);

alter table public.app_errors enable row level security;
revoke all on public.app_errors from anon, public;
grant select on public.app_errors to authenticated;

drop policy if exists "Leaders read their college errors" on public.app_errors;
create policy "Leaders read their college errors" on public.app_errors for select to authenticated
using (
  exists (select 1 from public.platform_admins p where p.user_id = auth.uid())
  or (college_id is not null and exists (
    select 1 from public.college_memberships m
    where m.college_id = app_errors.college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head')))
);

create or replace function public.log_app_error(p_source text, p_area text, p_message text, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_recent integer;
begin
  if auth.uid() is null then
    return; -- signed-out noise is not worth storing
  end if;
  if p_source not in ('server', 'client') then
    return;
  end if;

  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() order by m.created_at limit 1;

  -- one user cannot flood the table
  select count(*) into v_recent from public.app_errors e
   where e.user_id = auth.uid() and e.created_at > now() - interval '5 minutes';
  if v_recent >= 20 then
    return;
  end if;

  insert into public.app_errors (college_id, user_id, source, area, message, detail)
  values (v_college, auth.uid(), p_source, left(coalesce(p_area, 'unknown'), 80),
          left(coalesce(p_message, 'Unknown error'), 500), left(p_detail, 2000));

  if random() < 0.02 then
    delete from public.app_errors where created_at < now() - interval '30 days';
  end if;
end;
$function$;

revoke all on function public.log_app_error(text, text, text, text) from public, anon;
grant execute on function public.log_app_error(text, text, text, text) to authenticated;

-- counts for the health page, so it does not have to pull every row
create or replace function public.get_error_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_is_owner boolean := exists (select 1 from public.platform_admins p where p.user_id = auth.uid());
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head') limit 1;
  if v_college is null and not v_is_owner then
    raise exception 'Only a college admin or placement head can see this';
  end if;

  return (
    select jsonb_build_object(
      'last_hour', count(*) filter (where e.created_at > now() - interval '1 hour'),
      'last_day', count(*) filter (where e.created_at > now() - interval '1 day'),
      'last_week', count(*) filter (where e.created_at > now() - interval '7 days'),
      'newest', max(e.created_at))
    from public.app_errors e
    where v_is_owner or e.college_id = v_college);
end;
$function$;

revoke all on function public.get_error_summary() from public, anon;
grant execute on function public.get_error_summary() to authenticated;
