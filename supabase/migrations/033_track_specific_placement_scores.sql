-- INTERVIEWIQ: Keep all reported placement scores track-specific.
-- Migration 033. HR and Domain use different rubrics; pooled averages are not
-- published. Specialization and batch averages are grouped by interview type.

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
    (select count(*) from public.student_profiles s where s.college_id = p_college_id),
    (select count(*) from public.interview_sessions i where i.college_id = p_college_id),
    (select count(*) from public.interview_sessions i where i.college_id = p_college_id and i.status = 'completed'),
    (select count(*) from public.interview_sessions i where i.college_id = p_college_id and i.status in ('scheduled', 'in_progress')),
    (select count(*) from public.interview_sessions i where i.college_id = p_college_id and i.interview_type = 'HR'),
    (select count(*) from public.interview_sessions i where i.college_id = p_college_id and i.interview_type = 'DOMAIN'),
    (select count(*) from public.assessment_reports r where r.college_id = p_college_id),
    null::numeric,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', stats.specialization,
          'interview_type', stats.interview_type,
          'score', stats.average_score,
          'report_count', stats.report_count
        )
        order by stats.interview_type, stats.average_score desc nulls last, stats.specialization
      )
      from (
        select
          i.interview_type,
          coalesce(nullif(trim(s.specialization), ''), 'Not specified') as specialization,
          round(avg(r.overall_score), 1) as average_score,
          count(*) as report_count
        from public.assessment_reports r
        join public.interview_sessions i
          on i.id = r.interview_id and i.college_id = r.college_id
        join public.student_profiles s
          on s.id = i.student_id and s.college_id = i.college_id
        where r.college_id = p_college_id and r.overall_score is not null
        group by i.interview_type, coalesce(nullif(trim(s.specialization), ''), 'Not specified')
      ) stats
    ), '[]'::jsonb);
end;
$function$;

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
    select s.id, s.college_id, s.specialization, s.batch_id
    from public.student_profiles s where s.college_id = p_college_id
  ),
  visible_sessions as (
    select i.id, i.college_id, i.student_id, i.interview_type, i.status, i.created_at
    from public.interview_sessions i where i.college_id = p_college_id
  ),
  visible_reports as (
    select r.id, r.interview_id, r.college_id, r.overall_score, r.rubric_scores,
      r.created_at, i.interview_type, s.specialization, s.batch_id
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

revoke all on function public.get_placement_overview_summary(uuid) from public, anon;
revoke all on function public.get_placement_analytics(uuid) from public, anon;
grant execute on function public.get_placement_overview_summary(uuid) to authenticated;
grant execute on function public.get_placement_analytics(uuid) to authenticated;
