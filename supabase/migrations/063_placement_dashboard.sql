-- INTERVIEWIQ migration 063: one source for the placement dashboard.
-- Returns every student of the college and every interview they really gave (completed, with at least one recorded
-- answer). "domain" is the domain chosen for that interview, never the student's own profile field.
create or replace function public.get_placement_dashboard(p_college_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  return jsonb_build_object(
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.full_name, 'email', s.email,
        'batch', coalesce(b.name, 'No batch'),
        'section', coalesce(nullif(trim(s.section), ''), 'Not set')) order by s.full_name)
      from public.student_profiles s
      left join public.college_batches b on b.id = s.batch_id and b.college_id = s.college_id
      where s.college_id = p_college_id), '[]'::jsonb),
    'interviews', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'student', t.student_id, 'type', t.interview_type, 'mode', t.media_mode,
        'domain', t.domain, 'date', t.at, 'answers', t.answers,
        'seconds', case when t.secs > 0 and t.secs < 10800 then t.secs end,
        'score', t.score, 'camera', t.camera) order by t.at desc)
      from (
        select i.id, i.student_id, i.interview_type, coalesce(i.media_mode, 'audio') as media_mode,
          case when i.interview_type = 'DOMAIN' then coalesce(
            case when i.interview_context ->> 'specialization' = 'Other'
              then nullif(trim(i.interview_context ->> 'specialization_other'), '') end,
            nullif(trim(i.interview_context ->> 'specialization'), ''), 'Not specified') end as domain,
          coalesce(i.started_at, i.created_at) as at,
          coalesce(nullif(v.duration_seconds, 0), extract(epoch from i.completed_at - i.started_at)::integer) as secs,
          round(r.overall_score)::integer as score, r.presence_overall as camera,
          case when jsonb_typeof(i.transcript) = 'array'
            then (select count(*) from jsonb_array_elements(i.transcript) e where e ->> 'speaker' = 'You') else 0 end as answers,
          r.id is not null as assessed
        from public.interview_sessions i
        left join public.assessment_reports r on r.interview_id = i.id and r.college_id = i.college_id
        left join public.interview_recordings v on v.interview_id = i.id
        where i.college_id = p_college_id and i.status = 'completed'
      ) t
      where t.answers > 0 or t.assessed), '[]'::jsonb));
end;
$function$;
revoke all on function public.get_placement_dashboard(uuid) from public, anon;
grant execute on function public.get_placement_dashboard(uuid) to authenticated;
