-- 073: the Regular jobs search sends company, portal, experience, salary and freshness to the portals
--   Each portal is asked only for what it can really filter on:
--     Naukri:   role, city, company, experience, salary band, posted within N days
--     iimjobs:  role, city, company, experience, posted within N days
--     LinkedIn: role, city, company, last 24 hours or last week (it has no experience or salary filter any more)
--   So each portal gets its own saved-search key. A filter a portal cannot use does not make a new paid search there:
--   "Sales, 5 LPA" asks Naukri again but LinkedIn and iimjobs reuse the saved "Sales" search.
--   Choosing one portal only asks that portal.
--   With no filters the keys are the same as before, so searches already saved stay valid.
-- Safe to re-run.

alter table public.job_searches add column if not exists filters text not null default '';

-- The filters a key carries, in words, for the Search log
create or replace function app_private.job_search_label(p_key text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select coalesce(string_agg(case split_part(t.p, '=', 1)
      when 'c' then 'company: ' || split_part(t.p, '=', 2)
      when 'e' then case split_part(t.p, '=', 2) when '0' then 'fresher' else split_part(t.p, '=', 2) || ' yrs' end
      when 's' then split_part(t.p, '=', 2) || '+ LPA'
      when 'd' then 'last ' || split_part(t.p, '=', 2) || case when split_part(t.p, '=', 2) = '1' then ' day' else ' days' end
    end, ' · ' order by t.ord), '')
  from unnest(string_to_array(p_key, '|')) with ordinality as t(p, ord)
  where t.ord > 1;
$function$;
revoke all on function app_private.job_search_label(text) from public, anon, authenticated;

-- Cleans what the student typed and works out one key per portal that will be asked. null when the role is not usable.
create or replace function app_private.job_search_plan(p_college uuid, p_role text, p_city text, p_company text, p_portal text,
  p_exp integer, p_salary integer, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_word text := btrim(regexp_replace(regexp_replace(coalesce(p_role, ''), '[^[:alnum:] +#&./-]', ' ', 'g'), '\s+', ' ', 'g'));
  v_city text := btrim(regexp_replace(regexp_replace(coalesce(p_city, ''), '[^[:alpha:] ]', ' ', 'g'), '\s+', ' ', 'g'));
  v_company text := btrim(left(btrim(regexp_replace(regexp_replace(coalesce(p_company, ''), '[^[:alnum:] &.-]', ' ', 'g'), '\s+', ' ', 'g')), 40));
  v_exp integer := case when p_exp between 0 and 30 then p_exp end;
  v_salary integer := case when p_salary between 1 and 100 then p_salary end;
  v_days integer := case when p_days in (1, 3) then p_days else 7 end;
  v_portal text := case when p_portal in ('naukri', 'linkedin', 'iimjobs') then p_portal else '' end;
  v_base text;
  v_keys jsonb;
begin
  v_base := app_private.job_search_key(v_word, v_city);
  if v_base is null or length(v_word) not between 2 and 60 or length(v_city) > 30 then
    return null;
  end if;
  if length(v_company) < 2 then
    v_company := '';
  end if;
  select coalesce(jsonb_object_agg(x.kind, v_base
      || case when v_company <> '' then '|c=' || lower(v_company) else '' end
      || case when v_exp is not null and x.kind in ('naukri', 'iimjobs') then '|e=' || v_exp else '' end
      || case when v_salary is not null and x.kind = 'naukri' then '|s=' || v_salary else '' end
      -- LinkedIn knows only "last 24 hours" or "last week"
      || case when v_days = 1 or (v_days = 3 and x.kind <> 'linkedin') then '|d=' || v_days else '' end), '{}'::jsonb)
  into v_keys
  from public.job_sources x
  where x.college_id = p_college and x.enabled and btrim(x.actor_id) <> '' and x.kind in ('naukri', 'linkedin', 'iimjobs')
    and (v_portal = '' or x.kind = v_portal);
  return jsonb_build_object('word', v_word, 'city', v_city, 'company', v_company, 'exp', v_exp, 'salary', v_salary,
    'days', v_days, 'keys', v_keys);
end;
$function$;
revoke all on function app_private.job_search_plan(uuid, text, text, text, text, integer, integer, integer) from public, anon, authenticated;

drop function if exists public.job_search_request(text, text);
drop function if exists public.job_search_status(text, text);
drop function if exists app_private.job_search_state(uuid, text);

-- how each asked portal stands: p_keys is { portal: key }
create or replace function app_private.job_search_state(p_college uuid, p_keys jsonb)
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
    left join public.job_search_portals c on c.college_id = s.college_id and c.search_key = p_keys ->> s.kind and c.kind = s.kind
    left join lateral (
      select x.status, x.items_fetched, x.jobs_new from public.job_runs x
      where x.college_id = p_college and x.trigger = 'search' and x.search_key = p_keys ->> s.kind and x.kind = s.kind
      order by x.created_at desc limit 1) r on true
    where s.college_id = p_college and s.kind in ('naukri', 'linkedin', 'iimjobs') and s.enabled and btrim(s.actor_id) <> ''
      and p_keys ? s.kind
  ) p;
$function$;
revoke all on function app_private.job_search_state(uuid, jsonb) from public, anon, authenticated;

-- 1) the student pressed Search
create or replace function public.job_search_request(p_role text, p_city text default '', p_company text default '',
  p_portal text default '', p_exp integer default null, p_salary integer default null, p_days integer default 7)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_role text;
  v_settings public.job_settings%rowtype;
  v_plan jsonb;
  v_keys jsonb;
  v_word text;
  v_city text;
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
  v_plan := app_private.job_search_plan(v_college, p_role, p_city, p_company, p_portal, p_exp, p_salary, p_days);
  if v_plan is null then
    raise exception 'Type a role, for example Marketing executive.';
  end if;
  v_keys := v_plan -> 'keys';
  v_word := v_plan ->> 'word';
  v_city := v_plan ->> 'city';
  select * into v_settings from public.job_settings x where x.college_id = v_college;
  if not found then
    raise exception 'Job Search is not set up yet';
  end if;
  if v_keys = '{}'::jsonb then
    return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'failed');
  end if;
  -- one request at a time for a college, so limits are exact and a search is never started twice
  perform pg_advisory_xact_lock(hashtext('job-search|' || v_college::text));

  insert into public.job_searches as h (college_id, search_key, role, city, filters)
  select distinct v_college, k.value, v_word, v_city, app_private.job_search_label(k.value) from jsonb_each_text(v_keys) k
  on conflict (college_id, search_key) do update set times_requested = h.times_requested + 1, last_requested_at = now();

  if exists (select 1 from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_keys ->> r.kind
      and r.status in ('queued', 'running') and r.created_at > now() - interval '6 minutes') then
    perform app_private.job_search_ping(v_college);
    return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'running');
  end if;

  if not exists (
    select 1 from public.job_sources x
    left join public.job_search_portals c on c.college_id = x.college_id and c.search_key = v_keys ->> x.kind and c.kind = x.kind
    where x.college_id = v_college and x.enabled and btrim(x.actor_id) <> '' and v_keys ? x.kind
      and coalesce(c.checked_at, '-infinity'::timestamptz) < now() - interval '24 hours') then
    return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'cached');
  end if;

  -- limits count searches, not portals; a search where every portal failed is not counted
  select count(distinct r.batch_id), count(distinct r.batch_id) filter (where r.requested_by = auth.uid()) into v_all, v_mine
  from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.created_at >= v_day and r.status <> 'failed';
  if v_all >= v_settings.search_college_daily or (v_role = 'student' and v_mine >= v_settings.search_student_daily) then
    return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'cap',
      'scope', case when v_all >= v_settings.search_college_daily then 'college' else 'student' end);
  end if;

  v_places := case lower(v_city) when '' then '{}'::text[] when 'delhi ncr' then array['Delhi', 'Gurgaon', 'Noida'] when 'gurugram' then array['Gurgaon'] else array[v_city] end;

  for s in
    select x.id, x.kind, x.search_max, c.checked_at, v_keys ->> x.kind as k from public.job_sources x
    left join public.job_search_portals c on c.college_id = x.college_id and c.search_key = v_keys ->> x.kind and c.kind = x.kind
    where x.college_id = v_college and x.enabled and btrim(x.actor_id) <> '' and v_keys ? x.kind
      and coalesce(c.checked_at, '-infinity'::timestamptz) < now() - interval '24 hours'
      and not exists (select 1 from public.job_runs r where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_keys ->> x.kind
        and r.kind = x.kind and r.status = 'failed' and r.created_at > now() - interval '10 minutes') -- do not hammer a portal that just failed
  loop
    -- the days the student chose, but never more than the days since this portal was last checked for the same search
    v_days := least((v_plan ->> 'days')::integer, case when s.checked_at is null then 7
      else least(7, (timezone('Asia/Kolkata', now())::date - timezone('Asia/Kolkata', s.checked_at)::date) + 1) end);
    insert into public.job_runs (college_id, source_id, kind, keyword, trigger, status, max_items, requested_by, search_key, batch_id, input_used)
    values (v_college, s.id, s.kind, v_word, 'search', 'queued', s.search_max, auth.uid(), s.k, v_batch,
      jsonb_build_object('_fill', jsonb_build_object('keyword', v_word, 'cities', to_jsonb(v_places), 'days', v_days, 'max_jobs', s.search_max,
        'last_day', s.checked_at is not null and s.checked_at > now() - interval '36 hours',
        'company', v_plan ->> 'company', 'exp', v_plan -> 'exp', 'salary', v_plan -> 'salary')));
    v_started := v_started + 1;
  end loop;

  if v_started = 0 then
    return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'failed');
  end if;
  perform public.jobs_purge(v_settings.ingest_secret);
  perform app_private.job_search_ping(v_college);
  return app_private.job_search_state(v_college, v_keys) || jsonb_build_object('state', 'running');
