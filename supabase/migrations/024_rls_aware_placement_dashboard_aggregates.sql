-- INTERVIEWIQ: Accurate, RLS-respecting placement dashboard aggregates.
-- Migration 024. Uses SECURITY INVOKER so existing row-level security policies
-- continue to filter students, sessions, reports, and batches for each user.
-- No application table write privileges are added.

create or replace function public.get_placement_overview_summary(p_college_id uuid)
returns table (
  student_count bigint,
  session_count bigint,
  completed_sessions bigint,
  pending_sessions bigint,
  hr_sessions bigint,
  domain_sessions bigint,
  report_count bigint,
  average_score numeric,
  specialization_scores jsonb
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
    select 1
    from public.college_memberships m
    where m.college_id = p_college_id
      and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  return query
  select
    (select count(*) from public.student_profiles s
      where s.college_id = p_college_id),
    (select count(*) from public.interview_sessions i
      where i.college_id = p_college_id),
    (select count(*) from public.interview_sessions i
      where i.college_id = p_college_id and i.status = 'completed'),
    (select count(*) from public.interview_sessions i
      where i.college_id = p_college_id and i.status in ('scheduled', 'in_progress')),
    (select count(*) from public.interview_sessions i
      where i.college_id = p_college_id and i.interview_type = 'HR'),
    (select count(*) from public.interview_sessions i
      where i.college_id = p_college_id and i.interview_type = 'DOMAIN'),
    (select count(*) from public.assessment_reports r
      where r.college_id = p_college_id),
    (select round(avg(r.overall_score), 1)
      from public.assessment_reports r
      where r.college_id = p_college_id and r.overall_score is not null),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', stats.specialization,
          'score', stats.average_score,
          'report_count', stats.report_count
        )
        order by stats.average_score desc, stats.specialization
      )
      from (
        select
          coalesce(nullif(trim(s.specialization), ''), 'Not specified') as specialization,
          round(avg(r.overall_score), 1) as average_score,
          count(*) as report_count
        from public.assessment_reports r
        join public.interview_sessions i
          on i.id = r.interview_id and i.college_id = r.college_id
        join public.student_profiles s
          on s.id = i.student_id and s.college_id = i.college_id
        where r.college_id = p_college_id
          and r.overall_score is not null
        group by coalesce(nullif(trim(s.specialization), ''), 'Not specified')
      ) stats
    ), '[]'::jsonb);
end;
$function$;

create or replace function public.get_placement_recent_students(
  p_college_id uuid,
  p_limit integer default 8
)
returns table (
  student_id uuid,
  full_name text,
  specialization text,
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
    select 1
    from public.college_memberships m
    where m.college_id = p_college_id
      and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  return query
  select
    s.id,
    s.full_name,
    s.specialization,
    s.admission_year,
    s.batch_id,
    b.name,
    s.created_at,
    count(i.id),
    (
      select r.overall_score
      from public.interview_sessions latest_i
      join public.assessment_reports r
        on r.interview_id = latest_i.id
       and r.college_id = latest_i.college_id
      where latest_i.student_id = s.id
        and latest_i.college_id = s.college_id
        and latest_i.status = 'completed'
      order by r.created_at desc
      limit 1
    )
  from public.student_profiles s
  left join public.college_batches b
    on b.id = s.batch_id and b.college_id = s.college_id
  left join public.interview_sessions i
    on i.student_id = s.id and i.college_id = s.college_id
  where s.college_id = p_college_id
  group by s.id, b.name
  order by s.created_at desc, s.id
  limit greatest(1, least(coalesce(p_limit, 8), 20));
end;
$function$;

revoke all on function public.get_placement_overview_summary(uuid) from public, anon;
revoke all on function public.get_placement_recent_students(uuid, integer) from public, anon;
grant execute on function public.get_placement_overview_summary(uuid) to authenticated;
grant execute on function public.get_placement_recent_students(uuid, integer) to authenticated;
