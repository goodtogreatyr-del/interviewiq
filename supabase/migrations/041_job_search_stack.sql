-- INTERVIEWIQ platform migration 041: Job Search stack (separate from the Interview stack)
-- Adds its own tables only. No interview, report or dashboard table is changed.
-- Safe to re-run: every statement is idempotent.
--
-- Access model
--   * college_admin / placement_head : configure actors, keywords, publish the board, see everything
--   * placement_staff                 : read-only view of config, runs and student activity
--   * student                         : read jobs only while the board is published; own saves/ticks via RPC
--   * scheduler / Apify webhook       : no login, so they use security-definer RPCs that need the
--                                       per-college secret stored in job_settings (leaders can read it)

create table if not exists public.job_settings (
  college_id uuid primary key references public.colleges(id) on delete cascade,
  student_visible boolean not null default false,
  ingest_secret text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  max_age_days integer not null default 14 check (max_age_days between 1 and 90),
  lookback_days integer not null default 2 check (lookback_days between 1 and 30),
  max_parallel_runs integer not null default 4 check (max_parallel_runs between 1 and 20),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_sources (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  kind text not null check (kind in ('naukri', 'linkedin', 'iimjobs', 'linkedin_posts')),
  label text not null,
  actor_id text not null default '',
  enabled boolean not null default false,
  input_template jsonb not null default '{}'::jsonb,
  field_map jsonb not null default '{}'::jsonb,
  only_flagged boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, kind)
);

create table if not exists public.job_search_plans (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  keyword text not null check (length(btrim(keyword)) between 2 and 80),
  cities text[] not null default '{}',
  exp_min integer check (exp_min between 0 and 40),
  exp_max integer check (exp_max between 0 and 40),
  max_jobs integer not null default 50 check (max_jobs between 1 and 500),
  portals text[] not null default array['naukri', 'linkedin'],
  management_flag boolean not null default false,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_job_plans_college on public.job_search_plans(college_id, enabled);

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  plan_id uuid references public.job_search_plans(id) on delete set null,
  source_id uuid references public.job_sources(id) on delete set null,
  kind text not null,
  keyword text,
  trigger text not null default 'cron' check (trigger in ('cron', 'manual', 'test')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  input_used jsonb,
  max_items integer,
  apify_run_id text,
  dataset_id text,
  items_fetched integer not null default 0,
  jobs_new integer not null default 0,
  jobs_seen integer not null default 0,
  jobs_rejected integer not null default 0,
  error text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index if not exists idx_job_runs_college_status on public.job_runs(college_id, status, created_at desc);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  portal text not null,
  title text not null,
  company text not null,
  city text not null,
  remote_type text check (remote_type in ('remote', 'hybrid', 'onsite')),
  exp_min numeric(4, 1),
  exp_max numeric(4, 1),
  salary_min numeric(8, 2),
  salary_max numeric(8, 2),
  skills text[] not null default '{}',
  category text not null default 'other',
  matched_keyword text,
  posted_date date,
  job_link text not null,
  description text,
  dedupe_key text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  raw jsonb
);
create unique index if not exists uq_jobs_dedupe on public.jobs(college_id, dedupe_key);
create index if not exists idx_jobs_college_posted on public.jobs(college_id, posted_date desc nulls last, first_seen desc);
create index if not exists idx_jobs_portal_link on public.jobs(college_id, portal, job_link);

create table if not exists public.job_student_actions (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  views integer not null default 0,
  clicks integer not null default 0,
  applied boolean not null default false,
  saved boolean not null default false,
  first_click_at timestamptz,
  last_click_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (student_id, job_id)
);
create index if not exists idx_job_actions_college on public.job_student_actions(college_id, updated_at desc);

create table if not exists public.job_keyword_requests (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  keyword text not null check (length(btrim(keyword)) between 2 and 80),
  status text not null default 'open' check (status in ('open', 'added', 'declined')),
  created_at timestamptz not null default now()
);
create index if not exists idx_job_requests_college on public.job_keyword_requests(college_id, status, created_at desc);

-- ---------- privileges and row level security ----------

alter table public.job_settings enable row level security;
alter table public.job_sources enable row level security;
alter table public.job_search_plans enable row level security;
alter table public.job_runs enable row level security;
alter table public.jobs enable row level security;
alter table public.job_student_actions enable row level security;
alter table public.job_keyword_requests enable row level security;

revoke all on public.job_settings, public.job_sources, public.job_search_plans, public.job_runs,
  public.jobs, public.job_student_actions, public.job_keyword_requests from anon, public;
grant select, insert, update on public.job_settings to authenticated;
grant select, insert, update, delete on public.job_sources to authenticated;
grant select, insert, update, delete on public.job_search_plans to authenticated;
grant select on public.job_runs to authenticated;
grant select on public.jobs to authenticated;
grant select on public.job_student_actions to authenticated;
grant select, insert, update on public.job_keyword_requests to authenticated;

create or replace function app_private.jobs_board_open(target_college uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.job_settings s
    where s.college_id = target_college and s.student_visible
  );
$function$;
revoke all on function app_private.jobs_board_open(uuid) from public;
grant execute on function app_private.jobs_board_open(uuid) to authenticated;

drop policy if exists "Leaders manage job settings" on public.job_settings;
create policy "Leaders manage job settings" on public.job_settings
for all to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));

