-- Removes the first LinkedIn post test rows (some were not real job posts and had a guessed city).
-- Test run again after the mapper fix to get clean rows.
delete from public.jobs where portal = 'linkedin_post';
