-- INTERVIEWIQ: Secure HR assessment report persistence
-- Migration 017. Apply once in Supabase SQL Editor after migration 003.
-- Adds structured feedback fields and a student-owned, completed-session-only RPC.

alter table public.assessment_reports
  add column if not exists strengths jsonb not null default '[]'::jsonb,
  add column if not exists improvement_areas jsonb not null default '[]'::jsonb,
  add column if not exists evidence jsonb not null default '[]'::jsonb,
  add column if not exists recommendations jsonb not null default '[]'::jsonb,
  add column if not exists assessment_version text not null default 'hr-v1';

alter table public.assessment_reports
  add constraint assessment_reports_rubric_scores_object
    check (jsonb_typeof(rubric_scores) = 'object'),
  add constraint assessment_reports_strengths_array
    check (jsonb_typeof(strengths) = 'array'),
  add constraint assessment_reports_improvement_areas_array
    check (jsonb_typeof(improvement_areas) = 'array'),
  add constraint assessment_reports_evidence_array
    check (jsonb_typeof(evidence) = 'array'),
  add constraint assessment_reports_recommendations_array
    check (jsonb_typeof(recommendations) = 'array');

create unique index if not exists assessment_reports_one_per_interview
  on public.assessment_reports(interview_id);

create or replace function public.save_hr_assessment_report(
  p_interview_id uuid,
  p_overall_score numeric,
  p_rubric_scores jsonb,
  p_feedback text,
  p_strengths jsonb,
  p_improvement_areas jsonb,
  p_evidence jsonb,
  p_recommendations jsonb,
  p_assessment_version text default 'hr-v1'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_report_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_overall_score is null or p_overall_score < 0 or p_overall_score > 100
     or jsonb_typeof(p_rubric_scores) <> 'object'
     or jsonb_typeof(p_strengths) <> 'array'
     or jsonb_typeof(p_improvement_areas) <> 'array'
     or jsonb_typeof(p_evidence) <> 'array'
     or jsonb_typeof(p_recommendations) <> 'array'
     or p_feedback is null or length(trim(p_feedback)) = 0 then
    raise exception 'Invalid assessment payload';
  end if;

  select i.college_id into v_college_id
  from public.interview_sessions i
  join public.student_profiles s
    on s.id = i.student_id and s.college_id = i.college_id
  where i.id = p_interview_id
    and i.interview_type = 'HR'
    and i.status = 'completed'
    and s.user_id = v_user_id
    and exists (
      select 1 from public.college_memberships m
      where m.user_id = v_user_id
        and m.college_id = i.college_id
        and m.role = 'student'
    )
  limit 1;

  if v_college_id is null then
    raise exception 'Completed HR interview owned by this student not found';
  end if;

  insert into public.assessment_reports (
    college_id, interview_id, overall_score, rubric_scores, feedback,
    strengths, improvement_areas, evidence, recommendations, assessment_version
  )
  values (
    v_college_id, p_interview_id, p_overall_score, p_rubric_scores, trim(p_feedback),
    p_strengths, p_improvement_areas, p_evidence, p_recommendations,
    coalesce(nullif(trim(p_assessment_version), ''), 'hr-v1')
  )
  on conflict (interview_id) do update set
    overall_score = excluded.overall_score,
    rubric_scores = excluded.rubric_scores,
    feedback = excluded.feedback,
    strengths = excluded.strengths,
    improvement_areas = excluded.improvement_areas,
    evidence = excluded.evidence,
    recommendations = excluded.recommendations,
    assessment_version = excluded.assessment_version,
    created_at = now()
  returning id into v_report_id;

  return v_report_id;
end;
$$;

revoke all on function public.save_hr_assessment_report(
  uuid, numeric, jsonb, text, jsonb, jsonb, jsonb, jsonb, text
) from public, anon;

grant execute on function public.save_hr_assessment_report(
  uuid, numeric, jsonb, text, jsonb, jsonb, jsonb, jsonb, text
) to authenticated;