drop policy if exists "Leaders manage job sources" on public.job_sources;
create policy "Leaders manage job sources" on public.job_sources
for all to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));
drop policy if exists "Staff view job sources" on public.job_sources;
create policy "Staff view job sources" on public.job_sources
for select to authenticated
using (app_private.has_college_role(college_id, array['placement_staff']));

drop policy if exists "Leaders manage job plans" on public.job_search_plans;
create policy "Leaders manage job plans" on public.job_search_plans
for all to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));
drop policy if exists "Staff view job plans" on public.job_search_plans;
create policy "Staff view job plans" on public.job_search_plans
for select to authenticated
using (app_private.has_college_role(college_id, array['placement_staff']));

drop policy if exists "Placement team views job runs" on public.job_runs;
create policy "Placement team views job runs" on public.job_runs
for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

drop policy if exists "Members view jobs" on public.jobs;
create policy "Members view jobs" on public.jobs
for select to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or (
    app_private.has_college_role(college_id, array['student'])
    and app_private.jobs_board_open(college_id)
  )
);

drop policy if exists "Students view own job actions" on public.job_student_actions;
create policy "Students view own job actions" on public.job_student_actions
for select to authenticated
using (
  exists (
    select 1 from public.student_profiles s
    where s.id = student_id and s.user_id = (select auth.uid())
  )
  or app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
);

drop policy if exists "Students add own keyword requests" on public.job_keyword_requests;
create policy "Students add own keyword requests" on public.job_keyword_requests
for insert to authenticated
with check (
  exists (
    select 1 from public.student_profiles s
    where s.id = student_id and s.college_id = job_keyword_requests.college_id and s.user_id = (select auth.uid())
  )
);
drop policy if exists "Members view keyword requests" on public.job_keyword_requests;
create policy "Members view keyword requests" on public.job_keyword_requests
for select to authenticated
using (
  exists (
    select 1 from public.student_profiles s
    where s.id = student_id and s.user_id = (select auth.uid())
  )
  or app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
);
drop policy if exists "Leaders update keyword requests" on public.job_keyword_requests;
create policy "Leaders update keyword requests" on public.job_keyword_requests
for update to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));

-- ---------- leader setup: creates settings and the four default actor slots ----------

