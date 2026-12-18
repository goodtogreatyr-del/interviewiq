-- The two schedules from 048 are PAUSED until the owner says go (team walk-through on Sunday).
select cron.alter_job((select jobid from cron.job where jobname = 'interviewiq_jobs_daily'), active := false);
select cron.alter_job((select jobid from cron.job where jobname = 'interviewiq_jobs_collect'), active := false);

-- TO START THE DAILY PULL LATER (do not run before the owner says so):
--   select cron.alter_job((select jobid from cron.job where jobname = 'interviewiq_jobs_daily'), active := true);
--   select cron.alter_job((select jobid from cron.job where jobname = 'interviewiq_jobs_collect'), active := true);
