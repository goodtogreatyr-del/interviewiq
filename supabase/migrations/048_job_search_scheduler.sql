-- Daily + collector schedule for the Job Search stack (pg_cron calls the app's /api/jobs/tick through pg_net).
-- The private secret is read from job_settings inside the database, it is never written in this file.
-- SAFE BY DEFAULT: the app only queues portals that are switched On in Job sources.
-- While every portal is Off, these schedules do nothing and cost nothing.
create extension if not exists pg_net;
create extension if not exists pg_cron;

-- 06:00 IST every day (00:30 UTC): queue the day's runs for every enabled plan x portal.
select cron.schedule(
  'interviewiq_jobs_daily',
  '30 0 * * *',
  $$select net.http_get(
      url := 'https://interviewiq.worldofopportunities.in/api/jobs/tick?plan=1&secret=' || s.ingest_secret,
      timeout_milliseconds := 60000)
    from public.job_settings s$$
);

-- Every 10 minutes: start queued runs and collect finished ones (does nothing when nothing is queued).
select cron.schedule(
  'interviewiq_jobs_collect',
  '*/10 * * * *',
  $$select net.http_get(
      url := 'https://interviewiq.worldofopportunities.in/api/jobs/tick?secret=' || s.ingest_secret,
      timeout_milliseconds := 60000)
    from public.job_settings s$$
);

-- To stop the schedule later:
--   select cron.unschedule('interviewiq_jobs_daily');
--   select cron.unschedule('interviewiq_jobs_collect');