create or replace function public.jobs_init()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  c record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  for c in
    select m.college_id
    from public.college_memberships m
    where m.user_id = auth.uid() and m.role in ('college_admin', 'placement_head')
  loop
    insert into public.job_settings (college_id) values (c.college_id) on conflict do nothing;

    insert into public.job_sources (college_id, kind, label, actor_id, enabled, only_flagged, input_template, notes)
    values
    (c.college_id, 'naukri', 'Naukri', 'memo23/naukri-scraper', false, false,
     '{"platform":"naukri","searchQuery":"{{keyword}}","location":"{{city}}","experienceMin":"{{exp_min}}","experienceMax":"{{exp_max}}","maximumJobs":"{{max_jobs}}","sortBy":"date","freshnessDays":"{{days}}","includeDescription":true}'::jsonb,
     'Naukri jobs by keyword, city and experience.'),
    (c.college_id, 'linkedin', 'LinkedIn Jobs', 'curious_coder/linkedin-jobs-scraper', false, false,
     '{"keywords":"{{keyword}}","location":"{{city}}, India","datePosted":"{{linkedin_date}}","limitPerSource":"{{max_jobs}}","scrapeCompany":false}'::jsonb,
     'LinkedIn job search. LinkedIn has no years-of-experience filter, so experience is not sent.'),
    (c.college_id, 'iimjobs', 'iimjobs', 'data_daemon/iimjobs-jobs-scraper', false, true,
     '{"queries":["{{keyword}}"],"locations":["{{city}}"],"minExperience":"{{exp_min}}","maxExperience":"{{exp_max}}","postedWithinDays":"{{days}}","maxJobsPerQuery":"{{max_jobs}}","maxJobs":"{{max_jobs}}","includeDescription":true,"site":"iimjobs"}'::jsonb,
     'Management / finance roles. Runs only for keywords flagged management/finance.'),
    (c.college_id, 'linkedin_posts', 'LinkedIn Posts (hiring posts)', 'harvestapi/linkedin-post-search', false, false,
     '{"searchQueries":["hiring {{keyword}} {{city}}"],"maxPosts":"{{max_jobs}}","postedLimit":"{{posted_limit}}","sortBy":"date"}'::jsonb,
     'Finds LinkedIn posts where people announce openings. Keywords come from the search plans. Swap the actor here if it does not perform.')
    on conflict (college_id, kind) do nothing;
  end loop;
end;
$function$;
revoke all on function public.jobs_init() from public, anon;
grant execute on function public.jobs_init() to authenticated;

-- ---------- who am I, for the landing page and the student board ----------

create or replace function public.jobs_board_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  m record;
  v_open boolean := false;
begin
  if auth.uid() is null then
    return jsonb_build_object('role', null, 'open', false);
  end if;
  select cm.college_id, cm.role into m
  from public.college_memberships cm
  where cm.user_id = auth.uid()
  order by case cm.role when 'college_admin' then 1 when 'placement_head' then 2 when 'placement_staff' then 3 else 4 end
  limit 1;
  if m.college_id is null then
    return jsonb_build_object('role', null, 'open', false);
  end if;
  select coalesce(s.student_visible, false) into v_open
  from public.job_settings s where s.college_id = m.college_id;
  return jsonb_build_object('role', m.role, 'college_id', m.college_id, 'open', coalesce(v_open, false));
end;
$function$;
revoke all on function public.jobs_board_status() from public, anon;
grant execute on function public.jobs_board_status() to authenticated;

-- ---------- student actions (view / apply click / "I applied" / saved) ----------

