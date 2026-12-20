-- Hot tab (LinkedIn hiring posts) on-demand search with a result cache.
--  * A student picks a preset field (Sales, Marketing, ...) or types their own keyword.
--  * If the same search (after normalising) was already fetched within the cache window, the saved posts are shown
--    and nothing is sent to Apify. Only a new or stale search starts a run.
--  * Every new run counts against a daily college cap and a per-student cap, so cost stays bounded.
-- The app has no service-role key, so students never touch the ingest secret: security-definer functions below
-- check who is calling and which college the run belongs to, then do the privileged work.

alter table public.job_settings add column if not exists hot_cache_hours integer not null default 24 check (hot_cache_hours between 1 and 168);
alter table public.job_settings add column if not exists hot_daily_cap integer not null default 15 check (hot_daily_cap between 0 and 200);
alter table public.job_settings add column if not exists hot_student_daily integer not null default 4 check (hot_student_daily between 0 and 50);
alter table public.job_settings add column if not exists hot_max_posts integer not null default 25 check (hot_max_posts between 5 and 100);

alter table public.job_runs drop constraint if exists job_runs_trigger_check;
alter table public.job_runs add constraint job_runs_trigger_check check (trigger in ('cron', 'manual', 'test', 'hot'));
alter table public.job_runs add column if not exists requested_by uuid;
alter table public.job_runs add column if not exists hot_key text;

create table if not exists public.hot_searches (
  college_id uuid not null references public.colleges(id) on delete cascade,
  query_key text not null,
  label text not null,
  query text not null,
  terms text[] not null default '{}',
  status text not null default 'fetching' check (status in ('fetching', 'ready', 'empty', 'failed')),
  fetched_at timestamptz,
  post_count integer not null default 0,
  last_run_id uuid references public.job_runs(id) on delete set null,
  times_requested integer not null default 1,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (college_id, query_key)
);

create table if not exists public.hot_search_results (
  college_id uuid not null,
  query_key text not null,
  job_id uuid not null references public.jobs(id) on delete cascade,
  primary key (college_id, query_key, job_id),
  foreign key (college_id, query_key) references public.hot_searches(college_id, query_key) on delete cascade
);
create index if not exists idx_hot_results_job on public.hot_search_results(job_id);

alter table public.hot_searches enable row level security;
alter table public.hot_search_results enable row level security;
revoke all on public.hot_searches, public.hot_search_results from anon, public;
grant select on public.hot_searches, public.hot_search_results to authenticated;

drop policy if exists "Members read hot searches" on public.hot_searches;
create policy "Members read hot searches" on public.hot_searches for select to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or (app_private.has_college_role(college_id, array['student']) and app_private.jobs_board_open(college_id))
);
drop policy if exists "Members read hot search results" on public.hot_search_results;
create policy "Members read hot search results" on public.hot_search_results for select to authenticated
using (
  app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff'])
  or (app_private.has_college_role(college_id, array['student']) and app_private.jobs_board_open(college_id))
);

-- who is calling: their college and role (students only while the job board is open)
create or replace function app_private.hot_caller()
returns table(college_id uuid, role text)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  m record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  select cm.college_id, cm.role into m
  from public.college_memberships cm
  where cm.user_id = auth.uid()
  order by case cm.role when 'college_admin' then 1 when 'placement_head' then 2 when 'placement_staff' then 3 else 4 end
  limit 1;
  if m.college_id is null then
    raise exception 'Not allowed';
  end if;
  if m.role = 'student' and not app_private.jobs_board_open(m.college_id) then
    raise exception 'Job Search is not open yet';
  end if;
  return query select m.college_id, m.role::text;
end;
$function$;
revoke all on function app_private.hot_caller() from public, anon;

