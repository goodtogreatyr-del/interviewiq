-- INTERVIEWIQ: Demo data for the JIMS Kalkaji demonstration.
-- Migration 034. Run once in the Supabase SQL Editor.
-- Adds 10 clearly labelled demo students (no login accounts) with HR and Domain
-- sessions and saved assessment reports. All demo emails end with
-- @demo.interviewiq.invalid so migration 035 can remove exactly these rows.
-- Real student data is never modified. Safe to re-run (idempotent).

do $demo$
declare
  v_college uuid;
  v_batch uuid;
  v_owner uuid;
  v_student uuid;
  v_session uuid;
  r record;
begin
  select id into v_college
  from public.colleges
  where name ilike '%JIMS%' and name ilike '%Kalkaji%'
  order by created_at limit 1;

  if v_college is null then
    raise exception 'JIMS Kalkaji college not found; no demo data inserted';
  end if;

  select m.user_id into v_owner
  from public.college_memberships m
  where m.college_id = v_college
    and m.role in ('college_admin', 'placement_head')
  order by m.created_at limit 1;

  if v_owner is null then
    raise exception 'No college admin or placement head found for JIMS Kalkaji';
  end if;

  insert into public.college_batches (college_id, name, start_year, end_year, created_by)
  values (v_college, 'MBA 2025-27 (Demo)', 2025, 2027, v_owner)
  on conflict (college_id, name) do nothing;
  select id into v_batch from public.college_batches
  where college_id = v_college and name = 'MBA 2025-27 (Demo)';

  for r in
    select * from (values
      -- name, email local, specialization, type, hr_score, hr_json, dom_score, dom_json
      ('Aarav Sharma (Demo)','aarav','Finance',
        62, '{"answer_relevance":68,"communication_clarity":64,"structured_thinking":60,"examples_and_evidence":55,"self_awareness_and_growth":62,"interpersonal_and_teamwork":66,"leadership_and_problem_solving":58,"career_motivation":72}',
        58, '{"conceptual_knowledge":64,"business_application":56,"analytical_reasoning":55,"problem_solving":58,"industry_awareness":60,"commercial_judgment":52,"communication_clarity":62,"ethical_business_judgment":60}'),
      ('Ananya Gupta (Demo)','ananya','Marketing',
        71, '{"answer_relevance":74,"communication_clarity":78,"structured_thinking":68,"examples_and_evidence":66,"self_awareness_and_growth":70,"interpersonal_and_teamwork":74,"leadership_and_problem_solving":68,"career_motivation":70}',
        66, '{"conceptual_knowledge":68,"business_application":70,"analytical_reasoning":62,"problem_solving":64,"industry_awareness":72,"commercial_judgment":64,"communication_clarity":68,"ethical_business_judgment":60}'),
      ('Rohan Verma (Demo)','rohan','Sales & Distribution',
        48, '{"answer_relevance":52,"communication_clarity":50,"structured_thinking":44,"examples_and_evidence":38,"self_awareness_and_growth":48,"interpersonal_and_teamwork":56,"leadership_and_problem_solving":46,"career_motivation":54}',
        52, '{"conceptual_knowledge":50,"business_application":55,"analytical_reasoning":44,"problem_solving":50,"industry_awareness":62,"commercial_judgment":50,"communication_clarity":52,"ethical_business_judgment":54}'),
      ('Ishita Kapoor (Demo)','ishita','Human Resources',
        76, '{"answer_relevance":78,"communication_clarity":80,"structured_thinking":72,"examples_and_evidence":70,"self_awareness_and_growth":78,"interpersonal_and_teamwork":82,"leadership_and_problem_solving":72,"career_motivation":76}',
        64, '{"conceptual_knowledge":66,"business_application":62,"analytical_reasoning":58,"problem_solving":62,"industry_awareness":64,"commercial_judgment":60,"communication_clarity":72,"ethical_business_judgment":68}'),
      ('Kabir Malhotra (Demo)','kabir','Operations',
        55, '{"answer_relevance":58,"communication_clarity":54,"structured_thinking":60,"examples_and_evidence":48,"self_awareness_and_growth":52,"interpersonal_and_teamwork":54,"leadership_and_problem_solving":56,"career_motivation":58}',
        60, '{"conceptual_knowledge":62,"business_application":64,"analytical_reasoning":60,"problem_solving":66,"industry_awareness":54,"commercial_judgment":56,"communication_clarity":58,"ethical_business_judgment":60}'),
      ('Meera Nair (Demo)','meera','Business Analytics',
        67, '{"answer_relevance":70,"communication_clarity":64,"structured_thinking":74,"examples_and_evidence":62,"self_awareness_and_growth":64,"interpersonal_and_teamwork":62,"leadership_and_problem_solving":66,"career_motivation":68}',
        72, '{"conceptual_knowledge":76,"business_application":70,"analytical_reasoning":78,"problem_solving":74,"industry_awareness":66,"commercial_judgment":68,"communication_clarity":70,"ethical_business_judgment":72}'),
      ('Siddharth Rao (Demo)','siddharth','Strategy & Consulting',
        59, '{"answer_relevance":62,"communication_clarity":60,"structured_thinking":64,"examples_and_evidence":52,"self_awareness_and_growth":56,"interpersonal_and_teamwork":58,"leadership_and_problem_solving":60,"career_motivation":60}',
        61, '{"conceptual_knowledge":60,"business_application":62,"analytical_reasoning":66,"problem_solving":64,"industry_awareness":58,"commercial_judgment":62,"communication_clarity":60,"ethical_business_judgment":56}'),
      ('Tanvi Singh (Demo)','tanvi','Finance',
        44, '{"answer_relevance":48,"communication_clarity":46,"structured_thinking":42,"examples_and_evidence":34,"self_awareness_and_growth":44,"interpersonal_and_teamwork":50,"leadership_and_problem_solving":40,"career_motivation":48}',
        46, '{"conceptual_knowledge":50,"business_application":44,"analytical_reasoning":40,"problem_solving":44,"industry_awareness":52,"commercial_judgment":42,"communication_clarity":48,"ethical_business_judgment":48}'),
      ('Vivaan Joshi (Demo)','vivaan','Marketing',
        64, '{"answer_relevance":66,"communication_clarity":68,"structured_thinking":60,"examples_and_evidence":58,"self_awareness_and_growth":62,"interpersonal_and_teamwork":70,"leadership_and_problem_solving":62,"career_motivation":66}',
        69, '{"conceptual_knowledge":70,"business_application":72,"analytical_reasoning":64,"problem_solving":68,"industry_awareness":74,"commercial_judgment":66,"communication_clarity":70,"ethical_business_judgment":68}'),
      ('Zoya Khan (Demo)','zoya','Human Resources',
        70, '{"answer_relevance":72,"communication_clarity":74,"structured_thinking":66,"examples_and_evidence":64,"self_awareness_and_growth":72,"interpersonal_and_teamwork":78,"leadership_and_problem_solving":66,"career_motivation":70}',
        57, '{"conceptual_knowledge":58,"business_application":56,"analytical_reasoning":52,"problem_solving":56,"industry_awareness":58,"commercial_judgment":54,"communication_clarity":64,"ethical_business_judgment":58}')
    ) as t(full_name, local_part, specialization, hr_score, hr_json, dom_score, dom_json)
  loop
    insert into public.student_profiles (college_id, full_name, email, specialization, admission_year, batch_id)
    values (v_college, r.full_name, r.local_part || '@demo.interviewiq.invalid', r.specialization, 2025, v_batch)
    on conflict (college_id, email) do nothing;

    select id into v_student from public.student_profiles
    where college_id = v_college and email = r.local_part || '@demo.interviewiq.invalid';

    -- Skip students that already have demo sessions (idempotent re-run).
    if exists (select 1 from public.interview_sessions where student_id = v_student) then
      continue;
    end if;

    -- HR interview + report
    insert into public.interview_sessions
      (college_id, student_id, interview_type, status, started_at, completed_at)
    values (v_college, v_student, 'HR', 'completed',
            now() - interval '9 days', now() - interval '9 days' + interval '18 minutes')
    returning id into v_session;
    insert into public.assessment_reports
      (college_id, interview_id, overall_score, rubric_scores, feedback,
       strengths, improvement_areas, evidence, recommendations, assessment_version)
    values (v_college, v_session, r.hr_score, r.hr_json::jsonb,
       'Demo HR assessment. Illustrative data for the JIMS Kalkaji demonstration.',
       '["Clear and polite communication"]'::jsonb,
       '["Add specific examples with measurable results"]'::jsonb,
       '[]'::jsonb,
       '["Practise STAR-format answers"]'::jsonb, 'hr-v1');

    -- Domain interview + report
    insert into public.interview_sessions
      (college_id, student_id, interview_type, status, started_at, completed_at, interview_context)
    values (v_college, v_student, 'DOMAIN', 'completed',
            now() - interval '4 days', now() - interval '4 days' + interval '22 minutes',
            jsonb_build_object('specialization', r.specialization, 'demo', true))
    returning id into v_session;
    insert into public.assessment_reports
      (college_id, interview_id, overall_score, rubric_scores, feedback,
       strengths, improvement_areas, evidence, recommendations, assessment_version)
    values (v_college, v_session, r.dom_score, r.dom_json::jsonb,
       'Demo Domain assessment. Illustrative data for the JIMS Kalkaji demonstration.',
       '["Good grasp of core concepts"]'::jsonb,
       '["Strengthen analytical reasoning with case practice"]'::jsonb,
       '[]'::jsonb,
       '["Practise two industry case studies a week"]'::jsonb, 'domain-v1');
  end loop;
end
$demo$;
