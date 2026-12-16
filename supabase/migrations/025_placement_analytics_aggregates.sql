-- INTERVIEWIQ: RLS-aware placement analytics aggregates.
-- Migration 025. SECURITY INVOKER preserves row-level access restrictions:
-- college leaders see their institution; placement staff see assigned batches only.
-- Aggregates contain no transcripts or direct student identifiers.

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
      r.interview_type,
      count(*) as report_count,
      round(avg(r.overall_score), 1) as average_score
    from visible_reports r
    where r.overall_score is not null
    group by r.interview_type
  ),
  competency_stats as (
    select
      entry.key as competency,
      count(*) as assessment_count,
      round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from visible_reports r
    cross join lateral jsonb_each(r.rubric_scores) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number'
      and (entry.value #>> '{}')::numeric between 0 and 100
    group by entry.key
  ),
  specialization_stats as (
    select
      coalesce(nullif(trim(r.specialization), ''), 'Not specified') as specialization,
      count(*) as report_count,
      round(avg(r.overall_score), 1) as average_score
    from visible_reports r
    where r.overall_score is not null
    group by coalesce(nullif(trim(r.specialization), ''), 'Not specified')
  ),
  batch_stats as (
    select
      coalesce(b.name, 'Unassigned') as batch_name,
      count(distinct r.interview_id) as report_count,
      round(avg(r.overall_score), 1) as average_score
    from visible_reports r
    left join public.college_batches b
      on b.id = r.batch_id
     and b.college_id = p_college_id
    where r.overall_score is not null
    group by coalesce(b.name, 'Unassigned')
  ),
  monthly_stats as (
    select
      date_trunc('month', r.created_at)::date as month_start,
      count(*) as report_count,
      round(avg(r.overall_score), 1) as average_score
    from visible_reports r
    where r.created_at >= date_trunc('month', now()) - interval '11 months'
      and r.overall_score is not null
    group by date_trunc('month', r.created_at)::date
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
    (select count(*) from visible_sessions where status = 'completed'),
    (select count(*) from visible_sessions where status in ('scheduled', 'in_progress')),
    (select count(*) from visible_reports),
    (select round(avg(overall_score), 1) from visible_reports where overall_score is not null),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'interview_type', interview_type,
          'report_count', report_count,
          'average_score', average_score
        )
        order by interview_type
      )
      from type_stats
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'competency', competency,
          'assessment_count', assessment_count,
          'average_score', average_score
        )
        order by competency
      )
      from competency_stats
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'specialization', specialization,
          'report_count', report_count,
          'average_score', average_score
        )
        order by average_score desc nulls last, specialization
      )
      from specialization_stats
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'batch_name', batch_name,
          'report_count', report_count,
          'average_score', average_score
        )
        order by average_score desc nulls last, batch_name
      )
      from batch_stats
    ), '[]'::jsonb),
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'month', to_char(ms.month_start, 'YYYY-MM'),
          'report_count', coalesce(stats.report_count, 0),
          'average_score', stats.average_score
        )
        order by ms.month_start
      )
      from month_series ms
      left join monthly_stats stats on stats.month_start = ms.month_start
    ), '[]'::jsonb);
end;
$function$;

revoke all on function public.get_placement_analytics(uuid) from public, anon;
grant execute on function public.get_placement_analytics(uuid) to authenticated;
