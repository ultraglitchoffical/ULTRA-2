-- ULTRA+ Support Desk Overhaul — Additive Production Migration
-- Target project: xeixvjbecmtsfbhulmpt
-- Safe & idempotent: does NOT drop existing tables, does NOT touch Supabase Auth SMTP,
-- and does NOT alter Community 2.0 or Watch Party schemas.
--
-- IMPORTANT:
--   1. Review in Supabase SQL Editor before applying.
--   2. Support mailbox Gmail OAuth tokens are stored encrypted in
--      public.support_email_accounts with restrictive service-role-only RLS.
--   3. Keep Supabase Auth SMTP strictly separate from the support mailbox.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Ticket reference sequence (collision-safe: ULTRA-YYYY-000001)
-- ---------------------------------------------------------------------------
create sequence if not exists public.support_ticket_seq start with 1 increment by 1 no cycle;

create or replace function public.next_support_ticket_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  seq_val bigint;
begin
  seq_val := nextval('public.support_ticket_seq');
  return 'ULTRA-' || to_char(now() at time zone 'UTC', 'YYYY') || '-' || lpad(seq_val::text, 6, '0');
end;
$$;

revoke all on function public.next_support_ticket_number() from public, anon, authenticated;
grant execute on function public.next_support_ticket_number() to service_role;

