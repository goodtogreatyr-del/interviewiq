-- 069: remembers which roles each student searched, so the resume page can offer the latest ones by itself.
-- One row per person and role (the city does not matter for a resume). Only the person can read their own rows.
create table if not exists public.job_my_searches (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_key text not null,
  role text not null,
  searched_at timestamptz not null default now(),
  primary key (user_id, role_key)
);
alter table public.job_my_searches enable row level security;
revoke all on public.job_my_searches from anon, public, authenticated;
grant select on public.job_my_searches to authenticated;
drop policy if exists "People read their own searches" on public.job_my_searches;
create policy "People read their own searches" on public.job_my_searches for select to authenticated
using (user_id = (select auth.uid()));

-- job_search_request() adds or updates a job_searches row on every search, also when the result is already saved
create or replace function app_private.job_remember_search()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is not null then
    insert into public.job_my_searches (user_id, role_key, role) values (auth.uid(), split_part(new.search_key, '@', 1), new.role)
    on conflict (user_id, role_key) do update set searched_at = now();
  end if;
  return null;
end;
$function$;
revoke all on function app_private.job_remember_search() from public, anon, authenticated;
drop trigger if exists job_remember_search on public.job_searches;
create trigger job_remember_search after insert or update on public.job_searches
for each row execute function app_private.job_remember_search();

-- searches already made
insert into public.job_my_searches (user_id, role_key, role, searched_at)
select distinct on (r.requested_by, split_part(r.search_key, '@', 1)) r.requested_by, split_part(r.search_key, '@', 1), r.keyword, r.created_at
from public.job_runs r where r.trigger = 'search' and r.requested_by is not null and r.search_key is not null
order by r.requested_by, split_part(r.search_key, '@', 1), r.created_at desc
on conflict do nothing;
