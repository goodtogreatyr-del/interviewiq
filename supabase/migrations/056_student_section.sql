-- INTERVIEWIQ: student Section (A, B, IB) — migration 056.
-- A college runs the same MBA programme in sections, and placement reviews are run section by section,
-- so the section is collected when the student activates their account and travels into every report.
--  * student_profiles.section holds 'A', 'B' or 'IB' (null for students enrolled before this change).
--  * redeem_student_invitation now takes the section the student picks on the activation form.
--  * set_student_section lets the placement team fix or fill a section for an existing student.
--  * The overview and analytics aggregates return section, so dashboards and Excel can group by it.

alter table public.student_profiles add column if not exists section text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'student_profiles_section_check') then
    alter table public.student_profiles
      add constraint student_profiles_section_check check (section is null or section in ('A', 'B', 'IB'));
  end if;
end;
$$;
create index if not exists idx_student_profiles_college_section on public.student_profiles(college_id, section);

-- 1) activation form now carries the section
drop function if exists public.redeem_student_invitation(text, text, text, integer);

create or replace function public.redeem_student_invitation(
  p_invitation_code text,
  p_full_name text,
  p_specialization text default null,
  p_admission_year integer default null,
  p_section text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_email text;
  v_email_confirmed_at timestamptz;
  v_invitation_id uuid;
  v_college_id uuid;
  v_invitation_email text;
  v_expires_at timestamptz;
  v_used_at timestamptz;
  v_student_id uuid;
  v_section text := nullif(upper(trim(coalesce(p_section, ''))), '');
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Please sign in first';
  end if;
  if p_invitation_code is null or trim(p_invitation_code) = '' or p_full_name is null or trim(p_full_name) = '' then
    raise exception 'Invitation code and full name are required';
  end if;
  if v_section is null or v_section not in ('A', 'B', 'IB') then
    raise exception 'Please choose your section: A, B or IB';
  end if;

  select u.email, u.email_confirmed_at into v_email, v_email_confirmed_at
  from auth.users u where u.id = v_user_id;
  if v_email is null or v_email_confirmed_at is null then
    raise exception 'A verified email address is required';
  end if;

  select i.id, i.college_id, i.email, i.expires_at, i.used_at
    into v_invitation_id, v_college_id, v_invitation_email, v_expires_at, v_used_at
  from public.student_invitations i
  where i.code_hash = encode(extensions.digest(convert_to(lower(trim(p_invitation_code)), 'UTF8'), 'sha256'), 'hex')
  for update;
  if not found then
    raise exception 'Invalid invitation code';
  end if;
  if v_used_at is not null then
    raise exception 'This invitation has already been used';
  end if;
  if v_expires_at <= now() then
    raise exception 'This invitation has expired';
  end if;
  if lower(trim(v_email)) <> v_invitation_email then
    raise exception 'This invitation belongs to a different email address';
  end if;
  if exists (select 1 from public.college_memberships m where m.college_id = v_college_id and m.user_id = v_user_id) then
    raise exception 'You already have a membership in this college';
  end if;

  insert into public.college_memberships (college_id, user_id, role)
  values (v_college_id, v_user_id, 'student');

  insert into public.student_profiles (college_id, user_id, full_name, email, specialization, admission_year, section)
  values (v_college_id, v_user_id, trim(p_full_name), lower(trim(v_email)), nullif(trim(p_specialization), ''), p_admission_year, v_section)
  returning id into v_student_id;

  update public.student_invitations set used_at = now() where id = v_invitation_id;
  return v_student_id;
end;
$function$;

revoke all on function public.redeem_student_invitation(text, text, text, integer, text) from public, anon;
grant execute on function public.redeem_student_invitation(text, text, text, integer, text) to authenticated;

-- 2) the placement team can set or correct a section (students enrolled before this change have none)
create or replace function public.set_student_section(p_student_id uuid, p_section text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college_id uuid;
  v_section text := nullif(upper(trim(coalesce(p_section, ''))), '');
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if v_section is not null and v_section not in ('A', 'B', 'IB') then
    raise exception 'Section must be A, B or IB';
  end if;

  select s.college_id into v_college_id from public.student_profiles s where s.id = p_student_id;
  if v_college_id is null then
    raise exception 'Student not found';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = v_college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head')
  ) then
    raise exception 'Only a college admin or placement head can change a section';
  end if;

  update public.student_profiles set section = v_section where id = p_student_id;
end;
$function$;

revoke all on function public.set_student_section(uuid, text) from public, anon;
grant execute on function public.set_student_section(uuid, text) to authenticated;

-- 3) recent students on the overview carry their section
drop function if exists public.get_placement_recent_students(uuid, integer);

create or replace function public.get_placement_recent_students(
  p_college_id uuid,
  p_limit integer default 8
)
returns table (
  student_id uuid,
  full_name text,
  specialization text,
  section text,
  admission_year integer,
  batch_id uuid,
  batch_name text,
  created_at timestamptz,
  session_count bigint,
  latest_score numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  return query
  select
    s.id, s.full_name, s.specialization, s.section, s.admission_year, s.batch_id, b.name, s.created_at,
    count(i.id),
    (
      select r.overall_score
      from public.interview_sessions latest_i
      join public.assessment_reports r on r.interview_id = latest_i.id and r.college_id = latest_i.college_id
      where latest_i.student_id = s.id and latest_i.college_id = s.college_id and latest_i.status = 'completed'
      order by r.created_at desc
      limit 1
    )
  from public.student_profiles s
  left join public.college_batches b on b.id = s.batch_id and b.college_id = s.college_id
  left join public.interview_sessions i on i.student_id = s.id and i.college_id = s.college_id
  where s.college_id = p_college_id
  group by s.id, s.full_name, s.specialization, s.section, s.admission_year, s.batch_id, b.name, s.created_at
  order by s.created_at desc
  limit greatest(1, least(coalesce(p_limit, 8), 50));
end;
$function$;

revoke all on function public.get_placement_recent_students(uuid, integer) from public, anon;
grant execute on function public.get_placement_recent_students(uuid, integer) to authenticated;

-- 4) analytics gains a section breakdown, beside specialization and batch
drop function if exists public.get_placement_analytics(uuid);