-- ---------------------------------------------------------------------------
-- 2. Admin roster & trusted admin check helper
--    NOTE: Never trusts user-mutable raw_user_meta_data.email_verified.
-- ---------------------------------------------------------------------------
create table if not exists public.support_admins (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  user_id uuid null references auth.users(id) on delete set null,
  display_name text not null default 'Support Administrator',
  role text not null default 'admin' check (role in ('owner', 'admin', 'agent')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Seed exact known owner and support mailbox records idempotently
insert into public.support_admins (email, display_name, role, is_active)
values
  ('victoradesina418@gmail.com', 'ULTRA+ Owner', 'owner', true),
  ('ultragltichsupport@gmail.com', 'ULTRA+ Support Mailbox', 'admin', true)
on conflict (email) do nothing;

create or replace function public.is_support_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select
    case
      when auth.uid() is null then false
      else (
        coalesce((auth.jwt() -> 'app_metadata' ->> 'admin')::boolean, false) = true
        or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'admin'
        or exists (
          select 1
          from auth.users u
          join public.support_admins sa
            on lower(sa.email) = lower(u.email)
           and sa.is_active = true
          where u.id = auth.uid()
            and u.email_confirmed_at is not null
        )
        or exists (
          select 1
          from public.support_admins sa
          where sa.user_id = auth.uid()
            and sa.is_active = true
        )
      )
    end;
$$;

revoke all on function public.is_support_admin() from public, anon;
grant execute on function public.is_support_admin() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Support categories
-- ---------------------------------------------------------------------------
create table if not exists public.support_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text not null default '',
  default_priority text not null default 'normal' check (default_priority in ('low', 'normal', 'high', 'urgent', 'critical')),
  default_assignee_email text null,
  sort_order integer not null default 100,
  is_active boolean not null default true,
  is_customer_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.support_categories (slug, name, description, default_priority, sort_order)
values
  ('account_login', 'Account & Login', 'Sign-in issues, password resets, profiles, and email verification.', 'normal', 10),
  ('playback_streaming', 'Playback & Streaming', 'Video buffering, audio sync, subtitles, or player errors.', 'high', 20),
  ('watch_party', 'Watch Party', 'Room sync, playback providers, invites, chat, and audio issues.', 'normal', 30),
  ('community_social', 'Community & Social', 'Posts, communities, messaging, collections, and events.', 'normal', 40),
  ('bug_report', 'Bug Report', 'Unexpected errors, crashes, or broken interface controls.', 'high', 50),
  ('feature_request', 'Feature Request', 'Suggestions for new features or platform improvements.', 'low', 60),
  ('billing_subscriptions', 'Billing & Support Contributions', 'Voluntary support contributions, receipts, or billing questions.', 'normal', 70),
  ('moderation_appeal', 'Moderation & Appeals', 'Content removals, warnings, or account restriction appeals.', 'normal', 80),
  ('safety_abuse', 'Safety & Abuse', 'Harassment, impersonation, spam, or unsafe content reports.', 'urgent', 90),
  ('privacy_data', 'Privacy & Data', 'Data exports, deletion requests, and privacy inquiries.', 'high', 100),
  ('copyright_dmca', 'Copyright & DMCA', 'Formal copyright takedown notices and rightsholder inquiries.', 'urgent', 110),
  ('security', 'Security', 'Vulnerability reports, account compromise, or suspicious access.', 'critical', 120),
  ('press_partnerships', 'Press & Partnerships', 'Media inquiries, collaborations, and creator partnerships.', 'low', 130),
  ('legal_compliance', 'Legal & Compliance', 'Legal correspondence, regulatory notices, and law enforcement.', 'critical', 140),
  ('general', 'General Question', 'Questions that do not fit another support category.', 'normal', 150)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Support tickets
-- ---------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique default public.next_support_ticket_number(),
  user_id uuid null references auth.users(id) on delete set null,
  requester_email text not null,
  requester_name text not null default 'ULTRA+ User',
  requester_verified boolean not null default false,
  subject text not null,
  category_slug text not null default 'general',
  status text not null default 'new' check (status in (
    'new', 'open', 'in_progress', 'waiting_customer',
    'waiting_internal', 'escalated', 'resolved', 'closed'
  )),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent', 'critical')),
  risk_level text not null default 'low' check (risk_level in ('low', 'medium', 'high', 'critical')),
  source text not null default 'support_centre' check (source in (
    'contact_form', 'support_centre', 'email', 'dmca_form', 'admin_created'
  )),
  assignee_id uuid null references auth.users(id) on delete set null,
  assignee_email text null,
  assignee_name text null,
  tags text[] not null default '{}',
  content_ref text null,
  page_url text null,
  merged_into_ticket_id uuid null references public.support_tickets(id) on delete set null,
  gmail_thread_id text null,
  email_subject_normalized text null,
  sla_first_response_due timestamptz null,
  sla_resolution_due timestamptz null,
  first_responded_at timestamptz null,
  resolved_at timestamptz null,
  closed_at timestamptz null,
  reopened_count integer not null default 0,
  csat_score integer null check (csat_score is null or (csat_score >= 1 and csat_score <= 5)),
  csat_comment text null,
  csat_submitted_at timestamptz null,
  last_message_preview text null,
  last_message_at timestamptz not null default now(),
  last_customer_reply_at timestamptz null,
  last_admin_reply_at timestamptz null,
  unread_by_admin boolean not null default true,
  unread_by_customer boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_status_updated on public.support_tickets (status, updated_at desc);
create index if not exists idx_support_tickets_assignee_status on public.support_tickets (assignee_email, status);
create index if not exists idx_support_tickets_user_id on public.support_tickets (user_id, created_at desc);
create index if not exists idx_support_tickets_requester_email on public.support_tickets (lower(requester_email), created_at desc);
create index if not exists idx_support_tickets_gmail_thread on public.support_tickets (gmail_thread_id) where gmail_thread_id is not null;
create index if not exists idx_support_tickets_priority_status on public.support_tickets (priority, status);
create index if not exists idx_support_tickets_category on public.support_tickets (category_slug);

-- ---------------------------------------------------------------------------
-- 5. Ticket messages (public replies + strictly isolated internal notes)
-- ---------------------------------------------------------------------------
create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'admin', 'system')),
  sender_user_id uuid null references auth.users(id) on delete set null,
  sender_name text not null,
  sender_email text not null,
  body_text text not null,
  body_html_safe text null,
  visibility text not null default 'public' check (visibility in ('public', 'internal')),
  channel text not null default 'web' check (channel in ('web', 'email', 'system')),
  gmail_message_id text null,
  gmail_thread_id text null,
  rfc_message_id text null,
  in_reply_to text null,
  references_header text null,
  email_from text null,
  email_to text null,
  email_cc text null,
  email_subject text null,
  delivery_status text not null default 'stored' check (delivery_status in ('stored', 'pending_email', 'sent', 'failed', 'received')),
  delivery_error text null,
  idempotency_key text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_messages_ticket_created on public.support_messages (ticket_id, created_at asc);
