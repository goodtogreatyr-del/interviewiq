-- 067: the Regular jobs board shows only jobs posted in the last 7 days, so its counts follow the same rule.
-- (Hot posts keep their own rule. The day we found a job is used only when the portal gave no posting date.)
create or replace function public.jobs_board_facets()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with board as (
    select j.* from public.jobs j
    where not j.closed and (j.portal = 'linkedin_post'
      or coalesce(j.posted_date, timezone('Asia/Kolkata', j.first_seen)::date) >= timezone('Asia/Kolkata', now())::date - 7)
  )
  select jsonb_build_object(
    'portals', coalesce((
      select jsonb_object_agg(p.portal, jsonb_build_object('jobs', p.n, 'experience', p.e, 'salary', p.s))
      from (select b.portal, count(*) as n, count(*) filter (where b.has_experience) as e, count(*) filter (where b.has_salary) as s
            from board b group by b.portal) p), '{}'::jsonb),
    'cities', coalesce((
      select jsonb_agg(c.city order by c.n desc, c.city)
      from (select btrim(x.city) as city, count(*) as n
            from board b cross join lateral unnest(string_to_array(b.city, ',')) as x(city)
            where b.portal <> 'linkedin_post' and btrim(x.city) not in ('', 'India')
            group by 1 order by 2 desc, 1 limit 40) c), '[]'::jsonb));
$function$;
revoke all on function public.jobs_board_facets() from public, anon;
grant execute on function public.jobs_board_facets() to authenticated;
