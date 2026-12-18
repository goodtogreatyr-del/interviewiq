-- INTERVIEWIQ: Role-targeted Domain practice interviews (migration 036).
-- Students can practise for a specific company and role, or from a pasted job
-- description. The ROLE is mandatory for both targeted modes. Context is stored in
-- interview_sessions.interview_context. Backward compatible with the old 3-argument call.
-- Also adds "Other" as a supported industry track.

drop function if exists public.start_domain_interview_session(text, text, text);

create or replace function public.start_domain_interview_session(
  p_specialization text,
  p_industry text,
  p_consent_policy_version text,
  p_practice_mode text default 'standard',
  p_target_company text default null,
  p_target_role text default null,
  p_job_description text default null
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
  v_mode text := trim(coalesce(p_practice_mode, 'standard'));
  v_company text := nullif(trim(coalesce(p_target_company, '')), '');
  v_role text := nullif(trim(coalesce(p_target_role, '')), '');
  v_jd text := nullif(trim(coalesce(p_job_description, '')), '');
  v_context jsonb;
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
    'Consulting',
    'Other'
  ) then
    raise exception 'Unsupported industry track';
  end if;

  if v_mode not in ('standard', 'company_role', 'job_description') then
    raise exception 'Unsupported practice mode';
  end if;

  if v_mode = 'standard' then
    v_company := null;
    v_role := null;
    v_jd := null;
  else
    if v_role is null or length(v_role) < 2 or length(v_role) > 100 then
      raise exception 'Target role is required (2 to 100 characters)';
    end if;
    if v_company is not null and length(v_company) > 100 then
      raise exception 'Company name must be 100 characters or fewer';
    end if;
    if v_mode = 'company_role' then
      if v_company is null or length(v_company) < 2 then
        raise exception 'Company name is required for company and role practice';
      end if;
      v_jd := null;
    end if;
    if v_mode = 'job_description' then
      if v_jd is null or length(v_jd) < 150 or length(v_jd) > 6000 then
        raise exception 'Job description must be 150 to 6000 characters';
      end if;
    end if;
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

  v_context := jsonb_build_object(
    'specialization', v_specialization,
    'industry', v_industry,
    'practice_mode', v_mode,
    'context_version', case when v_mode = 'standard' then 'domain-context-v1' else 'domain-context-v2' end
  );
  if v_mode <> 'standard' then
    v_context := v_context || jsonb_build_object('target_role', v_role);
    if v_company is not null then
      v_context := v_context || jsonb_build_object('target_company', v_company);
    end if;
    if v_jd is not null then
      v_context := v_context || jsonb_build_object('job_description', v_jd);
    end if;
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
    v_context,
    now(),
    p_consent_policy_version
  )
  returning id into v_session_id;

  return v_session_id;
end;
$function$;

revoke all on function public.start_domain_interview_session(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.start_domain_interview_session(text, text, text, text, text, text, text) to authenticated;
