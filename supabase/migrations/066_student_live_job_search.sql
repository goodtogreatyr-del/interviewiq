-- 066: students search the job portals themselves
--   * Search shows the saved jobs at once. A portal is asked only when this role and city were not checked in the last 24 hours:
--     the first time for the last 7 days, afterwards only for the days since the last check.
--   * Every student of the college shares the result, so the same search costs nothing for the next 24 hours.
--   * Daily limits per student and per college keep the Apify cost bounded.
--   * Students only ask. The app server starts and collects the runs with the college secret (called from here through
--     pg_net), so a student's browser never sees the secret and can never write a job.
--   * The placement team's keyword plans are switched off (kept, not deleted); the daily schedules stay paused.
-- Safe to re-run.

alter table public.job_settings add column if not exists search_student_daily integer not null default 5 check (search_student_daily between 0 and 50);
alter table public.job_settings add column if not exists search_college_daily integer not null default 30 check (search_college_daily between 0 and 500);
alter table public.job_settings add column if not exists search_ping_at timestamptz;
alter table public.job_sources add column if not exists search_max integer not null default 30 check (search_max between 5 and 100);
update public.job_sources set search_max = 10 where kind = 'iimjobs' and search_max = 30;
update public.job_settings set max_parallel_runs = 9 where max_parallel_runs = 4;
update public.job_search_plans set enabled = false where enabled;

alter table public.job_runs drop constraint if exists job_runs_trigger_check;
alter table public.job_runs add constraint job_runs_trigger_check check (trigger in ('cron', 'manual', 'test', 'hot', 'search'));
alter table public.job_runs add column if not exists search_key text;
alter table public.job_runs add column if not exists batch_id uuid;
create index if not exists idx_job_runs_search on public.job_runs(college_id, search_key, created_at desc) where trigger = 'search';

create table if not exists public.job_searches (
  college_id uuid not null references public.colleges(id) on delete cascade,
  search_key text not null,
  role text not null,
  city text not null default '',
  times_requested integer not null default 1,
  created_at timestamptz not null default now(),
  last_requested_at timestamptz not null default now(),
  primary key (college_id, search_key)
);
create table if not exists public.job_search_portals (
  college_id uuid not null,
  search_key text not null,
  kind text not null,
  checked_at timestamptz not null,
  primary key (college_id, search_key, kind),
  foreign key (college_id, search_key) references public.job_searches(college_id, search_key) on delete cascade
);
alter table public.job_searches enable row level security;
alter table public.job_search_portals enable row level security;
revoke all on public.job_searches, public.job_search_portals from anon, public, authenticated;
grant select on public.job_searches, public.job_search_portals to authenticated;
drop policy if exists "Members read job searches" on public.job_searches;
create policy "Members read job searches" on public.job_searches for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or (app_private.has_college_role(college_id, array['student']) and app_private.jobs_board_open(college_id)));
drop policy if exists "Members read job search portals" on public.job_search_portals;
create policy "Members read job search portals" on public.job_search_portals for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or (app_private.has_college_role(college_id, array['student']) and app_private.jobs_board_open(college_id)));

-- "Marketing Execs", "marketing exec jobs" and "executive marketing" are the same search
create or replace function app_private.job_search_key(p_role text, p_city text)
returns text
language sql
immutable
set search_path = ''
as $function$
  with raw as (
    select unnest(regexp_split_to_array(regexp_replace(lower(coalesce(p_role, '')), '[^a-z0-9+#]+', ' ', 'g'), '\s+')) as w
  ), full_words as (
    select unnest(string_to_array(case w
      when 'exec' then 'executive' when 'execs' then 'executive' when 'mgr' then 'manager' when 'asst' then 'assistant'
      when 'ops' then 'operations' when 'bde' then 'business development executive' when 'bdm' then 'business development manager'
      when 'mktg' then 'marketing' when 'fin' then 'finance' when 'sr' then 'senior' when 'jr' then 'junior'
      when 'dev' then 'developer' else w end, ' ')) as w from raw
  ), clean as (
    select distinct case when length(w) > 3 and w like '%s' and w not like '%ss' then left(w, -1) else w end as w
    from full_words
    where w <> '' and w not in ('job','jobs','hiring','vacancy','vacancies','opening','openings','role','roles','position','fresher','freshers','for','in','at','a','an','the','and','or','of','to','with')
  )
  select case when count(*) = 0 then null
    else string_agg(w, ' ' order by w) || '@' || regexp_replace(lower(btrim(coalesce(p_city, ''))), '[^a-z]+', '-', 'g') end
  from clean;
$function$;
revoke all on function app_private.job_search_key(text, text) from public, anon, authenticated;

