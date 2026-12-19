-- Placement Hunt Stack 2 (hiring posts) and Stack 3 (funded startups).
-- These are platform-wide lists: every placement team can read them; only the platform owner (platform_admins) can write.

create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.platform_admins enable row level security;
revoke all on public.platform_admins from anon, public;
grant select on public.platform_admins to authenticated;
drop policy if exists "Owner reads own platform admin row" on public.platform_admins;
create policy "Owner reads own platform admin row" on public.platform_admins for select to authenticated using (user_id = auth.uid());

create or replace function app_private.is_platform_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.platform_admins where user_id = auth.uid()) $$;

create or replace function app_private.is_placement_team()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.college_memberships where user_id = auth.uid() and role in ('college_admin', 'placement_head', 'placement_staff')) $$;

revoke all on function app_private.is_platform_admin() from public, anon;
revoke all on function app_private.is_placement_team() from public, anon;
grant execute on function app_private.is_platform_admin() to authenticated;
grant execute on function app_private.is_placement_team() to authenticated;

-- owner settings for the hiring-posts scraper (one row)
create table if not exists public.hunt_platform (
  id int primary key default 1 check (id = 1),
  posts_actor_id text not null default 'harvestapi/linkedin-post-search',
  posts_input jsonb not null default '{"searchQueries":["{{query}}"],"maxPosts":"{{max_posts}}","postedLimit":"month","sortBy":"date"}'::jsonb,
  posts_queries text[] not null default array[
    'campus recruitment drive freshers',
    'campus placement collaboration hiring freshers',
    'bulk hiring freshers',
    'hiring management trainee freshers'
  ],
  posts_max int not null default 30 check (posts_max between 5 and 200),
  updated_at timestamptz not null default now()
);
insert into public.hunt_platform (id) values (1) on conflict do nothing;
alter table public.hunt_platform enable row level security;
revoke all on public.hunt_platform from anon, public;
grant select, update on public.hunt_platform to authenticated;
drop policy if exists "Owner reads hunt platform" on public.hunt_platform;
create policy "Owner reads hunt platform" on public.hunt_platform for select to authenticated using (app_private.is_platform_admin());
drop policy if exists "Owner updates hunt platform" on public.hunt_platform;
create policy "Owner updates hunt platform" on public.hunt_platform for update to authenticated using (app_private.is_platform_admin()) with check (app_private.is_platform_admin());

create table if not exists public.hunt_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'posts',
  query text,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  apify_run_id text,
  dataset_id text,
  fetched int not null default 0,
  added int not null default 0,
  dropped int not null default 0,
  error text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
alter table public.hunt_runs enable row level security;
revoke all on public.hunt_runs from anon, public;
grant select, insert, update on public.hunt_runs to authenticated;
drop policy if exists "Owner reads hunt runs" on public.hunt_runs;
create policy "Owner reads hunt runs" on public.hunt_runs for select to authenticated using (app_private.is_platform_admin());
drop policy if exists "Owner adds hunt runs" on public.hunt_runs;
create policy "Owner adds hunt runs" on public.hunt_runs for insert to authenticated with check (app_private.is_platform_admin());
drop policy if exists "Owner updates hunt runs" on public.hunt_runs;
create policy "Owner updates hunt runs" on public.hunt_runs for update to authenticated using (app_private.is_platform_admin()) with check (app_private.is_platform_admin());

create table if not exists public.hunt_posts (
  id uuid primary key default gen_random_uuid(),
  post_url text not null unique,
  author_name text,
  author_headline text,
  author_url text,
  body text,
  tags text[] not null default '{}',
  posted_at timestamptz,
  query text,
  created_at timestamptz not null default now()
);
create index if not exists hunt_posts_recent_idx on public.hunt_posts (posted_at desc nulls last, created_at desc);
alter table public.hunt_posts enable row level security;
revoke all on public.hunt_posts from anon, public;
grant select, insert, update on public.hunt_posts to authenticated;
drop policy if exists "Team reads hunt posts" on public.hunt_posts;
create policy "Team reads hunt posts" on public.hunt_posts for select to authenticated using (app_private.is_placement_team());
drop policy if exists "Owner adds hunt posts" on public.hunt_posts;
create policy "Owner adds hunt posts" on public.hunt_posts for insert to authenticated with check (app_private.is_platform_admin());
drop policy if exists "Owner updates hunt posts" on public.hunt_posts;
create policy "Owner updates hunt posts" on public.hunt_posts for update to authenticated using (app_private.is_platform_admin()) with check (app_private.is_platform_admin());

create table if not exists public.hunt_startups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null unique,
  website text,
  sector text,
  hq text,
  india_angle text not null default 'indian' check (india_angle in ('indian', 'foreign_entering_india')),
  funding_round text,
  funding_amount text,
  funding_date date,
  source_url text not null,
  blurb text,
  careers_url text,
  jobs jsonb not null default '[]'::jsonb,
  jobs_status text not null default 'pending' check (jobs_status in ('pending', 'found', 'none_listed', 'not_found')),
  jobs_checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists hunt_startups_recent_idx on public.hunt_startups (funding_date desc nulls last);
alter table public.hunt_startups enable row level security;
revoke all on public.hunt_startups from anon, public;
grant select, insert, update on public.hunt_startups to authenticated;
drop policy if exists "Team reads hunt startups" on public.hunt_startups;
create policy "Team reads hunt startups" on public.hunt_startups for select to authenticated using (app_private.is_placement_team());
drop policy if exists "Owner adds hunt startups" on public.hunt_startups;
create policy "Owner adds hunt startups" on public.hunt_startups for insert to authenticated with check (app_private.is_platform_admin());
drop policy if exists "Owner updates hunt startups" on public.hunt_startups;
create policy "Owner updates hunt startups" on public.hunt_startups for update to authenticated using (app_private.is_platform_admin()) with check (app_private.is_platform_admin());
