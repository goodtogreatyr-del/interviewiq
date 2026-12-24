-- 068: counts how often a student turns an old resume into a new one with AI, so the OpenAI cost stays bounded.
-- Only the time is kept. The old resume itself is never stored.
create table if not exists public.resume_ai_uses (
  id bigint generated always as identity primary key,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  used_at timestamptz not null default now()
);
create index if not exists idx_resume_ai_uses on public.resume_ai_uses(student_id, used_at desc);
alter table public.resume_ai_uses enable row level security;
revoke all on public.resume_ai_uses from anon, public, authenticated;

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
  if (select count(*) from public.resume_ai_uses u where u.student_id = v_student and u.used_at > now() - interval '24 hours') >= 8 then
    return false;
  end if;
  insert into public.resume_ai_uses (student_id) values (v_student);
  return true;
end;
$function$;
revoke all on function public.resume_ai_take() from public, anon;
grant execute on function public.resume_ai_take() to authenticated;