-- asks the app server to start and collect runs; at most once every 3 seconds for a college
create or replace function app_private.job_search_ping(p_college uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secret text;
begin
  update public.job_settings s set search_ping_at = clock_timestamp()
  where s.college_id = p_college and coalesce(s.search_ping_at, '-infinity'::timestamptz) < clock_timestamp() - interval '3 seconds'
  returning s.ingest_secret into v_secret;
  if v_secret is not null then
    perform net.http_get(url := 'https://interviewiq.worldofopportunities.in/api/jobs/tick?fast=1&secret=' || v_secret, timeout_milliseconds := 60000);
  end if;
end;
$function$;
revoke all on function app_private.job_search_ping(uuid) from public, anon, authenticated;

create or replace function app_private.job_search_state(p_college uuid, p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'running', coalesce(bool_or(p.run_status in ('queued', 'running')), false),
    'fresh', coalesce(bool_and(coalesce(p.checked_at > now() - interval '24 hours', false)), false),
    'checked_at', min(p.checked_at),
    'portals', coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'checked_at', p.checked_at, 'status', p.run_status, 'found', p.items_fetched, 'new', p.jobs_new) order by p.rank), '[]'::jsonb))
  from (
    select s.kind, c.checked_at, r.status as run_status, r.items_fetched, r.jobs_new,
      case s.kind when 'naukri' then 1 when 'linkedin' then 2 else 3 end as rank
    from public.job_sources s
    left join public.job_search_portals c on c.college_id = s.college_id and c.search_key = p_key and c.kind = s.kind
    left join lateral (
      select x.status, x.items_fetched, x.jobs_new from public.job_runs x
      where x.college_id = p_college and x.trigger = 'search' and x.search_key = p_key and x.kind = s.kind
      order by x.created_at desc limit 1) r on true
    where s.college_id = p_college and s.kind in ('naukri', 'linkedin', 'iimjobs') and s.enabled and btrim(s.actor_id) <> ''
  ) p;
$function$;
revoke all on function app_private.job_search_state(uuid, text) from public, anon, authenticated;

-- 1) the student pressed Search
create or replace function public.job_search_request(p_role text, p_city text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_role text;
  v_settings public.job_settings%rowtype;
  v_word text := btrim(regexp_replace(regexp_replace(coalesce(p_role, ''), '[^[:alnum:] +#&./-]', ' ', 'g'), '\s+', ' ', 'g'));
  v_city text := btrim(regexp_replace(regexp_replace(coalesce(p_city, ''), '[^[:alpha:] ]', ' ', 'g'), '\s+', ' ', 'g'));
  v_key text;
  v_places text[];
  v_day timestamptz := date_trunc('day', timezone('Asia/Kolkata', now())) at time zone 'Asia/Kolkata';
  v_mine integer;
  v_all integer;
  v_batch uuid := gen_random_uuid();
  v_started integer := 0;
  v_days integer;
  s record;
begin
  select c.college_id, c.role into v_college, v_role from app_private.hot_caller() c;
  v_key := app_private.job_search_key(v_word, v_city);
  if v_key is null or length(v_word) not between 2 and 60 or length(v_city) > 30 then
    raise exception 'Type a role, for example Marketing executive.';
  end if;
  select * into v_settings from public.job_settings x where x.college_id = v_college;
  if not found then
    raise exception 'Job Search is not set up yet';
  end if;
  -- one request at a time for a college, so limits are exact and a search is never started twice
  perform pg_advisory_xact_lock(hashtext('job-search|' || v_college::text));

  insert into public.job_searches as h (college_id, search_key, role, city) values (v_college, v_key, v_word, v_city)
  on conflict (college_id, search_key) do update set times_requested = h.times_requested + 1, last_requested_at = now();

  if exists (select 1 from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_key
      and r.status in ('queued', 'running') and r.created_at > now() - interval '6 minutes') then
    perform app_private.job_search_ping(v_college);
    return app_private.job_search_state(v_college, v_key) || jsonb_build_object('state', 'running');
  end if;

  if not exists (
    select 1 from public.job_sources x
    left join public.job_search_portals c on c.college_id = x.college_id and c.search_key = v_key and c.kind = x.kind
    where x.college_id = v_college and x.enabled and btrim(x.actor_id) <> '' and x.kind in ('naukri', 'linkedin', 'iimjobs')
      and coalesce(c.checked_at, '-infinity'::timestamptz) < now() - interval '24 hours') then
    return app_private.job_search_state(v_college, v_key) || jsonb_build_object('state', 'cached');
  end if;

  -- limits count searches, not portals; a search where every portal failed is not counted
  select count(distinct r.batch_id), count(distinct r.batch_id) filter (where r.requested_by = auth.uid()) into v_all, v_mine
  from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.created_at >= v_day and r.status <> 'failed';
  if v_all >= v_settings.search_college_daily or (v_role = 'student' and v_mine >= v_settings.search_student_daily) then
    return app_private.job_search_state(v_college, v_key) || jsonb_build_object('state', 'cap',
      'scope', case when v_all >= v_settings.search_college_daily then 'college' else 'student' end);
  end if;

  v_places := case lower(v_city) when '' then '{}'::text[] when 'delhi ncr' then array['Delhi', 'Gurgaon', 'Noida'] when 'gurugram' then array['Gurgaon'] else array[v_city] end;

  for s in
    select x.id, x.kind, x.search_max, c.checked_at from public.job_sources x
    left join public.job_search_portals c on c.college_id = x.college_id and c.search_key = v_key and c.kind = x.kind
    where x.college_id = v_college and x.enabled and btrim(x.actor_id) <> '' and x.kind in ('naukri', 'linkedin', 'iimjobs')
      and coalesce(c.checked_at, '-infinity'::timestamptz) < now() - interval '24 hours'
      and not exists (select 1 from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_key
        and r.kind = x.kind and r.status = 'failed' and r.created_at > now() - interval '10 minutes') -- do not hammer a portal that just failed
  loop
    -- days are counted on the Indian calendar and include the day of the last check, so nothing falls between two checks
    v_days := case when s.checked_at is null then 7
      else least(7, (timezone('Asia/Kolkata', now())::date - timezone('Asia/Kolkata', s.checked_at)::date) + 1) end;
    insert into public.job_runs (college_id, source_id, kind, keyword, trigger, status, max_items, requested_by, search_key, batch_id, input_used)
    values (v_college, s.id, s.kind, v_word, 'search', 'queued', s.search_max, auth.uid(), v_key, v_batch,
      jsonb_build_object('_fill', jsonb_build_object('keyword', v_word, 'cities', to_jsonb(v_places), 'days', v_days, 'max_jobs', s.search_max,
        'last_day', s.checked_at is not null and s.checked_at > now() - interval '36 hours')));
    v_started := v_started + 1;
  end loop;

  if v_started = 0 then
    return app_private.job_search_state(v_college, v_key) || jsonb_build_object('state', 'failed');
  end if;
  perform public.jobs_purge(v_settings.ingest_secret);
  perform app_private.job_search_ping(v_college);
  return app_private.job_search_state(v_college, v_key) || jsonb_build_object('state', 'running');
end;
$function$;

-- 2) the page asks how it is going. Costs nothing and never starts a search.
create or replace function public.job_search_status(p_role text, p_city text default '')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_key text;
  v_state jsonb;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  v_key := app_private.job_search_key(p_role, p_city);
  if v_key is null then
    return jsonb_build_object('running', false, 'fresh', false, 'portals', '[]'::jsonb);
  end if;
  update public.job_runs r set status = 'failed', error = 'No answer in time', finished_at = now()
  where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_key and r.status in ('queued', 'running')
    and (r.created_at < now() - interval '6 minutes' or (r.status = 'running' and r.apify_run_id is null and r.started_at < now() - interval '2 minutes'));
  v_state := app_private.job_search_state(v_college, v_key);
  if (v_state ->> 'running')::boolean then
    perform app_private.job_search_ping(v_college);
  end if;
  return v_state;
