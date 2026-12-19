-- Placement Hunt, Stack 1: each college's own Apollo key (stored encrypted by the server) and the contacts the team has revealed.
create table if not exists public.hunt_settings (
  college_id uuid primary key references public.colleges(id) on delete cascade,
  apollo_key_enc text,
  key_hint text,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.hunt_settings enable row level security;
revoke all on public.hunt_settings from anon, public;
grant select, insert, update on public.hunt_settings to authenticated;

drop policy if exists "Placement team reads hunt settings" on public.hunt_settings;
create policy "Placement team reads hunt settings" on public.hunt_settings
for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

drop policy if exists "Leaders write hunt settings" on public.hunt_settings;
create policy "Leaders write hunt settings" on public.hunt_settings
for insert to authenticated
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));

drop policy if exists "Leaders update hunt settings" on public.hunt_settings;
create policy "Leaders update hunt settings" on public.hunt_settings
for update to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head']));

create table if not exists public.hunt_contacts (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  apollo_person_id text not null,
  full_name text,
  title text,
  company text,
  company_domain text,
  company_size text,
  city text,
  country text,
  linkedin_url text,
  email text,
  email_status text,
  phone text,
  phone_status text not null default 'none' check (phone_status in ('none', 'pending', 'found', 'not_found')),
  phone_request_id text,
  ai_score int,
  ai_note text,
  ai_draft text,
  revealed_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (college_id, apollo_person_id)
);
create index if not exists hunt_contacts_college_idx on public.hunt_contacts (college_id, created_at desc);

alter table public.hunt_contacts enable row level security;
revoke all on public.hunt_contacts from anon, public;
grant select, insert, update on public.hunt_contacts to authenticated;

drop policy if exists "Placement team reads hunt contacts" on public.hunt_contacts;
create policy "Placement team reads hunt contacts" on public.hunt_contacts
for select to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

drop policy if exists "Placement team adds hunt contacts" on public.hunt_contacts;
create policy "Placement team adds hunt contacts" on public.hunt_contacts
for insert to authenticated
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));

drop policy if exists "Placement team updates hunt contacts" on public.hunt_contacts;
create policy "Placement team updates hunt contacts" on public.hunt_contacts
for update to authenticated
using (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']))
with check (app_private.has_college_role(college_id, array['college_admin', 'placement_head', 'placement_staff']));