end;
$function$;

-- 2) the page asks how it is going. Costs nothing and never starts a search.
create or replace function public.job_search_status(p_role text, p_city text default '', p_company text default '',
  p_portal text default '', p_exp integer default null, p_salary integer default null, p_days integer default 7)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_college uuid;
  v_plan jsonb;
  v_keys jsonb;
  v_state jsonb;
begin
  select c.college_id into v_college from app_private.hot_caller() c;
  v_plan := app_private.job_search_plan(v_college, p_role, p_city, p_company, p_portal, p_exp, p_salary, p_days);
  if v_plan is null or v_plan -> 'keys' = '{}'::jsonb then
    return jsonb_build_object('running', false, 'fresh', false, 'portals', '[]'::jsonb);
  end if;
  v_keys := v_plan -> 'keys';
  update public.job_runs r set status = 'failed', error = 'No answer in time', finished_at = now()
  where r.college_id = v_college and r.trigger = 'search' and r.search_key = v_keys ->> r.kind and r.status in ('queued', 'running')
    and (r.created_at < now() - interval '6 minutes' or (r.status = 'running' and r.apify_run_id is null and r.started_at < now() - interval '2 minutes'));
  v_state := app_private.job_search_state(v_college, v_keys);
  if (v_state ->> 'running')::boolean then
    perform app_private.job_search_ping(v_college);
  end if;
  return v_state;