-- 1) ask for a search. Returns cached / running / cap / failed / started.
create or replace function public.hot_request(p_key text, p_label text, p_query text, p_terms text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_role text;
  v_settings public.job_settings%rowtype;
  v_row public.hot_searches%rowtype;
  v_source public.job_sources%rowtype;
  v_run public.job_runs%rowtype;
  v_day_start timestamptz := date_trunc('day', timezone('Asia/Kolkata', now())) at time zone 'Asia/Kolkata';
  v_used integer;
  v_mine integer;
  v_input jsonb;
  v_new_run uuid;
  v_has boolean;
  v_exists boolean;
begin
  select c.college_id, c.role into v_college, v_role from app_private.hot_caller() c;
  if p_key is null or length(btrim(p_key)) < 2 or length(p_key) > 120 or p_query is null or length(p_query) > 400 or p_label is null or length(p_label) > 80 then
    raise exception 'Bad search';
  end if;
  select * into v_settings from public.job_settings s where s.college_id = v_college;
  if not found then
    raise exception 'Job Search is not set up yet';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_college::text || '|' || p_key));

  select * into v_row from public.hot_searches h where h.college_id = v_college and h.query_key = p_key;
  v_exists := found;
  v_has := v_exists and v_row.post_count > 0;

  if v_exists then
    update public.hot_searches set times_requested = times_requested + 1 where college_id = v_college and query_key = p_key;
    -- a fetch already in flight (younger than 20 minutes) is shared, never duplicated
    if v_row.status = 'fetching' and v_row.last_run_id is not null then
      select * into v_run from public.job_runs r where r.id = v_row.last_run_id;
      if found and v_run.status in ('queued', 'running') and v_run.created_at > now() - interval '20 minutes' then
        return jsonb_build_object('state', 'running', 'run_id', v_run.id);
      end if;
      if found and v_run.status in ('queued', 'running') then
        update public.job_runs set status = 'failed', error = 'Timed out', finished_at = now() where id = v_run.id;
      end if;
    end if;
    -- answered recently: reuse the saved posts. A search that found nothing is remembered for up to 6 hours.
    if v_row.status = 'ready' and v_row.fetched_at > now() - make_interval(hours => v_settings.hot_cache_hours) then
      return jsonb_build_object('state', 'cached', 'fetched_at', v_row.fetched_at, 'count', v_row.post_count);
    end if;
    if v_row.status = 'empty' and v_row.fetched_at > now() - make_interval(hours => least(v_settings.hot_cache_hours, 6)) then
      return jsonb_build_object('state', 'cached', 'fetched_at', v_row.fetched_at, 'count', 0);
    end if;
    if v_row.status = 'failed' and v_row.updated_at > now() - interval '10 minutes' then
      return jsonb_build_object('state', 'failed', 'has_results', v_has);
    end if;
  end if;

  -- a new or stale search costs money: check the daily caps
  select count(*) into v_used from public.job_runs r
   where r.college_id = v_college and r.trigger = 'hot' and r.created_at >= v_day_start and r.status <> 'failed';
  if v_used >= v_settings.hot_daily_cap then
    return jsonb_build_object('state', 'cap', 'scope', 'college', 'has_results', v_has, 'fetched_at', case when v_exists then v_row.fetched_at else null end);
  end if;
  if v_role = 'student' then
    select count(*) into v_mine from public.job_runs r
     where r.college_id = v_college and r.trigger = 'hot' and r.requested_by = auth.uid() and r.created_at >= v_day_start and r.status <> 'failed';
    if v_mine >= v_settings.hot_student_daily then
      return jsonb_build_object('state', 'cap', 'scope', 'student', 'has_results', v_has, 'fetched_at', case when v_exists then v_row.fetched_at else null end);
    end if;
  end if;

  select * into v_source from public.job_sources s where s.college_id = v_college and s.kind = 'linkedin_posts';
  if not found or btrim(coalesce(v_source.actor_id, '')) = '' then
    return jsonb_build_object('state', 'unavailable', 'has_results', v_has);
  end if;

  v_input := coalesce(v_source.input_template, '{}'::jsonb)
    || jsonb_build_object('searchQueries', jsonb_build_array(p_query), 'maxPosts', v_settings.hot_max_posts, 'postedLimit', 'week', 'sortBy', 'date')
    || jsonb_build_object('_ctx', jsonb_build_object('city', '', 'keyword', p_label, 'terms', to_jsonb(coalesce(p_terms, '{}'::text[]))));

  insert into public.job_runs (college_id, source_id, kind, keyword, trigger, status, input_used, max_items, requested_by, hot_key)
  values (v_college, v_source.id, 'linkedin_posts', p_label, 'hot', 'queued', v_input, v_settings.hot_max_posts, auth.uid(), p_key)
  returning id into v_new_run;

  insert into public.hot_searches (college_id, query_key, label, query, terms, status, last_run_id)
  values (v_college, p_key, p_label, p_query, coalesce(p_terms, '{}'::text[]), 'fetching', v_new_run)
  on conflict (college_id, query_key) do update
    set status = 'fetching', last_run_id = v_new_run, label = excluded.label, query = excluded.query, terms = excluded.terms, updated_at = now();

  return jsonb_build_object('state', 'started', 'run_id', v_new_run);
