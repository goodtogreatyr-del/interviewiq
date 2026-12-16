-- INTERVIEWIQ: Secure domain-interview sessions, transcripts and assessments.
-- Migration 027. Domain data uses the existing multi-tenant session/report tables
-- and the same owner-checked server-side RPC pattern as HR interviews.

alter table public.interview_sessions
  add column if not exists interview_context jsonb not null default '{}'::jsonb;

do $migration$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'interview_sessions_context_is_object'
      and conrelid = 'public.interview_sessions'::regclass
  ) then
    alter table public.interview_sessions
      add constraint interview_sessions_context_is_object
      check (jsonb_typeof(interview_context) = 'object');
  end if;
end
$migration$;

create index if not exists idx_interview_sessions_domain_context
  on public.interview_sessions (college_id, created_at desc)
  where interview_type = 'DOMAIN';

create or replace function public.start_domain_interview_session(
  p_specialization text,
  p_industry text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_student_id uuid;
  v_session_id uuid;
  v_specialization text := trim(coalesce(p_specialization, ''));
  v_industry text := trim(coalesce(p_industry, ''));
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if v_specialization not in (
    'Finance',
    'Marketing',
    'Human Resources',
    'Operations',
    'Business Analytics',
    'Strategy & Consulting'
  ) then
    raise exception 'Unsupported MBA specialization';
  end if;

  if v_industry not in (
    'Banking',
    'FMCG',
    'Information Technology',
    'E-commerce',
    'Manufacturing',
    'Consulting'
  ) then
    raise exception 'Unsupported industry track';
  end if;

  select m.college_id
    into v_college_id
  from public.college_memberships m
  where m.user_id = v_user_id
    and m.role = 'student'
  order by m.created_at
  limit 1;

  if v_college_id is null then
    raise exception 'Active student membership required';
  end if;

  select s.id
    into v_student_id
  from public.student_profiles s
  where s.user_id = v_user_id
    and s.college_id = v_college_id
  limit 1;

  if v_student_id is null then
    raise exception 'Student profile not found';
  end if;

  insert into public.interview_sessions (
    college_id,
    student_id,
    interview_type,
    status,
    started_at,
    transcript,
    interview_context
  )
  values (
    v_college_id,
    v_student_id,
    'DOMAIN',
    'in_progress',
    now(),
    '[]'::jsonb,
    jsonb_build_object(
      'specialization', v_specialization,
      'industry', v_industry,
      'context_version', 'domain-context-v1'
    )
  )
  returning id into v_session_id;

  return v_session_id;
end;
$function$;

create or replace function public.append_domain_interview_transcript(
  p_session_id uuid,
  p_speaker text,
  p_text text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_student_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_speaker not in ('Interviewer', 'You')
     or p_text is null
     or length(trim(p_text)) = 0
     or length(p_text) > 8000 then
    raise exception 'Invalid transcript entry';
  end if;

  select s.id
    into v_student_id
  from public.student_profiles s
  join public.interview_sessions i
    on i.student_id = s.id
   and i.college_id = s.college_id
  join public.college_memberships m
    on m.college_id = s.college_id
   and m.user_id = s.user_id
   and m.role = 'student'
  where i.id = p_session_id
    and i.interview_type = 'DOMAIN'
    and i.status = 'in_progress'
    and s.user_id = v_user_id
  limit 1;

  if v_student_id is null then
    raise exception 'Active domain interview session not found';
  end if;

  update public.interview_sessions
  set transcript = transcript || jsonb_build_array(
    jsonb_build_object(
      'speaker', p_speaker,
      'text', trim(p_text),
      'recorded_at', now()
    )
  )
  where id = p_session_id
    and student_id = v_student_id
    and interview_type = 'DOMAIN'
    and status = 'in_progress';
end;
$function$;

create or replace function public.complete_domain_interview_session(
  p_session_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.interview_sessions i
  set status = 'completed',
      completed_at = now()
  from public.student_profiles s
  join public.college_memberships m
    on m.college_id = s.college_id
   and m.user_id = s.user_id
   and m.role = 'student'
  where i.id = p_session_id
    and i.student_id = s.id
    and i.college_id = s.college_id
    and i.interview_type = 'DOMAIN'
    and s.user_id = v_user_id
    and i.status = 'in_progress';

  if not found then
    raise exception 'Active domain interview session not found';
  end if;
end;
$function$;

create or replace function public.save_domain_assessment_report(
  p_interview_id uuid,
  p_overall_score numeric,
  p_rubric_scores jsonb,
  p_feedback text,
  p_strengths jsonb,
  p_improvement_areas jsonb,
  p_evidence jsonb,
  p_recommendations jsonb,
  p_assessment_version text default 'domain-v1'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_report_id uuid;
  v_expected_score numeric;
  v_rubric_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_overall_score is null
     or p_overall_score < 0
     or p_overall_score > 100
     or jsonb_typeof(p_rubric_scores) <> 'object'
     or jsonb_typeof(p_strengths) <> 'array'
     or jsonb_typeof(p_improvement_areas) <> 'array'
     or jsonb_typeof(p_evidence) <> 'array'
     or jsonb_typeof(p_recommendations) <> 'array'
     or p_feedback is null
     or length(trim(p_feedback)) = 0
     or coalesce(trim(p_assessment_version), '') <> 'domain-v1' then
    raise exception 'Invalid domain assessment payload';
  end if;

  select count(*) into v_rubric_count
  from jsonb_object_keys(p_rubric_scores);

  if v_rubric_count <> 8
     or not (p_rubric_scores ? 'conceptual_knowledge')
     or not (p_rubric_scores ? 'business_application')
     or not (p_rubric_scores ? 'analytical_reasoning')
     or not (p_rubric_scores ? 'problem_solving')
     or not (p_rubric_scores ? 'industry_awareness')
     or not (p_rubric_scores ? 'commercial_judgment')
     or not (p_rubric_scores ? 'communication_clarity')
     or not (p_rubric_scores ? 'ethical_business_judgment') then
    raise exception 'Domain assessment must contain the eight approved competencies';
  end if;

  if exists (
    select 1
    from jsonb_each(p_rubric_scores) as item(key, value)
    where jsonb_typeof(item.value) <> 'number'
       or (item.value #>> '{}')::numeric < 0
       or (item.value #>> '{}')::numeric > 100
       or (item.value #>> '{}')::numeric <> trunc((item.value #>> '{}')::numeric)
  ) then
    raise exception 'Domain competency scores must be integers from 0 to 100';
  end if;

  select round(avg((item.value #>> '{}')::numeric))
    into v_expected_score
  from jsonb_each(p_rubric_scores) as item(key, value);

  if p_overall_score <> v_expected_score then
    raise exception 'Overall score must equal the rounded mean of the eight rubric scores';
  end if;

  select i.college_id
    into v_college_id
  from public.interview_sessions i
  join public.student_profiles s
    on s.id = i.student_id
   and s.college_id = i.college_id
  where i.id = p_interview_id
    and i.interview_type = 'DOMAIN'
    and i.status = 'completed'
    and s.user_id = v_user_id
    and exists (
      select 1
      from public.college_memberships m
      where m.user_id = v_user_id
        and m.college_id = i.college_id
        and m.role = 'student'
    )
  limit 1;

  if v_college_id is null then
    raise exception 'Completed domain interview owned by this student not found';
  end if;

  insert into public.assessment_reports (
    college_id,
    interview_id,
    overall_score,
    rubric_scores,
    feedback,
    strengths,
    improvement_areas,
    evidence,
    recommendations,
    assessment_version
  )
  values (
    v_college_id,
    p_interview_id,
    p_overall_score,
    p_rubric_scores,
    trim(p_feedback),
    p_strengths,
    p_improvement_areas,
    p_evidence,
    p_recommendations,
    'domain-v1'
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
$function$;

revoke all on function public.start_domain_interview_session(text, text) from public, anon;
revoke all on function public.append_domain_interview_transcript(uuid, text, text) from public, anon;
revoke all on function public.complete_domain_interview_session(uuid) from public, anon;
revoke all on function public.save_domain_assessment_report(uuid, numeric, jsonb, text, jsonb, jsonb, jsonb, jsonb, text) from public, anon;

grant execute on function public.start_domain_interview_session(text, text) to authenticated;
grant execute on function public.append_domain_interview_transcript(uuid, text, text) to authenticated;
grant execute on function public.complete_domain_interview_session(uuid) to authenticated;
grant execute on function public.save_domain_assessment_report(uuid, numeric, jsonb, text, jsonb, jsonb, jsonb, jsonb, text) to authenticated;