end;
$function$;
revoke all on function public.job_search_request(text, text), public.job_search_status(text, text) from public, anon;
grant execute on function public.job_search_request(text, text), public.job_search_status(text, text) to authenticated;

-- ---------- server side (needs the college secret) ----------
-- only one caller can take a queued run, so two overlapping calls never pay for the same run twice
create or replace function public.jobs_run_claim(p_secret text, p_run uuid)
returns boolean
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
  update public.job_runs r set status = 'running', started_at = now()
  where r.id = p_run and r.college_id = v_college and r.status = 'queued';
  return found;
end;
$function$;
revoke all on function public.jobs_run_claim(text, uuid) from public;
grant execute on function public.jobs_run_claim(text, uuid) to anon, authenticated;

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
      'actor_id', s.actor_id, 'field_map', s.field_map,
      'template', case when r.trigger = 'search' then s.input_template end)
      order by r.created_at)
    from public.job_runs r left join public.job_sources s on s.id = r.source_id
    where r.college_id = v_college and r.status in ('queued', 'running') and r.trigger <> 'hot'), '[]'::jsonb);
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
  v_run public.job_runs%rowtype;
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
  where r.id = p_run and r.college_id = v_college and not (r.status = 'succeeded' and p_status <> 'succeeded')
  returning * into v_run;
  -- the portal counts as checked from the moment the search was asked, not from when the answer came
  if v_run.trigger = 'search' and p_status = 'succeeded' then
    insert into public.job_search_portals as c (college_id, search_key, kind, checked_at)
    values (v_college, v_run.search_key, v_run.kind, v_run.created_at)
    on conflict (college_id, search_key, kind) do update set checked_at = greatest(c.checked_at, excluded.checked_at);
  end if;
end;
$function$;

-- A job found again by another search remembers that search too, and gains details that were missing before.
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
  perform pg_advisory_xact_lock(hashtext('job-ingest|' || v_college::text));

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
    update public.jobs j set
      last_seen = now(),
      matched_keyword = case when i.matched_keyword is null or position(lower(i.matched_keyword) in lower(coalesce(j.matched_keyword, ''))) > 0
        then j.matched_keyword else left(concat_ws(', ', j.matched_keyword, i.matched_keyword), 400) end,
      exp_min = case when j.exp_min is null and j.exp_max is null then i.exp_min else j.exp_min end,
      exp_max = case when j.exp_min is null and j.exp_max is null then i.exp_max else j.exp_max end,
      salary_min = case when j.salary_min is null and j.salary_max is null then i.salary_min else j.salary_min end,
      salary_max = case when j.salary_min is null and j.salary_max is null then i.salary_max else j.salary_max end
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
