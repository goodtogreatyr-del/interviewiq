-- 072: a domain is searched as two short LinkedIn searches (three role phrases each) instead of one,
-- because one long search returns nothing. The posts allowed for one fetch are shared between the searches.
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
  v_queries text[];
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

  -- a domain is sent as up to three short searches, one per line; the posts allowed are shared between them
  v_queries := (select array_agg(btrim(x)) from unnest(string_to_array(p_query, E'\n')) x where btrim(x) <> '');
  v_queries := coalesce(v_queries[1:3], array[p_query]);
  -- searched before: fetch only what was posted since the last fetch (an hour of overlap; repeats are merged by link).
  -- never searched, or last fetched over a week ago: the last week.
  v_input := coalesce(v_source.input_template, '{}'::jsonb) - 'postedLimit' - 'postedLimitDate'
    || jsonb_build_object('searchQueries', to_jsonb(v_queries), 'maxPosts', ceil(v_settings.hot_max_posts::numeric / greatest(cardinality(v_queries), 1))::integer, 'sortBy', 'date')
    || case when v_exists and v_row.fetched_at is not null and v_row.fetched_at > now() - interval '7 days'
         then jsonb_build_object('postedLimitDate', to_char((v_row.fetched_at - interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
         else jsonb_build_object('postedLimit', 'week') end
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
