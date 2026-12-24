-- 064: Job Search for students
--   1. search_text: one searchable column (title, company, searched role, skills; the description too when a portal gives no skills)
--   2. closed: an old job somebody applied to is hidden from the board but kept, so the application history is not lost
--   3. jobs_board_facets(): which details each portal really gives, so the page hides filters that cannot work
--   4. student_resumes: a student's resumes, one per target role (private to the student)
--   5. applied_at / resume used on each application, and job_mark_applied()
-- Safe to re-run.

-- ---------- 1 and 2: jobs ----------
create or replace function app_private.jobs_search_text(p_title text, p_company text, p_keyword text, p_skills text[], p_description text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select lower(concat_ws(' ', p_title, p_company, p_keyword, array_to_string(p_skills, ' '),
    case when coalesce(cardinality(p_skills), 0) = 0 then p_description end));
$function$;
revoke all on function app_private.jobs_search_text(text, text, text, text[], text) from public;

alter table public.jobs add column if not exists search_text text
  generated always as (app_private.jobs_search_text(title, company, matched_keyword, skills, description)) stored;
alter table public.jobs add column if not exists closed boolean not null default false;

create or replace function public.jobs_purge(p_secret text)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
  v_days integer;
  v_deleted integer;
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  select max_age_days into v_days from public.job_settings where college_id = v_college;
  -- a job somebody applied to only leaves the board; deleting it would also delete the student's application
  update public.jobs j set closed = true
  where j.college_id = v_college and not j.closed
    and coalesce(j.posted_date, j.first_seen::date) < (current_date - v_days)
    and exists (select 1 from public.job_student_actions a where a.job_id = j.id and a.applied);
  delete from public.jobs j
  where j.college_id = v_college
    and coalesce(j.posted_date, j.first_seen::date) < (current_date - v_days)
    and not exists (select 1 from public.job_student_actions a where a.job_id = j.id and a.applied);
  get diagnostics v_deleted = row_count;
  delete from public.job_runs r where r.college_id = v_college and r.created_at < now() - interval '60 days';
  return v_deleted;
end;
$function$;
revoke all on function public.jobs_purge(text) from public;
grant execute on function public.jobs_purge(text) to anon, authenticated;

-- ---------- 3: what each portal gives (row level security decides which jobs are counted) ----------
create or replace function public.jobs_board_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  select jsonb_build_object(
    'portals', coalesce((
      select jsonb_object_agg(p.portal, jsonb_build_object('jobs', p.n, 'experience', p.e, 'salary', p.s))
      from (select j.portal, count(*) as n,
              count(*) filter (where j.exp_min is not null or j.exp_max is not null) as e,
              count(*) filter (where j.salary_min is not null or j.salary_max is not null) as s
            from public.jobs j where not j.closed group by j.portal) p), '{}'::jsonb),
    'cities', coalesce((
      select jsonb_agg(c.city order by c.n desc, c.city)
      from (select btrim(x.city) as city, count(*) as n
            from public.jobs j cross join lateral unnest(string_to_array(j.city, ',')) as x(city)
            where not j.closed and j.portal <> 'linkedin_post' and btrim(x.city) not in ('', 'India')
            group by 1 order by 2 desc, 1 limit 40) c), '[]'::jsonb));
$function$;
revoke all on function public.jobs_board_facets() from public, anon;
grant execute on function public.jobs_board_facets() to authenticated;

-- ---------- 4: resumes ----------
create table if not exists public.student_resumes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  target_role text not null check (length(btrim(target_role)) between 2 and 60),
  content jsonb not null default '{}'::jsonb check (jsonb_typeof(content) = 'object' and length(content::text) <= 40000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_student_resumes_role on public.student_resumes(student_id, lower(btrim(target_role)));

alter table public.student_resumes enable row level security;
revoke all on public.student_resumes from anon, public;
grant select, insert, update, delete on public.student_resumes to authenticated;
drop policy if exists "Students manage own resumes" on public.student_resumes;
create policy "Students manage own resumes" on public.student_resumes
for all to authenticated
using (exists (select 1 from public.student_profiles s where s.id = student_id and s.user_id = (select auth.uid())))
with check (exists (select 1 from public.student_profiles s where s.id = student_id and s.college_id = student_resumes.college_id and s.user_id = (select auth.uid())));

create or replace function app_private.student_resumes_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.student_resumes r where r.student_id = new.student_id) >= 12 then
    raise exception 'You can keep up to 12 resumes. Delete one you no longer need.';
  end if;
  return new;
end;
$function$;
revoke all on function app_private.student_resumes_guard() from public;
drop trigger if exists student_resumes_guard on public.student_resumes;
create trigger student_resumes_guard before insert or update on public.student_resumes
for each row execute function app_private.student_resumes_guard();

-- ---------- 5: applications ----------
alter table public.job_student_actions add column if not exists applied_at timestamptz;
alter table public.job_student_actions add column if not exists resume_id uuid references public.student_resumes(id) on delete set null;
alter table public.job_student_actions add column if not exists resume_role text; -- stays readable if the resume is deleted later

create or replace function public.job_mark_applied(p_job_id uuid, p_applied boolean, p_resume_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select s.id, s.college_id into v_student, v_college
  from public.student_profiles s
  join public.college_memberships m on m.college_id = s.college_id and m.user_id = s.user_id and m.role = 'student'
  where s.user_id = auth.uid()
  limit 1;
  if v_student is null then
    raise exception 'Student profile required';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job_id and j.college_id = v_college)
     or not app_private.jobs_board_open(v_college) then
    raise exception 'Job not available';
  end if;
  if p_resume_id is not null then
    select r.target_role into v_role from public.student_resumes r where r.id = p_resume_id and r.student_id = v_student;
    if v_role is null then
      raise exception 'Resume not found';
    end if;
  end if;
  insert into public.job_student_actions as a (college_id, student_id, job_id, applied, applied_at, resume_id, resume_role)
  values (v_college, v_student, p_job_id, p_applied, case when p_applied then now() end,
    case when p_applied then p_resume_id end, case when p_applied then v_role end)
  on conflict (student_id, job_id) do update set
    applied = excluded.applied,
    applied_at = case when excluded.applied then coalesce(a.applied_at, now()) end,
    resume_id = case when excluded.applied then coalesce(excluded.resume_id, a.resume_id) end,
    resume_role = case when excluded.applied then coalesce(excluded.resume_role, a.resume_role) end,
    updated_at = now();
end;
$function$;
revoke all on function public.job_mark_applied(uuid, boolean, uuid) from public, anon;
grant execute on function public.job_mark_applied(uuid, boolean, uuid) to authenticated;

-- ---------- repair jobs already saved ----------
-- The field was guessed from skills before the title, so a sales job could be filed under IT.
update public.jobs set category = 'sales'
where portal <> 'linkedin_post' and category <> 'sales' and title ~* '\m(sales|business development|bde|bd|inside sales|key account|relationship manager)\M';
-- LinkedIn has no experience field, but many descriptions state the years.
update public.jobs j set
  exp_min = (m.r)[1]::numeric,
  exp_max = nullif((m.r)[2], '')::numeric
from (select id, regexp_match(description, '(\d{1,2})\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?\+?\s*(?:years?|yrs?)[^.\n]{0,30}experience', 'i') as r
      from public.jobs where portal = 'linkedin' and exp_min is null and exp_max is null) m
where m.id = j.id and m.r is not null and (m.r)[1]::int <= 20;
