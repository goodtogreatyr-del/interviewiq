-- INTERVIEWIQ: Add Sales & Distribution as a supported Domain MBA specialization.
-- Migration 030. Keep server RPC validation aligned with the student UI and API.

create or replace function public.start_domain_interview_session(
  p_specialization text,
  p_industry text,
  p_consent_policy_version text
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

  if p_consent_policy_version is distinct from 'student-interview-consent-v1' then
    raise exception 'Current student interview consent is required';
  end if;

  if v_specialization not in (
    'Finance',
    'Marketing',
    'Sales & Distribution',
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
    interview_context,
    consent_accepted_at,
    consent_policy_version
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
    ),
    now(),
    p_consent_policy_version
  )
  returning id into v_session_id;

  return v_session_id;
end;
$function$;

revoke all on function public.start_domain_interview_session(text, text, text) from public, anon;
grant execute on function public.start_domain_interview_session(text, text, text) to authenticated;
