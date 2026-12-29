-- ULTRA+ Support Ecosystem Overhaul — Additive FERO AI Support, Escalations & Email Preferences
-- Idempotent migration that EXTENDS supabase/migrations/2026_ultra_support_desk_overhaul.sql.
-- Does NOT drop, replace, or weaken any existing Support Desk table, policy, or Gmail OAuth record.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Extend support_tickets with FERO Escalation & Email Opt-In metadata
-- ---------------------------------------------------------------------------
alter table public.support_tickets
  add column if not exists email_opt_in boolean not null default false,
  add column if not exists fero_conversation_id uuid null,
  add column if not exists escalation_summary text null,
  add column if not exists escalation_reason text null,
  add column if not exists escalated_at timestamptz null;

-- Safely widen support_tickets.source CHECK constraint to include 'fero_ai_escalation'
do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'support_tickets'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%source%'
      and pg_get_constraintdef(con.oid) not ilike '%fero_ai_escalation%'
  loop
    execute format('alter table public.support_tickets drop constraint if exists %I', c_name);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'support_tickets'
      and con.conname = 'support_tickets_source_check'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_source_check
      check (source in ('contact_form', 'support_centre', 'email', 'dmca_form', 'admin_created', 'fero_ai_escalation'));
  end if;
end $$;

create index if not exists idx_support_tickets_source_updated
  on public.support_tickets (source, updated_at desc);

create index if not exists idx_support_tickets_fero_conv
  on public.support_tickets (fero_conversation_id)
  where fero_conversation_id is not null;

-- Safely widen support_messages.sender_type CHECK constraint to include 'fero_ai'
do $$
declare
  c_name text;
begin
  for c_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'support_messages'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%sender_type%'
      and pg_get_constraintdef(con.oid) not ilike '%fero_ai%'
  loop
    execute format('alter table public.support_messages drop constraint if exists %I', c_name);
  end loop;
end $$;

do $$
begin
  if not exists (
    select 1
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'support_messages'
      and con.conname = 'support_messages_sender_type_check'
  ) then
    alter table public.support_messages
      add constraint support_messages_sender_type_check
      check (sender_type in ('customer', 'admin', 'system', 'fero_ai'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. FERO AI Support Conversations (separate from discovery cinema chats)
-- ---------------------------------------------------------------------------
create table if not exists public.support_fero_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid null references auth.users(id) on delete set null,
  guest_token_hash text null,
  requester_email text null,
  requester_name text null,
  title text not null default 'FERO Support Chat',
  status text not null default 'active' check (status in ('active', 'ended', 'escalated')),
  outcome text null,
  escalated_ticket_id uuid null references public.support_tickets(id) on delete set null,
  last_message_preview text null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz null
);

create index if not exists idx_support_fero_conv_user_updated
  on public.support_fero_conversations (user_id, updated_at desc)
  where user_id is not null;

create index if not exists idx_support_fero_conv_guest_hash
  on public.support_fero_conversations (guest_token_hash)
  where guest_token_hash is not null;

create index if not exists idx_support_fero_conv_escalated_ticket
  on public.support_fero_conversations (escalated_ticket_id)
  where escalated_ticket_id is not null;

-- Add foreign key from support_tickets.fero_conversation_id -> support_fero_conversations.id
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'support_tickets_fero_conversation_fk'
  ) then
    alter table public.support_tickets
      add constraint support_tickets_fero_conversation_fk
      foreign key (fero_conversation_id)
      references public.support_fero_conversations(id)
      on delete set null;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. FERO AI Support Messages
-- ---------------------------------------------------------------------------
create table if not exists public.support_fero_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_fero_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'fero_ai', 'system')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_fero_msg_conv_created
  on public.support_fero_messages (conversation_id, created_at asc);

