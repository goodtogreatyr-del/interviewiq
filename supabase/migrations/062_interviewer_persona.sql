-- INTERVIEWIQ migration 062: the placement team chooses who interviews their students.
alter table public.colleges add column if not exists interviewer_persona text not null default 'female';
alter table public.colleges drop constraint if exists colleges_interviewer_persona_check;
alter table public.colleges add constraint colleges_interviewer_persona_check
  check (interviewer_persona in ('female', 'male', 'student_choice'));

create or replace function public.set_college_interviewer(p_college_id uuid, p_persona text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_persona is null or p_persona not in ('female', 'male', 'student_choice') then
    raise exception 'Unsupported interviewer';
  end if;
  if not exists (
    select 1 from public.college_memberships m
    where m.college_id = p_college_id and m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head')
  ) then
    raise exception 'Only a college admin or placement head can change this';
  end if;
  update public.colleges set interviewer_persona = p_persona where id = p_college_id;
end;
$function$;
revoke all on function public.set_college_interviewer(uuid, text) from public, anon;
grant execute on function public.set_college_interviewer(uuid, text) to authenticated;

create or replace function public.get_my_interviewer()
returns text
language sql
stable
security definer
set search_path = ''
as $function$
  select c.interviewer_persona from public.college_memberships m
  join public.colleges c on c.id = m.college_id
  where m.user_id = auth.uid() and m.role = 'student' order by m.created_at limit 1;
$function$;
revoke all on function public.get_my_interviewer() from public, anon;
grant execute on function public.get_my_interviewer() to authenticated;