create or replace function public.job_record_action(p_job_id uuid, p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_action not in ('view', 'click', 'applied_on', 'applied_off', 'save_on', 'save_off') then
    raise exception 'Unknown action';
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

  insert into public.job_student_actions (college_id, student_id, job_id)
  values (v_college, v_student, p_job_id)
  on conflict (student_id, job_id) do nothing;

  update public.job_student_actions a set
    views = a.views + case when p_action = 'view' then 1 else 0 end,
    clicks = a.clicks + case when p_action = 'click' then 1 else 0 end,
    first_click_at = case when p_action = 'click' then coalesce(a.first_click_at, now()) else a.first_click_at end,
    last_click_at = case when p_action = 'click' then now() else a.last_click_at end,
    applied = case p_action when 'applied_on' then true when 'applied_off' then false else a.applied end,
    saved = case p_action when 'save_on' then true when 'save_off' then false else a.saved end,
    updated_at = now()
  where a.student_id = v_student and a.job_id = p_job_id;
end;
$function$;
revoke all on function public.job_record_action(uuid, text) from public, anon;
grant execute on function public.job_record_action(uuid, text) to authenticated;

-- ---------- scheduler / webhook RPCs (secret based, no login) ----------

create or replace function app_private.jobs_college_for_secret(p_secret text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select s.college_id from public.job_settings s
  where p_secret is not null and length(p_secret) >= 32 and s.ingest_secret = p_secret
  limit 1;
$function$;
revoke all on function app_private.jobs_college_for_secret(text) from public;

create or replace function public.jobs_cron_plan(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
  v_settings public.job_settings;
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  select * into v_settings from public.job_settings where college_id = v_college;
  return jsonb_build_object(
    'college_id', v_college,
    'lookback_days', v_settings.lookback_days,
    'max_parallel_runs', v_settings.max_parallel_runs,
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'actor_id', s.actor_id,
        'input_template', s.input_template, 'only_flagged', s.only_flagged))
      from public.job_sources s
      where s.college_id = v_college and s.enabled and btrim(s.actor_id) <> ''), '[]'::jsonb),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'keyword', p.keyword, 'cities', p.cities, 'exp_min', p.exp_min, 'exp_max', p.exp_max,
        'max_jobs', p.max_jobs, 'portals', p.portals, 'management_flag', p.management_flag))
      from public.job_search_plans p
      where p.college_id = v_college and p.enabled), '[]'::jsonb)
  );
end;
$function$;

create or replace function public.jobs_queue_runs(p_secret text, p_runs jsonb, p_trigger text, p_dedupe boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
  v_count integer := 0;
  r jsonb;
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  if p_trigger not in ('cron', 'manual', 'test') then
    raise exception 'Bad trigger';
  end if;
  for r in select * from jsonb_array_elements(coalesce(p_runs, '[]'::jsonb)) loop
    if p_dedupe and exists (
      select 1 from public.job_runs x
      where x.college_id = v_college
        and x.plan_id = nullif(r->>'plan_id', '')::uuid
        and x.source_id = nullif(r->>'source_id', '')::uuid
        and timezone('Asia/Kolkata', x.created_at)::date = timezone('Asia/Kolkata', now())::date
        and x.status <> 'failed'
    ) then
      continue;
    end if;
    insert into public.job_runs (college_id, plan_id, source_id, kind, keyword, trigger, status, input_used, max_items)
    values (
      v_college,
      nullif(r->>'plan_id', '')::uuid,
      nullif(r->>'source_id', '')::uuid,
      coalesce(r->>'kind', 'unknown'),
      r->>'keyword',
      p_trigger,
      'queued',
      r->'input',
      nullif(r->>'max_items', '')::integer
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

create or replace function public.jobs_pending_runs(p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'status', r.status, 'keyword', r.keyword,
      'apify_run_id', r.apify_run_id, 'dataset_id', r.dataset_id,
      'input', r.input_used, 'max_items', r.max_items,
      'actor_id', (select s.actor_id from public.job_sources s where s.id = r.source_id),
      'field_map', (select s.field_map from public.job_sources s where s.id = r.source_id))
      order by r.created_at)
    from public.job_runs r
    where r.college_id = v_college and r.status in ('queued', 'running')), '[]'::jsonb);
end;
$function$;

