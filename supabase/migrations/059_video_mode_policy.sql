alter table public.colleges add column if not exists interview_video_mode text not null default 'student_choice';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'colleges_interview_video_mode_check') then
    alter table public.colleges add constraint colleges_interview_video_mode_check
      check (interview_video_mode in ('audio_only', 'frames', 'full', 'student_choice'));
  end if;
end;
$$;

alter table public.interview_sessions drop constraint if exists interview_sessions_media_mode_check;
alter table public.interview_sessions add constraint interview_sessions_media_mode_check
  check (media_mode in ('audio', 'video', 'frames', 'full'));
alter table public.assessment_reports add column if not exists presence_detail text;

create or replace function public.set_college_video_mode(p_mode text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_mode not in ('audio_only', 'frames', 'full', 'student_choice') then
    raise exception 'Unsupported video mode';
  end if;
  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head') limit 1;
  if v_college is null then
    raise exception 'Only a college admin or placement head can change this';
  end if;
  update public.colleges set interview_video_mode = p_mode where id = v_college;
end;
$function$;

revoke all on function public.set_college_video_mode(text) from public, anon;
grant execute on function public.set_college_video_mode(text) to authenticated;

create or replace function public.get_my_interview_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_student uuid;
  v_hr_limit integer;
  v_dom_limit integer;
  v_hr_extra integer;
  v_dom_extra integer;
  v_video_mode text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select m.college_id into v_college from public.college_memberships m
   where m.user_id = auth.uid() and m.role = 'student' order by m.created_at limit 1;
  if v_college is null then
    raise exception 'Active student membership required';
  end if;
  select s.id, coalesce(s.extra_hr_interviews, 0), coalesce(s.extra_domain_interviews, 0)
    into v_student, v_hr_extra, v_dom_extra
  from public.student_profiles s where s.user_id = auth.uid() and s.college_id = v_college limit 1;
  if v_student is null then
    raise exception 'Student profile not found';
  end if;
  select c.hr_interview_limit, c.domain_interview_limit, c.interview_video_mode
    into v_hr_limit, v_dom_limit, v_video_mode
  from public.colleges c where c.id = v_college;

  return jsonb_build_object(
    'video_mode', coalesce(v_video_mode, 'student_choice'),
    'hr', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'HR'),
      'limit', case when v_hr_limit is null then null else v_hr_limit + v_hr_extra end),
    'domain', jsonb_build_object(
      'used', app_private.interview_attempts(v_student, v_college, 'DOMAIN'),
      'limit', case when v_dom_limit is null then null else v_dom_limit + v_dom_extra end));
end;
$function$;

revoke all on function public.get_my_interview_quota() from public, anon;
grant execute on function public.get_my_interview_quota() to authenticated;
