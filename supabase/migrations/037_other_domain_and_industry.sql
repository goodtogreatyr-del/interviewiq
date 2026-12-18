-- INTERVIEWIQ: "Other" domain and "Other" industry with a typed value (migration 037).
-- Domain (formerly MBA specialization) and Industry become compulsory; when the student
-- chooses "Other" they must type the name (2 to 60 characters). The stored value stays
-- "Other" so dashboards and Excel do not fragment; the typed text is kept separately in
-- interview_context as specialization_other / industry_other.
-- Replaces the 7-argument function from migration 036.

drop function if exists public.start_domain_interview_session(text, text, text, text, text, text, text);

create or replace function public.start_domain_interview_session(
  p_specialization text,
  p_industry text,
  p_consent_policy_version text,
  p_practice_mode text default 'standard',
  p_target_company text default null,
  p_target_role text default null,
  p_job_description text default null,
  p_specialization_other text default null,
  p_industry_other text default null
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
  v_spec_other text := nullif(regexp_replace(trim(coalesce(p_specialization_other, '')), '\s+', ' ', 'g'), '');
  v_ind_other text := nullif(regexp_replace(trim(coalesce(p_industry_other, '')), '\s+', ' ', 'g'), '');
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
    'Strategy & Consulting',
    'Other'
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

  if v_specialization = 'Other' then
    if v_spec_other is null or length(v_spec_other) < 2 or length(v_spec_other) > 60 then
      raise exception 'Please mention your domain (2 to 60 characters)';
    end if;
  else
    v_spec_other := null;
  end if;

  if v_industry = 'Other' then
    if v_ind_other is null or length(v_ind_other) < 2 or length(v_ind_other) > 60 then
      raise exception 'Please mention your industry (2 to 60 characters)';
    end if;
  else
    v_ind_other := null;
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
  if v_spec_other is not null then
    v_context := v_context || jsonb_build_object('specialization_other', v_spec_other);
  end if;
  if v_ind_other is not null then
    v_context := v_context || jsonb_build_object('industry_other', v_ind_other);
  end if;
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

revoke all on function public.start_domain_interview_session(text, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.start_domain_interview_session(text, text, text, text, text, text, text, text, text) to authenticated;