create unique index if not exists idx_support_messages_gmail_message_uidx
  on public.support_messages (gmail_message_id) where gmail_message_id is not null;
create unique index if not exists idx_support_messages_idempotency_uidx
  on public.support_messages (ticket_id, idempotency_key) where idempotency_key is not null;

-- ---------------------------------------------------------------------------
-- 6. Ticket links, audit events, attachments, guest lookup tokens
-- ---------------------------------------------------------------------------
create table if not exists public.support_ticket_links (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  linked_ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  link_type text not null default 'related' check (link_type in ('related', 'duplicate', 'follow_up', 'blocked_by')),
  created_by_email text not null,
  created_at timestamptz not null default now(),
  constraint support_ticket_links_no_self check (ticket_id <> linked_ticket_id),
  unique (ticket_id, linked_ticket_id, link_type)
);

create table if not exists public.support_ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  event_type text not null,
  actor_user_id uuid null references auth.users(id) on delete set null,
  actor_email text not null,
  actor_role text not null default 'system' check (actor_role in ('customer', 'guest', 'admin', 'system', 'automation')),
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_ticket_events_ticket on public.support_ticket_events (ticket_id, created_at desc);

create table if not exists public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  message_id uuid null references public.support_messages(id) on delete set null,
  uploaded_by_user_id uuid null references auth.users(id) on delete set null,
  uploader_email text null,
  original_filename text not null,
  safe_filename text not null,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 26214400),
  is_internal boolean not null default false,
  gmail_attachment_id text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_attachments_ticket on public.support_attachments (ticket_id, created_at desc);

