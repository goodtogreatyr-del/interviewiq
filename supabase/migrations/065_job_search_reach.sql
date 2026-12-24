-- 065: more useful job results
--   1. jobs that do state a salary / experience can be listed before jobs that do not (nothing is hidden any more)
--   2. Naukri and iimjobs take all cities of a search in one request instead of one request per city
-- Safe to re-run.
alter table public.jobs add column if not exists has_salary boolean
  generated always as (salary_min is not null or salary_max is not null) stored;
alter table public.jobs add column if not exists has_experience boolean
  generated always as (exp_min is not null or exp_max is not null) stored;

update public.job_sources set input_template = input_template || '{"cities":"{{other_cities}}"}'::jsonb, updated_at = now()
where kind = 'naukri' and actor_id = 'memo23/naukri-scraper' and not input_template ? 'cities';
update public.job_sources set input_template = jsonb_set(input_template, '{locations}', '"{{cities}}"'::jsonb), updated_at = now()
where kind = 'iimjobs' and actor_id = 'data_daemon/iimjobs-jobs-scraper' and input_template -> 'locations' = '["{{city}}"]'::jsonb;
