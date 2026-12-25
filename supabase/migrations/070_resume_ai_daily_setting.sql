-- 070: the placement team sets how many AI resume rewrites each student gets in 24 hours (was fixed at 8).
alter table public.job_settings add column if not exists resume_ai_daily integer not null default 8 check (resume_ai_daily between 0 and 50);

-- the limit of the student's own college; 8 when the college has no settings row yet
create or replace function public.resume_ai_limit_for(p_student uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((select js.resume_ai_daily from public.job_settings js join public.student_profiles s on s.college_id = js.college_id where s.id = p_student), 8);
$function$;
revoke all on function public.resume_ai_limit_for(uuid) from public, anon, authenticated;

create or replace function public.resume_ai_take()
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
begin
  select s.id into v_student from public.student_profiles s
  join public.college_memberships m on m.college_id = s.college_id and m.user_id = s.user_id and m.role = 'student'
  where s.user_id = auth.uid() limit 1;
  if v_student is null then
    raise exception 'Student profile required';
  end if;
  perform pg_advisory_xact_lock(hashtext('resume-ai|' || v_student::text));
  if (select count(*) from public.resume_ai_uses u where u.student_id = v_student and u.used_at > now() - interval '24 hours') >= public.resume_ai_limit_for(v_student) then
    return false;
  end if;
  insert into public.resume_ai_uses (student_id) values (v_student);
  return true;
end;
$function$;
revoke all on function public.resume_ai_take() from public, anon;
grant execute on function public.resume_ai_take() to authenticated;

-- what the signed-in student has left, and when the next rewrite comes back
create or replace function public.resume_ai_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_limit integer;
  v_used integer;
  v_next timestamptz;
begin
  select s.id into v_student from public.student_profiles s
  join public.college_memberships m on m.college_id = s.college_id and m.user_id = s.user_id and m.role = 'student'
  where s.user_id = auth.uid() limit 1;
  if v_student is null then
    return null;
  end if;
  v_limit := public.resume_ai_limit_for(v_student);
  select count(*) into v_used from public.resume_ai_uses u where u.student_id = v_student and u.used_at > now() - interval '24 hours';
  -- the oldest use that still counts frees the next place
  if v_used >= v_limit and v_used > 0 then
    select u.used_at + interval '24 hours' into v_next from public.resume_ai_uses u
    where u.student_id = v_student and u.used_at > now() - interval '24 hours'
    order by u.used_at offset greatest(v_used - v_limit, 0) limit 1;
  end if;
  return jsonb_build_object('limit', v_limit, 'used', v_used, 'left', greatest(v_limit - v_used, 0), 'next_at', v_next);
end;
$function$;
revoke all on function public.resume_ai_status() from public, anon;
grant execute on function public.resume_ai_status() to authenticated;
