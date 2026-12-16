-- INTERVIEWIQ: Keep HR and Domain competency aggregates separate.
-- Migration 028. Prevents rubric dimensions with matching names (for example
-- communication_clarity) from being averaged across different interview tracks.

-- INTERVIEWIQ: Qualify aggregate columns in placement analytics RPC.
-- Migration 026. The previous migration exposed a PL/pgSQL OUT-parameter name
-- collision (report_count / average_score) in JSON aggregation subqueries.
-- This correction fully qualifies CTE columns and output expressions.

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
    select 1
    from public.college_memberships m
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
    from public.student_profiles s
    where s.college_id = p_college_id
  ),
  visible_sessions as (
    select i.id, i.college_id, i.student_id, i.interview_type, i.status, i.created_at
    from public.interview_sessions i
    where i.college_id = p_college_id
  ),
  visible_reports as (
    select
      r.id,
      r.interview_id,
      r.college_id,
      r.overall_score,
      r.rubric_scores,
      r.created_at,
      i.interview_type,
      s.specialization,
      s.batch_id
    from public.assessment_reports r
    join visible_sessions i
      on i.id = r.interview_id
     and i.college_id = r.college_id
    join visible_students s
      on s.id = i.student_id
     and s.college_id = i.college_id
    where r.college_id = p_college_id
  ),
  type_stats as (
    select
      vr.interview_type,
      count(*) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.overall_score is not null
    group by vr.interview_type
  ),
  competency_stats as (
    select
      vr.interview_type,
      entry.key as competency,
      count(*) as assessment_count,
      round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from visible_reports vr
    cross join lateral jsonb_each(vr.rubric_scores) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number'
      and (entry.value #>> '{}')::numeric between 0 and 100
    group by vr.interview_type, entry.key
  ),
  specialization_stats as (
    select
      coalesce(nullif(trim(vr.specialization), ''), 'Not specified') as specialization,
      count(*) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.overall_score is not null
    group by coalesce(nullif(trim(vr.specialization), ''), 'Not specified')
  ),
  batch_stats as (
    select
      coalesce(b.name, 'Unassigned') as batch_name,
      count(distinct vr.interview_id) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    left join public.college_batches b
      on b.id = vr.batch_id
     and b.college_id = p_college_id
    where vr.overall_score is not null
    group by coalesce(b.name, 'Unassigned')
  ),
  monthly_stats as (
    select
      date_trunc('month', vr.created_at)::date as month_start,
      count(*) as report_count,
      round(avg(vr.overall_score), 1) as average_score
    from visible_reports vr
    where vr.created_at >= date_trunc('month', now()) - interval '11 months'
      and vr.overall_score is not null
    group by date_trunc('month', vr.created_at)::date
  ),
  month_series as (
    select generate_series(
      date_trunc('month', now()) - interval '11 months',
      date_trunc('month', now()),
      interval '1 month'
    )::date as month_start
  )
  select
    (select count(*) from visible_students),
    (select count(*) from visible_sessions),
    (select count(*) from visible_sessions vs where vs.status = 'completed'),
    (select count(*) from visible_sessions vs where vs.status in ('scheduled', 'in_progress')),
    (select count(*) from visible_reports),
    (select round(avg(vr.overall_score), 1) from visible_reports vr where vr.overall_score is not null),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'interview_type', ts.interview_type,
          'report_count', ts.report_count,
          'average_score', ts.average_score
        )
        order by ts.interview_type
      )
      from type_stats ts
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'interview_type', cs.interview_type,
          'competency', cs.competency,
          'assessment_count', cs.assessment_count,
          'average_score', cs.average_score
        )
        order by cs.competency
      )
      from competency_stats cs
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'specialization', ss.specialization,
          'report_count', ss.report_count,
          'average_score', ss.average_score
        )
        order by ss.average_score desc nulls last, ss.specialization
      )
      from specialization_stats ss
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'batch_name', bs.batch_name,
          'report_count', bs.report_count,
          'average_score', bs.average_score
        )
        order by bs.average_score desc nulls last, bs.batch_name
      )
      from batch_stats bs
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'month', to_char(ms.month_start, 'YYYY-MM'),
          'report_count', coalesce(mstats.report_count, 0),
          'average_score', mstats.average_score
        )
        order by ms.month_start
      )
      from month_series ms
      left join monthly_stats mstats on mstats.month_start = ms.month_start
    ), '[]'::jsonb);
end;
$function$;

revoke all on function public.get_placement_analytics(uuid) from public, anon;
grant execute on function public.get_placement_analytics(uuid) to authenticated;
