-- "hiring <keyword>" was too thin. LinkedIn post search supports boolean OR, so the default query is now
-- the keyword plus any common opening phrase. Editable per college in Job Search setup > Job sources.
update public.job_sources
set input_template = jsonb_set(
      input_template, '{searchQueries}',
      '["{{keyword}} (hiring OR vacancy OR \"job opening\" OR openings OR \"apply now\")"]'::jsonb),
    updated_at = now()
where kind = 'linkedin_posts';