create or replace function public.jobs_run_update(p_secret text, p_run uuid, p_status text, p_apify_run text, p_dataset text, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  if p_status not in ('queued', 'running', 'succeeded', 'failed') then
    raise exception 'Bad status';
  end if;
  update public.job_runs r set
    status = p_status,
    apify_run_id = coalesce(p_apify_run, r.apify_run_id),
    dataset_id = coalesce(p_dataset, r.dataset_id),
    error = left(p_error, 500),
    started_at = case when p_status = 'running' then coalesce(r.started_at, now()) else r.started_at end,
    finished_at = case when p_status in ('succeeded', 'failed') then now() else r.finished_at end
  where r.id = p_run and r.college_id = v_college;
end;
$function$;

create or replace function public.jobs_ingest(p_secret text, p_run uuid, p_jobs jsonb, p_fetched integer, p_rejected integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid := app_private.jobs_college_for_secret(p_secret);
  v_new integer;
  v_seen integer;
begin
  if v_college is null then
    raise exception 'Invalid secret';
  end if;
  if jsonb_typeof(coalesce(p_jobs, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_jobs, '[]'::jsonb)) > 2000 then
    raise exception 'Bad job batch';
  end if;

  with incoming as (
    select distinct on (x.dedupe_key) x.*
    from jsonb_to_recordset(coalesce(p_jobs, '[]'::jsonb)) as x(
      portal text, title text, company text, city text, remote_type text,
      exp_min numeric, exp_max numeric, salary_min numeric, salary_max numeric,
      skills text[], category text, matched_keyword text, posted_date date,
      job_link text, description text, dedupe_key text, raw jsonb)
    where x.title is not null and x.company is not null and x.city is not null
      and x.job_link is not null and x.dedupe_key is not null and x.portal is not null
    order by x.dedupe_key
  ),
  upd as (
    update public.jobs j set last_seen = now()
    from incoming i
    where j.college_id = v_college
      and (j.dedupe_key = i.dedupe_key or (j.portal = i.portal and j.job_link = i.job_link))
    returning j.id
  ),
  ins as (
    insert into public.jobs (college_id, portal, title, company, city, remote_type, exp_min, exp_max,
      salary_min, salary_max, skills, category, matched_keyword, posted_date, job_link, description, dedupe_key, raw)
    select v_college, i.portal, left(i.title, 300), left(i.company, 200), left(i.city, 100),
      case when i.remote_type in ('remote', 'hybrid', 'onsite') then i.remote_type else null end,
      i.exp_min, i.exp_max, i.salary_min, i.salary_max, coalesce(i.skills, '{}'),
      coalesce(nullif(i.category, ''), 'other'), left(i.matched_keyword, 80), i.posted_date,
      left(i.job_link, 1000), left(i.description, 3000), i.dedupe_key, i.raw
    from incoming i
    where not exists (
      select 1 from public.jobs j
      where j.college_id = v_college
        and (j.dedupe_key = i.dedupe_key or (j.portal = i.portal and j.job_link = i.job_link))
    )
    returning id
  )
  select (select count(*) from ins), (select count(*) from upd) into v_new, v_seen;

  if p_run is not null then
    update public.job_runs r set
      items_fetched = greatest(coalesce(p_fetched, 0), 0),
      jobs_new = v_new,
      jobs_seen = v_seen,
      jobs_rejected = greatest(coalesce(p_rejected, 0), 0)
    where r.id = p_run and r.college_id = v_college;
  end if;
  return jsonb_build_object('new', v_new, 'seen', v_seen);
end;
$function$;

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
  delete from public.jobs j
  where j.college_id = v_college
    and coalesce(j.posted_date, j.first_seen::date) < (current_date - v_days);
  get diagnostics v_deleted = row_count;
  delete from public.job_runs r where r.college_id = v_college and r.created_at < now() - interval '60 days';
  return v_deleted;
end;
$function$;

revoke all on function public.jobs_cron_plan(text), public.jobs_queue_runs(text, jsonb, text, boolean),
  public.jobs_pending_runs(text), public.jobs_run_update(text, uuid, text, text, text, text),
  public.jobs_ingest(text, uuid, jsonb, integer, integer), public.jobs_purge(text) from public;
grant execute on function public.jobs_cron_plan(text), public.jobs_queue_runs(text, jsonb, text, boolean),
  public.jobs_pending_runs(text), public.jobs_run_update(text, uuid, text, text, text, text),
  public.jobs_ingest(text, uuid, jsonb, integer, integer), public.jobs_purge(text) to anon, authenticated;