end;
$function$;
revoke all on function public.job_search_request(text, text, text, text, integer, integer, integer),
  public.job_search_status(text, text, text, text, integer, integer, integer) from public, anon;
grant execute on function public.job_search_request(text, text, text, text, integer, integer, integer),
  public.job_search_status(text, text, text, text, integer, integer, integer) to authenticated;

-- the actor inputs gain the new filters; an empty filter is dropped from the request by the app
update public.job_sources set input_template = input_template || jsonb_build_object(
    'searchQuery', '{{keyword}} {{company}}', 'includeCompanies', '{{companies}}',
    'experienceLevel', '{{exp_level}}', 'salaryRange', '{{salary_bands}}'), updated_at = now()
where kind = 'naukri' and actor_id = 'memo23/naukri-scraper' and not input_template ? 'salaryRange';
update public.job_sources set input_template = input_template || '{"keywords": "{{keyword}} {{company}}"}'::jsonb, updated_at = now()
where kind = 'linkedin' and actor_id = 'curious_coder/linkedin-jobs-scraper' and input_template ->> 'keywords' = '{{keyword}}';
update public.job_sources set input_template = jsonb_set(input_template, '{queries}', '["{{keyword}} {{company}}"]'::jsonb), updated_at = now()
where kind = 'iimjobs' and actor_id = 'data_daemon/iimjobs-jobs-scraper' and input_template -> 'queries' = '["{{keyword}}"]'::jsonb;
