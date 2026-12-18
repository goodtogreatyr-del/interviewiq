-- INTERVIEWIQ migration 040
-- Lets a student hide a completed interview that can never be assessed (for example,
-- almost no candidate speech) from their "awaiting assessment" list. The interview row
-- is kept for audit and admin records; only dismissed_at is set.

alter table public.interview_sessions
  add column if not exists dismissed_at timestamptz;

create or replace function public.dismiss_my_interview(p_interview_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  update public.interview_sessions i
     set dismissed_at = now()
    from public.student_profiles s
   where i.id = p_interview_id
     and s.id = i.student_id
     and s.college_id = i.college_id
     and s.user_id = v_user_id
     and i.status = 'completed'
     and i.dismissed_at is null
     and not exists (
       select 1
       from public.assessment_reports r
       where r.interview_id = i.id
         and r.college_id = i.college_id
     );

  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$function$;

revoke all on function public.dismiss_my_interview(uuid) from public, anon;
grant execute on function public.dismiss_my_interview(uuid) to authenticated;
