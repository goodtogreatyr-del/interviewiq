-- LinkedIn Posts default query, built from how Indian recruiters actually write opening posts
-- ("We are hiring", "Interested candidates", "Share your CV", "send your resume", "openings", "vacancy")
-- and with job-seeker posts ("open to work") excluded. Boolean AND / OR / NOT is supported by the actor.
-- Editable per college in Job Search setup > Job sources > advanced.
update public.job_sources
set input_template = jsonb_set(
      input_template, '{searchQueries}',
      '["({{keyword}}) AND (\"we are hiring\" OR hiring OR vacancy OR \"job opening\" OR openings OR \"share your CV\" OR \"send your resume\" OR \"interested candidates\" OR \"apply now\") NOT (\"open to work\" OR \"looking for opportunities\" OR \"seeking opportunities\")"]'::jsonb),
    updated_at = now()
where kind = 'linkedin_posts';
