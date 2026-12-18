-- LinkedIn post search treats every word as required. "hiring <keyword> <city>" found nothing in a week
-- (the actor ran fine and received the right input), so the default query is widened to "hiring <keyword>".
-- Admins can still edit this per college under Job Search setup > Job sources > advanced.
update public.job_sources
set input_template = jsonb_set(input_template, '{searchQueries}', '["hiring {{keyword}}"]'::jsonb),
    updated_at = now()
where kind = 'linkedin_posts'
  and input_template -> 'searchQueries' = '["hiring {{keyword}} {{city}}"]'::jsonb;
