-- INTERVIEWIQ migration 058: optional video interviews and presence scoring.
--
-- A student may now turn the camera on. No video and no image is ever stored: the browser takes a few
-- still frames during the interview, they are sent once to the assessor with the transcript, and they are
-- discarded in the same request. Only the resulting presence scores are saved.
--
-- Presence is scored on five things a candidate can actually control. It is never used to judge appearance.

alter table public.interview_sessions add column if not exists media_mode text not null default 'audio';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'interview_sessions_media_mode_check') then
    alter table public.interview_sessions add constraint interview_sessions_media_mode_check
      check (media_mode in ('audio', 'video'));
  end if;
end;
$$;
alter table public.interview_sessions add column if not exists camera_consent_at timestamptz;

alter table public.assessment_reports add column if not exists presence_scores jsonb;
alter table public.assessment_reports add column if not exists presence_overall integer;
alter table public.assessment_reports add column if not exists media_mode text not null default 'audio';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'assessment_reports_presence_overall_check') then
    alter table public.assessment_reports add constraint assessment_reports_presence_overall_check
      check (presence_overall is null or presence_overall between 0 and 100);
  end if;
end;
$$;

-- the student records the camera choice on their own live interview
create or replace function public.set_interview_media(p_interview uuid, p_mode text, p_camera_consent boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_mode not in ('audio', 'video') then
    raise exception 'Media mode must be audio or video';
  end if;
  if p_mode = 'video' and not coalesce(p_camera_consent, false) then
    raise exception 'Camera consent is required for a video interview';
  end if;

  select s.id into v_student from public.student_profiles s where s.user_id = auth.uid() limit 1;
  if v_student is null then
    raise exception 'Student profile not found';
  end if;

  update public.interview_sessions i
     set media_mode = p_mode,
         camera_consent_at = case when p_mode = 'video' then now() else null end
   where i.id = p_interview and i.student_id = v_student and i.status = 'in_progress';
end;
$function$;

revoke all on function public.set_interview_media(uuid, text, boolean) from public, anon;
grant execute on function public.set_interview_media(uuid, text, boolean) to authenticated;

-- presence is attached to the report the student just generated for their own interview
create or replace function public.attach_presence_scores(p_report_id uuid, p_scores jsonb, p_overall integer)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_ok boolean;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_overall is null or p_overall < 0 or p_overall > 100 then
    raise exception 'Presence score must be between 0 and 100';
  end if;

  select s.id into v_student from public.student_profiles s where s.user_id = auth.uid() limit 1;
  select exists (
    select 1 from public.assessment_reports r
    join public.interview_sessions i on i.id = r.interview_id and i.college_id = r.college_id
    where r.id = p_report_id and i.student_id = v_student
  ) into v_ok;
  if not v_ok then
    raise exception 'Report not found';
  end if;

  update public.assessment_reports
     set presence_scores = p_scores, presence_overall = p_overall, media_mode = 'video'
   where id = p_report_id;
end;
$function$;

revoke all on function public.attach_presence_scores(uuid, jsonb, integer) from public, anon;
grant execute on function public.attach_presence_scores(uuid, jsonb, integer) to authenticated;

-- presence for the placement dashboards: overall, per dimension, and split by section, domain and batch
create or replace function public.get_presence_analytics(p_college_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id and m.user_id = auth.uid()
      and m.role in ('college_admin', 'placement_head', 'placement_staff')
  ) then
    raise exception 'Active placement-team membership required';
  end if;

  with scored as (
    select r.presence_overall, r.presence_scores, s.section, s.specialization, s.batch_id
    from public.assessment_reports r
    join public.interview_sessions i on i.id = r.interview_id and i.college_id = r.college_id
    join public.student_profiles s on s.id = i.student_id and s.college_id = i.college_id
    where r.college_id = p_college_id and r.presence_overall is not null
  ),
  dims as (
    select entry.key as dimension, round(avg((entry.value #>> '{}')::numeric), 1) as average_score
    from scored
    cross join lateral jsonb_each(scored.presence_scores) as entry(key, value)
    where jsonb_typeof(entry.value) = 'number'
    group by entry.key
  )
  select jsonb_build_object(
    'video_reports', (select count(*) from scored),
    'average', (select round(avg(presence_overall), 1) from scored),
    'dimensions', coalesce((select jsonb_agg(jsonb_build_object('dimension', dimension, 'average_score', average_score) order by average_score) from dims), '[]'::jsonb),
    'by_section', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(nullif(trim(section), ''), 'Not set'), 'count', c, 'average_score', avg_score) order by coalesce(nullif(trim(section), ''), 'Not set'))
      from (select section, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by section) t), '[]'::jsonb),
    'by_domain', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(nullif(trim(specialization), ''), 'Not specified'), 'count', c, 'average_score', avg_score) order by avg_score)
      from (select specialization, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by specialization) t), '[]'::jsonb),
    'by_batch', coalesce((
      select jsonb_agg(jsonb_build_object('label', coalesce(b.name, 'Unassigned'), 'count', t.c, 'average_score', t.avg_score) order by t.avg_score)
      from (select batch_id, count(*) as c, round(avg(presence_overall), 1) as avg_score from scored group by batch_id) t
      left join public.college_batches b on b.id = t.batch_id and b.college_id = p_college_id), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.get_presence_analytics(uuid) from public, anon;
grant execute on function public.get_presence_analytics(uuid) to authenticated;