end;
$function$;

-- 2) what the server needs to start or collect a hot run (only for a run of the caller's own college)
create or replace function public.hot_run_info(p_run uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  r public.job_runs%rowtype;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  select * into r from public.job_runs x where x.id = p_run and x.college_id = v_college and x.trigger = 'hot';
  if not found then
    raise exception 'Run not found';
  end if;
  return jsonb_build_object(
    'id', r.id, 'status', r.status, 'key', r.hot_key, 'label', r.keyword, 'apify_run_id', r.apify_run_id,
    'dataset_id', r.dataset_id, 'input', r.input_used, 'max_items', r.max_items, 'created_at', r.created_at,
    'actor_id', (select s.actor_id from public.job_sources s where s.id = r.source_id),
    'field_map', (select s.field_map from public.job_sources s where s.id = r.source_id));
end;
$function$;

create or replace function public.hot_attach(p_run uuid, p_apify_run text, p_dataset text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  update public.job_runs r set status = 'running', apify_run_id = p_apify_run, dataset_id = p_dataset, started_at = now()
  where r.id = p_run and r.college_id = v_college and r.trigger = 'hot' and r.status = 'queued';
end;
$function$;

create or replace function public.hot_fail(p_run uuid, p_error text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  r public.job_runs%rowtype;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  select * into r from public.job_runs x where x.id = p_run and x.college_id = v_college and x.trigger = 'hot' for update;
  if not found or r.status in ('succeeded', 'failed') then
    return;
  end if;
  update public.job_runs set status = 'failed', error = left(p_error, 300), finished_at = now() where id = p_run;
  update public.hot_searches set status = 'failed', updated_at = now() where college_id = v_college and query_key = r.hot_key and last_run_id = p_run;
end;
$function$;

-- 3) save the posts a finished run brought back and remember which search they answer
create or replace function public.hot_finish(p_run uuid, p_jobs jsonb, p_fetched integer, p_rejected integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_secret text;
  r public.job_runs%rowtype;
  v_res jsonb;
  v_count integer;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  select * into r from public.job_runs x where x.id = p_run and x.college_id = v_college and x.trigger = 'hot' for update;
  if not found then
    raise exception 'Run not found';
  end if;
  if r.status <> 'running' then
    return jsonb_build_object('already', true, 'status', r.status);
  end if;
  select s.ingest_secret into v_secret from public.job_settings s where s.college_id = v_college;
  v_res := public.jobs_ingest(v_secret, p_run, p_jobs, p_fetched, p_rejected);

  insert into public.hot_search_results (college_id, query_key, job_id)
  select distinct v_college, r.hot_key, j.id
  from jsonb_to_recordset(coalesce(p_jobs, '[]'::jsonb)) as x(portal text, dedupe_key text, job_link text)
  join public.jobs j on j.college_id = v_college and (j.dedupe_key = x.dedupe_key or (j.portal = x.portal and j.job_link = left(x.job_link, 1000)))
  where exists (select 1 from public.hot_searches h where h.college_id = v_college and h.query_key = r.hot_key)
  on conflict do nothing;

  select count(*) into v_count from public.hot_search_results h where h.college_id = v_college and h.query_key = r.hot_key;
  update public.job_runs set status = 'succeeded', finished_at = now(), error = null where id = p_run;
  update public.hot_searches
     set status = case when v_count > 0 then 'ready' else 'empty' end, fetched_at = now(), post_count = v_count, updated_at = now()
   where college_id = v_college and query_key = r.hot_key;
  return jsonb_build_object('count', v_count, 'new', v_res -> 'new');
end;
$function$;

revoke all on function public.hot_request(text, text, text, text[]), public.hot_run_info(uuid), public.hot_attach(uuid, text, text),
  public.hot_fail(uuid, text), public.hot_finish(uuid, jsonb, integer, integer) from public, anon;
grant execute on function public.hot_request(text, text, text, text[]), public.hot_run_info(uuid), public.hot_attach(uuid, text, text),
  public.hot_fail(uuid, text), public.hot_finish(uuid, jsonb, integer, integer) to authenticated;

-- the scheduler's collector must leave on-demand (hot) runs alone: they are collected by the app as the student waits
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
    where r.college_id = v_college and r.status in ('queued', 'running') and r.trigger <> 'hot'), '[]'::jsonb);
end;
$function$;
