-- AI-written faculty action plans for the Improvement hub, cached per group so the page stays fast and free to open.
create table if not exists public.improvement_plans (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  track text not null check (track in ('HR', 'DOMAIN')),
  group_by text not null check (group_by in ('domain', 'industry', 'batch', 'all')),
  group_name text not null,
  fingerprint text not null,
  plan jsonb not null,
  model text,
  generated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (college_id, track, group_by, group_name)
);

alter table public.improvement_plans enable row level security;
revoke all on public.improvement_plans from anon, public;
grant select, insert, update on public.improvement_plans to authenticated;

drop policy if exists "Placement team reads improvement plans" on public.improvement_plans;
create policy "Placement team reads improvement plans" on public.improvement_plans
for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

-- Only leaders generate plans (staff may be limited to some batches and would produce partial plans).
drop policy if exists "Leaders write improvement plans" on public.improvement_plans;
create policy "Leaders write improvement plans" on public.improvement_plans
for insert to authenticated
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));

drop policy if exists "Leaders update improvement plans" on public.improvement_plans;
create policy "Leaders update improvement plans" on public.improvement_plans
for update to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));