create or replace function public.get_placement_analytics(p_college_id uuid)
returns table (
  student_count bigint,
  session_count bigint,
  completed_sessions bigint,
  pending_sessions bigint,
  report_count bigint,
  average_score numeric,
  interview_type_scores jsonb,
  competency_scores jsonb,
  specialization_scores jsonb,
  section_scores jsonb,
  batch_scores jsonb,
  monthly_trend jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id
      and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  return query
  with
  visible_students as (
    select s.id, s.college_id, s.specialization, s.section, s.batch_id
    from public.student_profiles s where s.college_id = p_college_id
  ),
  visible_sessions as (
    select i.id, i.college_id, i.student_id, i.interview_type, i.status, i.created_at
    from public.interview_sessions i where i.college_id = p_college_id
  ),
  visible_reports as (
    select r.id, r.interview_id, r.college_id, r.overall_score, r.rubric_scores,
      r.created_at, i.interview_type, s.specialization, s.section, s.batch_id
    from public.assessment_reports r
    join visible_sessions i on i.id = r.interview_id and i.college_id = r.college_id
    join visible_students s on s.id = i.student_id and s.college_id = i.college_id
    where r.college_id = p_college_id
  ),
  type_stats as (
    select vr.interview_type, count(*) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.overall_score is not null
    group by vr.interview_type
  ),
  competency_stats as (
    select vr.interview_type, entry.key as competency, count(*) as assessment_count,
      round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from visible_reports vr
    cross join lateral jsonb_each(vr.rubric_scores) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number'
      and (entry.value #>> '{}')::numeric between 0 and 100
    group by vr.interview_type, entry.key
  ),
  specialization_stats as (
    select vr.interview_type,
      coalesce(nullif(trim(vr.specialization), ''), 'Not specified') as specialization,
      count(*) as report_count, round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.overall_score is not null
    group by vr.interview_type, coalesce(nullif(trim(vr.specialization), ''), 'Not specified')
  ),
  section_stats as (
    select vr.interview_type,
      coalesce(nullif(trim(vr.section), ''), 'Not set') as section,
      count(*) as report_count, round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.overall_score is not null
    group by vr.interview_type, coalesce(nullif(trim(vr.section), ''), 'Not set')
  ),
  batch_stats as (
    select vr.interview_type, coalesce(b.name, 'Unassigned') as batch_name,
      count(distinct vr.interview_id) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    left join public.college_batches b on b.id = vr.batch_id and b.college_id = p_college_id
    where vr.overall_score is not null
    group by vr.interview_type, coalesce(b.name, 'Unassigned')
  ),
  monthly_stats as (
    select date_trunc('month', vr.created_at)::date as month_start, count(*) as report_count
    from visible_reports vr
    where vr.created_at >= date_trunc('month', now()) - interval '11 months'
    group by date_trunc('month', vr.created_at)::date
  ),
  month_series as (
    select generate_series(
      date_trunc('month', now()) - interval '11 months',
      date_trunc('month', now()), interval '1 month'
    )::date as month_start
  )
  select
    (select count(*) from visible_students),
    (select count(*) from visible_sessions),
    (select count(*) from visible_sessions vs where vs.status = 'completed'),
    (select count(*) from visible_sessions vs where vs.status in ('scheduled', 'in_progress')),
    (select count(*) from visible_reports),
    null::numeric,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'interview_type', ts.interview_type,
        'report_count', ts.report_count,
        'average_score', ts.average_score
      ) order by ts.interview_type)
      from type_stats ts
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'interview_type', cs.interview_type,
        'competency', cs.competency,
        'assessment_count', cs.assessment_count,
        'average_score', cs.average_score
      ) order by cs.interview_type, cs.competency)
      from competency_stats cs
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'interview_type', ss.interview_type,
        'specialization', ss.specialization,
        'report_count', ss.report_count,
        'average_score', ss.average_score
      ) order by ss.interview_type, ss.average_score desc nulls last, ss.specialization)
      from specialization_stats ss
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'interview_type', sec.interview_type,
        'section', sec.section,
        'report_count', sec.report_count,
        'average_score', sec.average_score
      ) order by sec.interview_type, sec.section)
      from section_stats sec
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'interview_type', bs.interview_type,
        'batch_name', bs.batch_name,
        'report_count', bs.report_count,
        'average_score', bs.average_score
      ) order by bs.interview_type, bs.average_score desc nulls last, bs.batch_name)
      from batch_stats bs
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'month', to_char(ms.month_start, 'YYYY-MM'),
        'report_count', coalesce(mstats.report_count, 0),
        'average_score', null
      ) order by ms.month_start)
      from month_series ms
      left join monthly_stats mstats on mstats.month_start = ms.month_start
    ), '[]'::jsonb);
end;
$function$;

revoke all on function public.get_placement_analytics(uuid) from public, anon;
grant execute on function public.get_placement_analytics(uuid) to authenticated;
