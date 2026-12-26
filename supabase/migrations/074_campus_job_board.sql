-- 074: Campus Job Board (placement team) and Opportunity Hub (students)
--   The placement team posts jobs it sourced itself. A job goes to students only after the team confirms it.
--   Students apply with a resume made on the platform or their own PDF; the team sees the applications,
--   can email them to the employer from its own Gmail, and sees job, section and domain analysis.
-- Safe to re-run.

-- ---------- the jobs the team posts ----------
create table if not exists public.campus_jobs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  company text not null check (length(btrim(company)) between 1 and 120),
  location text not null default '' check (length(location) <= 120),
  position text not null check (length(btrim(position)) between 2 and 120),
  salary text not null default '' check (length(salary) <= 80),
  skills text[] not null default '{}' check (cardinality(skills) <= 30),
  description text not null default '' check (length(description) <= 12000),
  field text not null default 'other' check (field in ('it', 'finance', 'marketing', 'hr', 'sales', 'operations', 'other')),
  apply_by date,
  status text not null default 'draft' check (status in ('draft', 'published', 'closed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  closed_at timestamptz
);
create index if not exists idx_campus_jobs_college on public.campus_jobs(college_id, status, published_at desc);

create or replace function app_private.campus_jobs_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    new.published_at := coalesce(new.published_at, now());
    new.closed_at := null;
  end if;
  if new.status = 'closed' and (tg_op = 'INSERT' or old.status <> 'closed') then
    new.closed_at := now();
  end if;
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  else
    new.created_by := old.created_by;
    new.college_id := old.college_id;
  end if;
  return new;
end;
$function$;
drop trigger if exists campus_jobs_touch on public.campus_jobs;
create trigger campus_jobs_touch before insert or update on public.campus_jobs
for each row execute function app_private.campus_jobs_touch();

alter table public.campus_jobs enable row level security;
revoke all on public.campus_jobs from anon, public;
grant select, insert, update, delete on public.campus_jobs to authenticated;
drop policy if exists campus_jobs_team on public.campus_jobs;
create policy campus_jobs_team on public.campus_jobs for all to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));
drop policy if exists campus_jobs_students_read on public.campus_jobs;
create policy campus_jobs_students_read on public.campus_jobs for select to authenticated
using (status in ('published', 'closed') and app_private.has_college_role(college_id, array['student']));