-- ---------------------------------------------------------------------------
-- 4. FERO-to-Human Escalation Records (audit + structured context)
-- ---------------------------------------------------------------------------
create table if not exists public.support_fero_escalations (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.support_fero_conversations(id) on delete cascade,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  user_id uuid null references auth.users(id) on delete set null,
  requester_email text not null,
  customer_problem text not null,
  ai_understanding text not null,
  steps_attempted jsonb not null default '[]'::jsonb,
  step_results text null,
  error_details text null,
  conversation_context text not null,
  escalation_reason text not null,
  consent_given_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_fero_escalations_ticket
  on public.support_fero_escalations (ticket_id, created_at desc);

create index if not exists idx_support_fero_escalations_conv
  on public.support_fero_escalations (conversation_id);

-- ---------------------------------------------------------------------------
-- 5. Customer Support Communication Preferences (explicit email opt-in)
-- ---------------------------------------------------------------------------
create table if not exists public.support_customer_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  email text not null,
  email_opt_in boolean not null default false,
  notify_ticket_created boolean not null default true,
  notify_human_reply boolean not null default true,
  notify_status_change boolean not null default true,
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_customer_prefs_email
  on public.support_customer_preferences (lower(email));

-- ---------------------------------------------------------------------------
-- 6. Ensure required Support categories exist (idempotent upsert)
-- ---------------------------------------------------------------------------
insert into public.support_categories (slug, name, description, default_priority, sort_order, is_active, is_customer_visible)
values
  ('account_login', 'Account & Authentication', 'Sign-in issues, password resets, email verification, and account access.', 'normal', 10, true, true),
  ('playback_streaming', 'Playback & Streaming', 'Video buffering, audio sync, subtitles, or player errors.', 'high', 20, true, true),
  ('bug_report', 'Technical Problems', 'Unexpected errors, crashes, or broken interface controls.', 'high', 30, true, true),
  ('profiles_personalization', 'Profiles & Personalization', 'Profiles, Kids Mode, recommendations, My List, Favorites, and Watch History.', 'normal', 35, true, true),
  ('community_watch_party', 'Community & Watch Party', 'Posts, communities, messaging, Watch Party rooms, invites, and sync.', 'normal', 40, true, true),
  ('feature_request', 'Feature Requests', 'Suggestions for new features or platform improvements.', 'low', 60, true, true),
  ('billing_subscriptions', 'Billing & Support Contributions', 'Voluntary support contributions, receipts, or billing questions.', 'normal', 70, true, true),
  ('general', 'Other / General Question', 'Questions that do not fit another support category.', 'normal', 150, true, true)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- 7. Strict Row Level Security (RLS)
-- ---------------------------------------------------------------------------
alter table public.support_fero_conversations enable row level security;
alter table public.support_fero_messages enable row level security;
alter table public.support_fero_escalations enable row level security;
alter table public.support_customer_preferences enable row level security;

-- Conversations: owners read/create/update their own; admins may read ONLY conversations linked to an escalated ticket
drop policy if exists "support_fero_conv_owner_select" on public.support_fero_conversations;
create policy "support_fero_conv_owner_select" on public.support_fero_conversations
  for select to authenticated
  using (
    user_id = auth.uid()
    or (escalated_ticket_id is not null and public.is_support_admin())
  );

drop policy if exists "support_fero_conv_owner_insert" on public.support_fero_conversations;
create policy "support_fero_conv_owner_insert" on public.support_fero_conversations
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "support_fero_conv_owner_update" on public.support_fero_conversations;
create policy "support_fero_conv_owner_update" on public.support_fero_conversations
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Messages: owners read/insert their own; admins read ONLY messages in escalated conversations
drop policy if exists "support_fero_msg_select" on public.support_fero_messages;
create policy "support_fero_msg_select" on public.support_fero_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.support_fero_conversations c
      where c.id = support_fero_messages.conversation_id
        and (
          c.user_id = auth.uid()
          or (c.escalated_ticket_id is not null and public.is_support_admin())
        )
    )
  );

drop policy if exists "support_fero_msg_owner_insert" on public.support_fero_messages;
create policy "support_fero_msg_owner_insert" on public.support_fero_messages
  for insert to authenticated
  with check (
    sender_type = 'customer'
    and exists (
      select 1 from public.support_fero_conversations c
      where c.id = support_fero_messages.conversation_id
        and c.user_id = auth.uid()
    )
  );

-- Escalations: owner or support admin can read; mutations run through server service_role
drop policy if exists "support_fero_escalations_select" on public.support_fero_escalations;
create policy "support_fero_escalations_select" on public.support_fero_escalations
  for select to authenticated
  using (user_id = auth.uid() or public.is_support_admin());

-- Preferences: strict owner-only read/write (admins can read email_opt_in via server when delivering ticket notifications)
drop policy if exists "support_customer_prefs_owner_all" on public.support_customer_preferences;
create policy "support_customer_prefs_owner_all" on public.support_customer_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Service role full access for backend API router
grant select, insert, update, delete on
  public.support_fero_conversations,
  public.support_fero_messages,
  public.support_fero_escalations,
  public.support_customer_preferences
to service_role;
