-- Clears LinkedIn post test rows so the stricter role matching can be checked with a fresh test run.
delete from public.jobs where portal = 'linkedin_post';