-- the employer's email is for the team only: students can read the job, never this
create table if not exists public.campus_job_contacts (
  job_id uuid primary key references public.campus_jobs(id) on delete cascade,
  college_id uuid not null references public.colleges(id) on delete cascade,
  employer_email text not null default '' check (length(employer_email) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.campus_job_contacts enable row level security;
revoke all on public.campus_job_contacts from anon, public;
grant select, insert, update, delete on public.campus_job_contacts to authenticated;
drop policy if exists campus_job_contacts_team on public.campus_job_contacts;
create policy campus_job_contacts_team on public.campus_job_contacts for all to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  and exists (select 1 from public.campus_jobs j where j.id = job_id and j.college_id = campus_job_contacts.college_id));

-- ---------- resumes: which app made them ----------
alter table public.student_resumes add column if not exists origin text not null default 'job_search';
alter table public.student_resumes add column if not exists campus_job_id uuid references public.campus_jobs(id) on delete set null;
do $$ begin
  alter table public.student_resumes add constraint student_resumes_origin_check check (origin in ('job_search', 'campus'));
exception when duplicate_object then null; end $$;

-- ---------- applications ----------
create table if not exists public.campus_applications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  job_id uuid not null references public.campus_jobs(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  resume_id uuid references public.student_resumes(id) on delete set null,
  cv_path text check (cv_path is null or length(cv_path) <= 300),
  cv_name text not null default '' check (length(cv_name) <= 160),
  phone text not null default '' check (length(phone) <= 25),
  note text not null default '' check (length(note) <= 600),
  status text not null default 'applied' check (status in ('applied', 'forwarded', 'shortlisted', 'not_selected', 'withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  forwarded_at timestamptz,
  unique (job_id, student_id)
);
create index if not exists idx_campus_applications_college on public.campus_applications(college_id, created_at desc);
create index if not exists idx_campus_applications_student on public.campus_applications(student_id);

alter table public.campus_applications enable row level security;
revoke all on public.campus_applications from anon, public;
grant select on public.campus_applications to authenticated;
grant update (status, forwarded_at, updated_at) on public.campus_applications to authenticated;
drop policy if exists campus_applications_own on public.campus_applications;
create policy campus_applications_own on public.campus_applications for select to authenticated
using (exists (select 1 from public.student_profiles s where s.id = student_id and s.user_id = (select auth.uid())));
drop policy if exists campus_applications_team_read on public.campus_applications;
create policy campus_applications_team_read on public.campus_applications for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']) and app_private.can_access_student(student_id, college_id));
drop policy if exists campus_applications_team_status on public.campus_applications;
create policy campus_applications_team_status on public.campus_applications for update to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']) and app_private.can_access_student(student_id, college_id))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

-- ---------- emails sent to employers ----------
create table if not exists public.campus_forwards (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  job_id uuid not null references public.campus_jobs(id) on delete cascade,
  to_email text not null check (length(to_email) between 3 and 200),
  subject text not null default '' check (length(subject) <= 200),
  application_ids uuid[] not null default '{}',
  status text not null default 'sent' check (status in ('sent', 'failed')),
  error text check (error is null or length(error) <= 300),
  gmail_id text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_at timestamptz not null default now()
);
create index if not exists idx_campus_forwards_job on public.campus_forwards(job_id, sent_at desc);
alter table public.campus_forwards enable row level security;
revoke all on public.campus_forwards from anon, public;
grant select, insert on public.campus_forwards to authenticated;
drop policy if exists campus_forwards_team on public.campus_forwards;
create policy campus_forwards_team on public.campus_forwards for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));
drop policy if exists campus_forwards_team_insert on public.campus_forwards;
create policy campus_forwards_team_insert on public.campus_forwards for insert to authenticated
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']) and sent_by = (select auth.uid()));

-- ---------- a student's own CV file: <college>/<student>/<job>-<random>.pdf ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('campus-cvs', 'campus-cvs', false, 4194304, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function app_private.campus_cv_mine(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.student_profiles s
    join public.campus_jobs j on j.college_id = s.college_id and j.status = 'published'
    where s.user_id = auth.uid()
      and p_name like s.college_id || '/' || s.id || '/' || j.id || '-%.pdf'
      and p_name !~ '\.\.');
$function$;
create or replace function app_private.campus_cv_visible(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.campus_applications a
    where a.cv_path = p_name and app_private.can_access_student(a.student_id, a.college_id));
$function$;
revoke all on function app_private.campus_cv_mine(text) from public, anon;
revoke all on function app_private.campus_cv_visible(text) from public, anon;
grant execute on function app_private.campus_cv_mine(text) to authenticated;
grant execute on function app_private.campus_cv_visible(text) to authenticated;

drop policy if exists "Students upload own campus CV" on storage.objects;
create policy "Students upload own campus CV" on storage.objects for insert to authenticated
with check (bucket_id = 'campus-cvs' and app_private.campus_cv_mine(name));
drop policy if exists "Students and the team read campus CVs" on storage.objects;
create policy "Students and the team read campus CVs" on storage.objects for select to authenticated
using (bucket_id = 'campus-cvs' and (app_private.campus_cv_visible(name) or app_private.campus_cv_mine(name)));

