-- The AND / NOT boolean query (044) returned 0 posts on LinkedIn search. Back to the simple OR query that worked (043),
-- plus "share your CV". Job-seeker and non-hiring posts are now removed by the mapper code instead of the query.
update public.job_sources
set input_template = jsonb_set(
      input_template, '{searchQueries}',
      '["{{keyword}} (hiring OR vacancy OR \"job opening\" OR openings OR \"share your CV\" OR \"apply now\")"]'::jsonb),
    updated_at = now()
where kind = 'linkedin_posts';
