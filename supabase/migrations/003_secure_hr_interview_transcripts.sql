-- INTERVIEWIQ: Secure HR interview transcript persistence
-- Adds server-validated RPCs. No client receives direct INSERT/UPDATE privileges.
-- Apply once in Supabase SQL Editor after migration 002 has been applied.

alter table public.interview_sessions
  add column if not exists transcript jsonb not null default '[]'::jsonb;

alter table public.interview_sessions
  add constraint interview_sessions_transcript_is_array
  check (jsonb_typeof(transcript) = 'array');

create or replace function public.start_hr_interview_session()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_student_id uuid;
  v_session_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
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
    college_id, student_id, interview_type, status, started_at, transcript
  )
  values (
    v_college_id, v_student_id, 'HR', 'in_progress', now(), '[]'::jsonb
  )
  returning id into v_session_id;

  return v_session_id;
end;
$$;

create or replace function public.append_hr_interview_transcript(
  p_session_id uuid,
  p_speaker text,
  p_text text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  where i.id = p_session_id
    and i.status = 'in_progress'
    and s.user_id = v_user_id
  limit 1;

  if v_student_id is null then
    raise exception 'Active interview session not found';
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
    and status = 'in_progress';
end;
$$;

create or replace function public.complete_hr_interview_session(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
  where i.id = p_session_id
    and i.student_id = s.id
    and i.college_id = s.college_id
    and s.user_id = v_user_id
    and i.status = 'in_progress';

  if not found then
    raise exception 'Active interview session not found';
  end if;
end;
$$;

revoke all on function public.start_hr_interview_session() from public, anon;
revoke all on function public.append_hr_interview_transcript(uuid, text, text) from public, anon;
revoke all on function public.complete_hr_interview_session(uuid) from public, anon;

grant execute on function public.start_hr_interview_session() to authenticated;
grant execute on function public.append_hr_interview_transcript(uuid, text, text) to authenticated;
grant execute on function public.complete_hr_interview_session(uuid) to authenticated;
