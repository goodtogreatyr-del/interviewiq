-- 071: Hot posts search fixes and apply-by-email.
-- 1) posts saved before this had no date (the scraper's date came in a shape the app did not read). The scraper
--    returns the newest posts first, so the day a post was saved is its posting day within a day.
update public.jobs set posted_date = (timezone('Asia/Kolkata', first_seen))::date
where portal = 'linkedin_post' and posted_date is null;

-- 2) settings the placement team can change
alter table public.job_settings add column if not exists email_apply_daily integer not null default 20 check (email_apply_daily between 0 and 100);

-- 3) a repeat search fetches only the posts that are new since the last fetch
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

  -- searched before: fetch only what was posted since the last fetch (an hour of overlap; repeats are merged by link).
  -- never searched, or last fetched over a week ago: the last week.
  v_input := coalesce(v_source.input_template, '{}'::jsonb) - 'postedLimit' - 'postedLimitDate'
    || jsonb_build_object('searchQueries', jsonb_build_array(p_query), 'maxPosts', v_settings.hot_max_posts, 'sortBy', 'date')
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

-- 4) apply by email from the student's own Gmail.
-- The Gmail token is encrypted by the server with a key only the server has, before it is stored here.
create table if not exists public.gmail_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  college_id uuid not null references public.colleges(id) on delete cascade,
  email text not null check (length(email) between 3 and 200),
  token_enc text not null check (length(token_enc) between 20 and 4000),
  connected_at timestamptz not null default now()
);
alter table public.gmail_links enable row level security;
drop policy if exists gmail_links_own_read on public.gmail_links;
create policy gmail_links_own_read on public.gmail_links for select to authenticated using (user_id = auth.uid());
drop policy if exists gmail_links_own_delete on public.gmail_links;
create policy gmail_links_own_delete on public.gmail_links for delete to authenticated using (user_id = auth.uid());
revoke all on public.gmail_links from anon;
grant select, delete on public.gmail_links to authenticated;

create table if not exists public.email_applications (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  student_id uuid not null references public.student_profiles(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  to_email text not null check (length(to_email) between 3 and 200),
  resume_id uuid references public.student_resumes(id) on delete set null,
  subject text not null default '' check (length(subject) <= 200),
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error text,
  gmail_id text,
  created_at timestamptz not null default now()
);
create unique index if not exists email_applications_once on public.email_applications (student_id, job_id, lower(to_email)) where status in ('sending', 'sent');
create index if not exists email_applications_student_day on public.email_applications (student_id, created_at desc);
alter table public.email_applications enable row level security;
drop policy if exists email_applications_own_read on public.email_applications;
create policy email_applications_own_read on public.email_applications for select to authenticated
  using (exists (select 1 from public.student_profiles s where s.id = student_id and s.user_id = auth.uid()));
revoke all on public.email_applications from anon;
grant select on public.email_applications to authenticated;

create or replace function app_private.email_student()
returns table(student_id uuid, college_id uuid)
language sql
stable
security definer
set search_path = ''
as $function$
  select s.id, s.college_id from public.student_profiles s
  join public.college_memberships m on m.college_id = s.college_id and m.user_id = s.user_id and m.role = 'student'
  where s.user_id = auth.uid() limit 1;
$function$;
revoke all on function app_private.email_student() from public, anon, authenticated;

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
    raise exception 'Student profile required';
  end if;
  insert into public.gmail_links (user_id, student_id, college_id, email, token_enc)
  values (auth.uid(), v_student, v_college, left(p_email, 200), p_token_enc)
  on conflict (user_id) do update set email = excluded.email, token_enc = excluded.token_enc, connected_at = now();
end;
$function$;
revoke all on function public.gmail_link_save(text, text) from public, anon;
grant execute on function public.gmail_link_save(text, text) to authenticated;

-- takes one place in today's limit and records the email as being sent; null when the limit is used up or
-- this job was already sent to that address
create or replace function public.email_apply_begin(p_job uuid, p_to text, p_resume uuid, p_subject text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
  v_limit integer;
  v_id uuid;
begin
  select e.student_id, e.college_id into v_student, v_college from app_private.email_student() e;
  if v_student is null then
    raise exception 'Student profile required';
  end if;
  if not exists (select 1 from public.jobs j where j.id = p_job and j.college_id = v_college) then
    raise exception 'Job not found';
  end if;
  if p_resume is not null and not exists (select 1 from public.student_resumes r where r.id = p_resume and r.student_id = v_student) then
    raise exception 'Resume not found';
  end if;
  perform pg_advisory_xact_lock(hashtext('email-apply|' || v_student::text));
  select coalesce((select js.email_apply_daily from public.job_settings js where js.college_id = v_college), 20) into v_limit;
  if (select count(*) from public.email_applications a where a.student_id = v_student and a.status in ('sending', 'sent') and a.created_at > now() - interval '24 hours') >= v_limit then
    return null;
  end if;
  insert into public.email_applications (college_id, student_id, job_id, to_email, resume_id, subject)
  values (v_college, v_student, p_job, lower(btrim(p_to)), p_resume, left(coalesce(p_subject, ''), 200))
  on conflict do nothing
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.email_apply_begin(uuid, text, uuid, text) from public, anon;
grant execute on function public.email_apply_begin(uuid, text, uuid, text) to authenticated;

create or replace function public.email_apply_end(p_id uuid, p_ok boolean, p_error text, p_gmail_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
begin
  select e.student_id into v_student from app_private.email_student() e;
  update public.email_applications a set status = case when p_ok then 'sent' else 'failed' end, error = left(p_error, 300), gmail_id = left(p_gmail_id, 100)
  where a.id = p_id and a.student_id = v_student and a.status = 'sending';
end;
$function$;
revoke all on function public.email_apply_end(uuid, boolean, text, text) from public, anon;
grant execute on function public.email_apply_end(uuid, boolean, text, text) to authenticated;

create or replace function public.email_apply_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_student uuid;
  v_college uuid;
  v_limit integer;
  v_used integer;
begin
  select e.student_id, e.college_id into v_student, v_college from app_private.email_student() e;
  if v_student is null then
    return null;
  end if;
  select coalesce((select js.email_apply_daily from public.job_settings js where js.college_id = v_college), 20) into v_limit;
  select count(*) into v_used from public.email_applications a where a.student_id = v_student and a.status in ('sending', 'sent') and a.created_at > now() - interval '24 hours';
  return jsonb_build_object('limit', v_limit, 'used', v_used, 'left', greatest(v_limit - v_used, 0));
end;
$function$;
revoke all on function public.email_apply_status() from public, anon;
grant execute on function public.email_apply_status() to authenticated;