-- ---------- apply and withdraw ----------
create or replace function public.campus_apply(p_job uuid, p_resume uuid, p_cv_path text, p_cv_name text, p_phone text, p_note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
  v_job public.campus_jobs%rowtype;
  v_id uuid;
  v_path text := nullif(btrim(coalesce(p_cv_path, '')), '');
  v_phone text := btrim(regexp_replace(coalesce(p_phone, ''), '[^0-9+ -]', '', 'g'));
begin
  select s.id, s.college_id into v_student, v_college from public.student_profiles s
  join public.college_memberships m on m.college_id = s.college_id and m.user_id = s.user_id and m.role = 'student'
  where s.user_id = auth.uid() limit 1;
  if v_student is null then
    raise exception 'Only students can apply';
  end if;
  select * into v_job from public.campus_jobs j where j.id = p_job and j.college_id = v_college;
  if not found or v_job.status = 'draft' then
    raise exception 'This job is not open';
  end if;
  if v_job.status = 'closed' or (v_job.apply_by is not null and v_job.apply_by < timezone('Asia/Kolkata', now())::date) then
    raise exception 'Applications for this job are closed';
  end if;
  if p_resume is null and v_path is null then
    raise exception 'Choose a resume or upload your CV';
  end if;
  if p_resume is not null and not exists (select 1 from public.student_resumes r where r.id = p_resume and r.student_id = v_student) then
    raise exception 'That resume was not found';
  end if;
  if v_path is not null and v_path not like v_college || '/' || v_student || '/' || p_job || '-%.pdf' then
    raise exception 'That CV file was not found';
  end if;
  if length(regexp_replace(v_phone, '[^0-9]', '', 'g')) not between 10 and 13 then
    raise exception 'Enter your mobile number (10 digits)';
  end if;
  insert into public.campus_applications as a (college_id, job_id, student_id, resume_id, cv_path, cv_name, phone, note)
  values (v_college, p_job, v_student, case when v_path is null then p_resume end, v_path, left(coalesce(p_cv_name, ''), 160), left(v_phone, 25), left(btrim(coalesce(p_note, '')), 600))
  on conflict (job_id, student_id) do update
    set resume_id = excluded.resume_id, cv_path = excluded.cv_path, cv_name = excluded.cv_name, phone = excluded.phone, note = excluded.note,
        status = case when a.status in ('withdrawn', 'applied') then 'applied' else a.status end, updated_at = now(), created_at = case when a.status = 'withdrawn' then now() else a.created_at end
    where a.status in ('applied', 'withdrawn')
  returning a.id into v_id;
  if v_id is null then
    raise exception 'Your application has already gone to the employer and cannot be changed';
  end if;
  return v_id;
end;
$function$;

create or replace function public.campus_withdraw(p_job uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.campus_applications a set status = 'withdrawn', updated_at = now()
  where a.job_id = p_job and a.status = 'applied'
    and a.student_id in (select s.id from public.student_profiles s where s.user_id = auth.uid());
  if not found then
    raise exception 'Only an application that has not gone to the employer can be withdrawn';
  end if;
end;
$function$;
revoke all on function public.campus_apply(uuid, uuid, text, text, text, text), public.campus_withdraw(uuid) from public, anon;
grant execute on function public.campus_apply(uuid, uuid, text, text, text, text), public.campus_withdraw(uuid) to authenticated;

-- The team reads the resume a student applied with (resumes are otherwise private to the student)
create or replace function public.campus_application_cv(p_application uuid)
returns table(content jsonb, target_role text, cv_path text, student_name text)
language sql
stable
security definer
set search_path = ''
as $function$
  select r.content, r.target_role, a.cv_path, s.full_name
  from public.campus_applications a
  join public.student_profiles s on s.id = a.student_id
  left join public.student_resumes r on r.id = a.resume_id
  where a.id = p_application
    and app_private.has_college_role(a.college_id, array['college_admin', 'placement_head', 'placement_staff'])
    and app_private.can_access_student(a.student_id, a.college_id);
$function$;
revoke all on function public.campus_application_cv(uuid) from public, anon;
grant execute on function public.campus_application_cv(uuid) to authenticated;

-- ---------- Gmail for the placement team too (to email applications to employers) ----------
alter table public.gmail_links alter column student_id drop not null;
create or replace function public.gmail_link_save(p_email text, p_token_enc text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
begin
  select e.student_id, e.college_id into v_student, v_college from app_private.email_student() e;
  if v_student is null then
    select m.college_id into v_college from public.college_memberships m
    where m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head', 'placement_staff')
    order by case m.role when 'college_admin' then 1 when 'placement_head' then 2 else 3 end limit 1;
  end if;
  if v_college is null then
    raise exception 'Student or placement team profile required';
  end if;
  insert into public.gmail_links (user_id, student_id, college_id, email, token_enc)
  values (auth.uid(), v_student, v_college, left(p_email, 200), p_token_enc)
  on conflict (user_id) do update set email = excluded.email, token_enc = excluded.token_enc, connected_at = now();
end;
$function$;
revoke all on function public.gmail_link_save(text, text) from public, anon;
grant execute on function public.gmail_link_save(text, text) to authenticated;
