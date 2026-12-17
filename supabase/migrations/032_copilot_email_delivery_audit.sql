-- INTERVIEWIQ migration 032: audit on-demand Copilot workbook email submissions.
create table if not exists public.copilot_email_deliveries (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  user_id uuid not null,
  recipient_email text not null check (length(trim(recipient_email)) between 3 and 320),
  attachment_name text not null check (length(trim(attachment_name)) between 1 and 160),
  status text not null default 'requested' check (status in ('requested', 'sent', 'failed')),
  provider_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint copilot_email_deliveries_membership_fkey
    foreign key (college_id, user_id)
    references public.college_memberships(college_id, user_id) on delete cascade
);
create index if not exists idx_copilot_email_deliveries_user_created
  on public.copilot_email_deliveries(user_id, college_id, created_at desc);
alter table public.copilot_email_deliveries enable row level security;
drop policy if exists "Users view their Copilot email deliveries" on public.copilot_email_deliveries;
create policy "Users view their Copilot email deliveries"
  on public.copilot_email_deliveries for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users create their Copilot email deliveries" on public.copilot_email_deliveries;
create policy "Users create their Copilot email deliveries"
  on public.copilot_email_deliveries for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.college_memberships m
      where m.college_id = copilot_email_deliveries.college_id
        and m.user_id = (select auth.uid())
    )
  );
drop policy if exists "Users update their Copilot email deliveries" on public.copilot_email_deliveries;
create policy "Users update their Copilot email deliveries"
  on public.copilot_email_deliveries for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.copilot_email_deliveries from public, anon;
grant select, insert, update on public.copilot_email_deliveries to authenticated;