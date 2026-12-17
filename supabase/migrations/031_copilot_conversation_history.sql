-- INTERVIEWIQ migration 031: private, role-scoped Copilot conversation history.
-- A user can read only conversations they created under their own active college membership.
-- Copilot messages are not shared with placement staff or other students.

create table if not exists public.copilot_conversations (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null,
  user_id uuid not null,
  title text not null default 'New conversation'
    check (length(trim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint copilot_conversations_membership_fkey
    foreign key (college_id, user_id)
    references public.college_memberships(college_id, user_id)
    on delete cascade,
  constraint copilot_conversations_id_college_user_key
    unique (id, college_id, user_id)
);

create table if not exists public.copilot_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  college_id uuid not null,
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (length(trim(content)) between 1 and 12000),
  created_at timestamptz not null default now(),
  constraint copilot_messages_conversation_fkey
    foreign key (conversation_id, college_id, user_id)
    references public.copilot_conversations(id, college_id, user_id)
    on delete cascade
);

create index if not exists idx_copilot_conversations_user_updated
  on public.copilot_conversations(user_id, college_id, updated_at desc);

create index if not exists idx_copilot_messages_conversation_created
  on public.copilot_messages(conversation_id, created_at);

alter table public.copilot_conversations enable row level security;
alter table public.copilot_messages enable row level security;

drop policy if exists "Users view their Copilot conversations" on public.copilot_conversations;
create policy "Users view their Copilot conversations"
  on public.copilot_conversations
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.college_memberships m
      where m.college_id = copilot_conversations.college_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users create their Copilot conversations" on public.copilot_conversations;
create policy "Users create their Copilot conversations"
  on public.copilot_conversations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.college_memberships m
      where m.college_id = copilot_conversations.college_id
        and m.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users update their Copilot conversations" on public.copilot_conversations;
create policy "Users update their Copilot conversations"
  on public.copilot_conversations
  for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.college_memberships m
      where m.college_id = copilot_conversations.college_id
        and m.user_id = (select auth.uid())
    )
  )
  with check (user_id = (select auth.uid()));

drop policy if exists "Users view their Copilot messages" on public.copilot_messages;
create policy "Users view their Copilot messages"
  on public.copilot_messages
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.copilot_conversations c
      where c.id = copilot_messages.conversation_id
        and c.college_id = copilot_messages.college_id
        and c.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users create their Copilot messages" on public.copilot_messages;
create policy "Users create their Copilot messages"
  on public.copilot_messages
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.copilot_conversations c
      where c.id = copilot_messages.conversation_id
        and c.college_id = copilot_messages.college_id
        and c.user_id = (select auth.uid())
    )
  );

revoke all on public.copilot_conversations, public.copilot_messages from public, anon;
grant select, insert, update on public.copilot_conversations to authenticated;
grant select, insert on public.copilot_messages to authenticated;