-- Guest access tokens (stored ONLY as SHA-256 hash; never plaintext)
create table if not exists public.support_guest_tokens (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_count integer not null default 0,
  last_used_at timestamptz null,
  revoked_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_guest_tokens_ticket on public.support_guest_tokens (ticket_id);

-- ---------------------------------------------------------------------------
-- 7. Saved replies, automation rules, notifications
-- ---------------------------------------------------------------------------
create table if not exists public.support_saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  shortcut text null unique,
  category_slug text null,
  body_text text not null,
  is_active boolean not null default true,
  usage_count integer not null default 0,
  created_by_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_automation_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  is_enabled boolean not null default true,
  priority_order integer not null default 100,
  trigger text not null check (trigger in ('ticket_created', 'customer_replied', 'admin_replied', 'sla_check')),
  match_mode text not null default 'all' check (match_mode in ('all', 'any')),
  conditions jsonb not null default '[]'::jsonb,
  actions jsonb not null default '[]'::jsonb,
  last_triggered_at timestamptz null,
  trigger_count integer not null default 0,
  created_by_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid null references auth.users(id) on delete set null,
  recipient_email text not null,
  recipient_role text not null check (recipient_role in ('admin', 'customer')),
  ticket_id uuid null references public.support_tickets(id) on delete cascade,
  ticket_number text null,
  type text not null,
  title text not null,
  body text not null,
  is_read boolean not null default false,
  dedupe_key text not null unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_notifications_recipient on public.support_notifications (lower(recipient_email), is_read, created_at desc);

-- ---------------------------------------------------------------------------
-- 8. Knowledge Base & Help Centre feedback
-- ---------------------------------------------------------------------------
create table if not exists public.support_kb_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  category text not null default 'general',
  summary text not null default '',
  content text not null,
  tags text[] not null default '{}',
  is_published boolean not null default true,
  is_featured boolean not null default false,
  view_count integer not null default 0,
  helpful_count integer not null default 0,
  unhelpful_count integer not null default 0,
  related_slugs text[] not null default '{}',
  created_by_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_kb_feedback (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.support_kb_articles(id) on delete cascade,
  voter_key text not null,
  is_helpful boolean not null,
  comment text null,
  created_at timestamptz not null default now(),
  unique (article_id, voter_key)
);

-- ---------------------------------------------------------------------------
-- 9. Customer internal notes & tags (admin only)
-- ---------------------------------------------------------------------------
create table if not exists public.support_customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_email text not null,
  customer_user_id uuid null references auth.users(id) on delete set null,
  note_text text not null,
  created_by_email text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_customer_notes_email on public.support_customer_notes (lower(customer_email), created_at desc);

create table if not exists public.support_customer_tags (
  id uuid primary key default gen_random_uuid(),
  customer_email text not null,
  tag text not null,
  created_by_email text not null,
  created_at timestamptz not null default now(),
  unique (customer_email, tag)
);

-- ---------------------------------------------------------------------------
-- 10. Gmail OAuth mailbox accounts (SERVER-ONLY encrypted tokens)
--     Keep strictly separate from Supabase Auth SMTP.
-- ---------------------------------------------------------------------------
create table if not exists public.support_email_accounts (
  id uuid primary key default gen_random_uuid(),
  email_address text not null unique,
  provider text not null default 'gmail_oauth' check (provider = 'gmail_oauth'),
  status text not null default 'disconnected' check (status in ('disconnected', 'connected', 'token_expired', 'revoked', 'error')),
  access_token_encrypted text null,
  refresh_token_encrypted text null,
  token_expires_at timestamptz null,
  granted_scopes text[] not null default '{}',
  last_history_id text null,
  last_sync_at timestamptz null,
  last_success_at timestamptz null,
  last_error text null,
  connected_by_email text null,
  connected_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_email_sync_logs (
  id uuid primary key default gen_random_uuid(),
  email_address text not null,
  sync_type text not null check (sync_type in ('manual', 'incremental', 'full_recovery', 'outbound_send')),
  status text not null check (status in ('success', 'partial', 'failed')),
  messages_scanned integer not null default 0,
  messages_imported integer not null default 0,
  tickets_created integer not null default 0,
  tickets_updated integer not null default 0,
  duplicates_skipped integer not null default 0,
  error_message text null,
  history_id_after text null,
  duration_ms integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz not null default now()
);

create index if not exists idx_support_email_sync_logs_started on public.support_email_sync_logs (started_at desc);

create table if not exists public.support_email_message_map (
  id uuid primary key default gen_random_uuid(),
  gmail_message_id text not null unique,
  gmail_thread_id text not null,
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  message_id uuid not null references public.support_messages(id) on delete cascade,
  direction text not null check (direction in ('inbound', 'outbound')),
  rfc_message_id text null,
  created_at timestamptz not null default now()
);

create index if not exists idx_support_email_message_map_thread on public.support_email_message_map (gmail_thread_id);

-- ---------------------------------------------------------------------------
-- 11. Support Desk settings (non-secret operational settings only)
-- ---------------------------------------------------------------------------
create table if not exists public.support_settings (
  id text primary key default 'default',
  config jsonb not null default '{}'::jsonb,
  updated_by_email text null,
  updated_at timestamptz not null default now()
);

insert into public.support_settings (id, config)
values (
  'default',
  jsonb_build_object(
    'supportInboxEmail', 'ultragltichsupport@gmail.com',
    'autoReplyEnabled', false,
    'autoReplyMessage', 'Thank you for contacting ULTRA+ Support. We have received your request and logged it under your ticket reference.',
    'maxAttachmentBytes', 10485760,
    'maxAttachmentsPerMessage', 5,
    'notifyAdminsOnNewTicket', true,
    'notifyAdminsOnUrgentTicket', true,
    'notifyAdminsOnCustomerReply', true,
    'notifyCustomersOnReply', true,
    'gmailAutoSyncIntervalMinutes', 5,
    'requireGuestVerificationForLookup', true
  )
)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 12. Enable Row Level Security on every Support Desk table
-- ---------------------------------------------------------------------------
alter table public.support_admins enable row level security;
alter table public.support_categories enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_ticket_links enable row level security;
alter table public.support_ticket_events enable row level security;
alter table public.support_attachments enable row level security;
alter table public.support_guest_tokens enable row level security;
alter table public.support_saved_replies enable row level security;
alter table public.support_automation_rules enable row level security;
alter table public.support_notifications enable row level security;
alter table public.support_kb_articles enable row level security;
alter table public.support_kb_feedback enable row level security;
alter table public.support_customer_notes enable row level security;
alter table public.support_customer_tags enable row level security;
alter table public.support_email_accounts enable row level security;
alter table public.support_email_sync_logs enable row level security;
alter table public.support_email_message_map enable row level security;
alter table public.support_settings enable row level security;

-- Drop & recreate policies safely so migration is re-runnable
do $$
begin
  -- support_admins: admins only
  drop policy if exists support_admins_admin_all on public.support_admins;
  create policy support_admins_admin_all on public.support_admins
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- support_categories: public read active customer-visible; admin full write
  drop policy if exists support_categories_public_read on public.support_categories;
  create policy support_categories_public_read on public.support_categories
    for select to anon, authenticated using (is_active = true and is_customer_visible = true);
  drop policy if exists support_categories_admin_all on public.support_categories;
  create policy support_categories_admin_all on public.support_categories
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- support_tickets: owner reads own tickets; admins manage all
  drop policy if exists support_tickets_owner_select on public.support_tickets;
  create policy support_tickets_owner_select on public.support_tickets
    for select to authenticated using (user_id = auth.uid() or public.is_support_admin());
  drop policy if exists support_tickets_owner_insert on public.support_tickets;
  create policy support_tickets_owner_insert on public.support_tickets
    for insert to authenticated with check (user_id = auth.uid() or public.is_support_admin());
  drop policy if exists support_tickets_admin_update on public.support_tickets;
  create policy support_tickets_admin_update on public.support_tickets
    for update to authenticated using (public.is_support_admin()) with check (public.is_support_admin());
  drop policy if exists support_tickets_admin_delete on public.support_tickets;
  create policy support_tickets_admin_delete on public.support_tickets
    for delete to authenticated using (public.is_support_admin());

  -- support_messages: customers see ONLY visibility='public' on their own tickets; NEVER internal notes
  drop policy if exists support_messages_owner_select on public.support_messages;
  create policy support_messages_owner_select on public.support_messages
    for select to authenticated using (
      public.is_support_admin()
      or (
        visibility = 'public'
        and exists (
          select 1 from public.support_tickets t
          where t.id = support_messages.ticket_id and t.user_id = auth.uid()
        )
      )
    );
  drop policy if exists support_messages_owner_insert on public.support_messages;
  create policy support_messages_owner_insert on public.support_messages
    for insert to authenticated with check (
      public.is_support_admin()
      or (
        visibility = 'public'
        and sender_type = 'customer'
        and sender_user_id = auth.uid()
        and exists (
          select 1 from public.support_tickets t
          where t.id = support_messages.ticket_id and t.user_id = auth.uid()
        )
      )
    );
  drop policy if exists support_messages_admin_update on public.support_messages;
  create policy support_messages_admin_update on public.support_messages
    for update to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- support_ticket_links, events, saved replies, automation rules, customer notes/tags: admins only
  drop policy if exists support_ticket_links_admin_all on public.support_ticket_links;
  create policy support_ticket_links_admin_all on public.support_ticket_links
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_ticket_events_admin_all on public.support_ticket_events;
  create policy support_ticket_events_admin_all on public.support_ticket_events
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_saved_replies_admin_all on public.support_saved_replies;
  create policy support_saved_replies_admin_all on public.support_saved_replies
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_automation_rules_admin_all on public.support_automation_rules;
  create policy support_automation_rules_admin_all on public.support_automation_rules
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_customer_notes_admin_all on public.support_customer_notes;
  create policy support_customer_notes_admin_all on public.support_customer_notes
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_customer_tags_admin_all on public.support_customer_tags;
  create policy support_customer_tags_admin_all on public.support_customer_tags
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- support_attachments: owner reads public attachments on own tickets; admins manage all
  drop policy if exists support_attachments_owner_select on public.support_attachments;
  create policy support_attachments_owner_select on public.support_attachments
    for select to authenticated using (
      public.is_support_admin()
      or (
        is_internal = false
        and exists (
          select 1 from public.support_tickets t
          where t.id = support_attachments.ticket_id and t.user_id = auth.uid()
        )
      )
    );
  drop policy if exists support_attachments_admin_all on public.support_attachments;
  create policy support_attachments_admin_all on public.support_attachments
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- support_notifications: recipient reads/updates own; admins read all admin notifications
  drop policy if exists support_notifications_select on public.support_notifications;
  create policy support_notifications_select on public.support_notifications
    for select to authenticated using (
      recipient_user_id = auth.uid()
      or (recipient_role = 'admin' and public.is_support_admin())
    );
  drop policy if exists support_notifications_update on public.support_notifications;
  create policy support_notifications_update on public.support_notifications
    for update to authenticated using (
      recipient_user_id = auth.uid()
      or (recipient_role = 'admin' and public.is_support_admin())
    ) with check (
      recipient_user_id = auth.uid()
      or (recipient_role = 'admin' and public.is_support_admin())
    );

  -- support_kb_articles: public reads published; admin full access
  drop policy if exists support_kb_articles_public_read on public.support_kb_articles;
  create policy support_kb_articles_public_read on public.support_kb_articles
    for select to anon, authenticated using (is_published = true or public.is_support_admin());
  drop policy if exists support_kb_articles_admin_all on public.support_kb_articles;
  create policy support_kb_articles_admin_all on public.support_kb_articles
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  drop policy if exists support_kb_feedback_admin_select on public.support_kb_feedback;
  create policy support_kb_feedback_admin_select on public.support_kb_feedback
    for select to authenticated using (public.is_support_admin());

  -- support_settings: admins only
  drop policy if exists support_settings_admin_all on public.support_settings;
  create policy support_settings_admin_all on public.support_settings
    for all to authenticated using (public.is_support_admin()) with check (public.is_support_admin());

  -- STRICT SERVICE-ROLE-ONLY TABLES (explicit deny for anon & authenticated)
  drop policy if exists support_email_accounts_deny_clients on public.support_email_accounts;
  create policy support_email_accounts_deny_clients on public.support_email_accounts
    for all to anon, authenticated using (false) with check (false);

  drop policy if exists support_guest_tokens_deny_clients on public.support_guest_tokens;
  create policy support_guest_tokens_deny_clients on public.support_guest_tokens
    for all to anon, authenticated using (false) with check (false);

  drop policy if exists support_email_sync_logs_admin_read on public.support_email_sync_logs;
  create policy support_email_sync_logs_admin_read on public.support_email_sync_logs
    for select to authenticated using (public.is_support_admin());

  drop policy if exists support_email_message_map_deny_clients on public.support_email_message_map;
  create policy support_email_message_map_deny_clients on public.support_email_message_map
    for all to anon, authenticated using (false) with check (false);
end $$;

-- ---------------------------------------------------------------------------
-- 13. Private Storage bucket for ticket attachments (signed URLs only)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'support-attachments',
  'support-attachments',
  false,
  10485760,
  array[
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/json'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Restrict storage access strictly to admins (customer uploads/downloads go via server signed URLs)
do $$
begin
  drop policy if exists support_attachments_storage_admin_select on storage.objects;
  create policy support_attachments_storage_admin_select on storage.objects
    for select to authenticated
    using (bucket_id = 'support-attachments' and public.is_support_admin());

  drop policy if exists support_attachments_storage_admin_insert on storage.objects;
  create policy support_attachments_storage_admin_insert on storage.objects
    for insert to authenticated
    with check (bucket_id = 'support-attachments' and public.is_support_admin());

  drop policy if exists support_attachments_storage_admin_delete on storage.objects;
  create policy support_attachments_storage_admin_delete on storage.objects
    for delete to authenticated
    using (bucket_id = 'support-attachments' and public.is_support_admin());
end $$;
