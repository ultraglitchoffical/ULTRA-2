-- =============================================================================
-- ULTRA+ COMMUNITY 2.0 — ADDITIVE, IDEMPOTENT SUPABASE SCHEMA MIGRATION
-- Safe to run on top of 2026_ultra_social_platform_hardened_v4_corrected.sql
-- and 2026_watch_party_2_emojis_soundboards_onboarding.sql.
-- NOTE: Creating this file does NOT auto-apply it to your live Supabase database.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. COMMUNITIES & GROUPS (Must precede social_posts.community_id FK)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_communities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 600),
  category TEXT NOT NULL DEFAULT 'general' CHECK (category IN (
    'movies', 'television', 'anime', 'animation', 'sci_fi', 'fantasy',
    'horror', 'documentaries', 'international', 'general'
  )),
  privacy TEXT NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'private')),
  rules JSONB NOT NULL DEFAULT '[]'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  avatar_url TEXT,
  cover_url TEXT,
  created_by UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  moderation_status TEXT NOT NULL DEFAULT 'active' CHECK (moderation_status IN ('active', 'hidden', 'removed')),
  member_count INTEGER NOT NULL DEFAULT 1 CHECK (member_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_communities_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,59}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS social_communities_slug_uidx
  ON public.social_communities (lower(slug));

CREATE INDEX IF NOT EXISTS social_communities_discovery_idx
  ON public.social_communities (category, privacy, member_count DESC, created_at DESC)
  WHERE moderation_status = 'active';

CREATE TABLE IF NOT EXISTS public.social_community_members (
  community_id UUID NOT NULL REFERENCES public.social_communities(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'moderator', 'member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'banned', 'left')),
  banned_reason TEXT,
  banned_until TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (community_id, user_id)
);

CREATE INDEX IF NOT EXISTS social_community_members_user_idx
  ON public.social_community_members (user_id, status);

CREATE INDEX IF NOT EXISTS social_community_members_pending_idx
  ON public.social_community_members (community_id, status)
  WHERE status IN ('pending', 'banned');

CREATE TABLE IF NOT EXISTS public.social_community_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id UUID NOT NULL REFERENCES public.social_communities(id) ON DELETE CASCADE,
  inviter_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  invitee_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (community_id, invitee_id),
  CHECK (inviter_id <> invitee_id)
);

-- Keep member_count accurate server-side
CREATE OR REPLACE FUNCTION public.social_sync_community_member_count()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  target_cid UUID;
BEGIN
  target_cid := COALESCE(NEW.community_id, OLD.community_id);
  UPDATE public.social_communities
  SET member_count = (
    SELECT COUNT(*)::INTEGER
    FROM public.social_community_members m
    WHERE m.community_id = target_cid AND m.status = 'active'
  ),
  updated_at = NOW()
  WHERE id = target_cid;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS trg_social_community_member_count ON public.social_community_members;
CREATE TRIGGER trg_social_community_member_count
  AFTER INSERT OR UPDATE OR DELETE ON public.social_community_members
  FOR EACH ROW EXECUTE FUNCTION public.social_sync_community_member_count();

-- -----------------------------------------------------------------------------
-- 2. EXTEND PROFILES (Interests, Themes, Creator Info, Feed Preferences)
-- -----------------------------------------------------------------------------

ALTER TABLE public.social_profiles
  ADD COLUMN IF NOT EXISTS interests TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS favorite_genres TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS favorite_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS theme_config JSONB NOT NULL DEFAULT '{"accent":"slate","layout":"standard","headerStyle":"minimal"}'::jsonb,
  ADD COLUMN IF NOT EXISTS is_creator BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS creator_tagline TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS creator_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS featured_post_ids UUID[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS feed_preferences JSONB NOT NULL DEFAULT '{"hideSpoilers":true,"defaultTab":"for_you","mutedTopics":[]}'::jsonb;

-- -----------------------------------------------------------------------------
-- 3. EXTEND POSTS & POST MEDIA (Reviews, Spoilers, Reposts, Quotes, Drafts, Schedules, Video)
-- -----------------------------------------------------------------------------

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.social_posts'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%post_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.social_posts DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.social_posts
  ADD COLUMN IF NOT EXISTS community_id UUID REFERENCES public.social_communities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rating NUMERIC(2,1) CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5.0)),
  ADD COLUMN IF NOT EXISTS is_spoiler BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS spoiler_label TEXT CHECK (spoiler_label IS NULL OR char_length(spoiler_label) <= 120),
  ADD COLUMN IF NOT EXISTS hashtags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS external_link JSONB,
  ADD COLUMN IF NOT EXISTS watch_party_invite JSONB,
  ADD COLUMN IF NOT EXISTS quoted_post_id UUID REFERENCES public.social_posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reposted_post_id UUID REFERENCES public.social_posts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS publication_status TEXT NOT NULL DEFAULT 'published' CHECK (publication_status IN ('published', 'draft', 'scheduled')),
  ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_announcement BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0);

ALTER TABLE public.social_posts
  DROP CONSTRAINT IF EXISTS social_posts_post_type_v2_check;

ALTER TABLE public.social_posts
  ADD CONSTRAINT social_posts_post_type_v2_check CHECK (post_type IN (
    'text', 'image', 'video', 'gallery', 'movie', 'tv', 'anime',
    'review', 'recommendation', 'discussion', 'question', 'poll',
    'content_ref', 'watchlist', 'watch_party_invite', 'quote', 'repost', 'link', 'event_share'
  ));

CREATE INDEX IF NOT EXISTS social_posts_community_idx
  ON public.social_posts (community_id, is_pinned DESC, created_at DESC)
  WHERE community_id IS NOT NULL AND moderation_status = 'active' AND publication_status = 'published';

CREATE INDEX IF NOT EXISTS social_posts_hashtags_gin_idx
  ON public.social_posts USING GIN (hashtags);

CREATE INDEX IF NOT EXISTS social_posts_drafts_scheduled_idx
  ON public.social_posts (author_id, publication_status, scheduled_for)
  WHERE publication_status IN ('draft', 'scheduled');

-- Expand social_post_media to support multi-item ordering & video attachments (up to 25 MB)
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.social_post_media'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%mime_type%' OR pg_get_constraintdef(oid) LIKE '%byte_size%')
  LOOP
    EXECUTE format('ALTER TABLE public.social_post_media DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.social_post_media
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS media_kind TEXT NOT NULL DEFAULT 'image' CHECK (media_kind IN ('image', 'video'));

ALTER TABLE public.social_post_media
  DROP CONSTRAINT IF EXISTS social_post_media_mime_v2_check,
  DROP CONSTRAINT IF EXISTS social_post_media_size_v2_check;

ALTER TABLE public.social_post_media
  ADD CONSTRAINT social_post_media_mime_v2_check CHECK (
    mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm')
  ),
  ADD CONSTRAINT social_post_media_size_v2_check CHECK (byte_size > 0 AND byte_size <= 26214400);

-- -----------------------------------------------------------------------------
-- 4. REACTIONS (STANDARD + CUSTOM EMOJI/STICKER), REPOSTS & FEED PREFERENCES
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_post_reactions (
  post_id UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  reaction_key TEXT NOT NULL CHECK (char_length(trim(reaction_key)) BETWEEN 1 AND 64),
  is_custom BOOLEAN NOT NULL DEFAULT false,
  custom_emoji_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id, reaction_key)
);

CREATE INDEX IF NOT EXISTS social_post_reactions_post_idx
  ON public.social_post_reactions (post_id);

CREATE TABLE IF NOT EXISTS public.social_post_reposts (
  post_id UUID NOT NULL REFERENCES public.social_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS social_post_reposts_post_idx
  ON public.social_post_reposts (post_id);

CREATE TABLE IF NOT EXISTS public.social_feed_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.social_posts(id) ON DELETE CASCADE,
  topic TEXT CHECK (topic IS NULL OR char_length(topic) <= 80),
  feedback_type TEXT NOT NULL CHECK (feedback_type IN ('more', 'less', 'less_relevant', 'mute_topic')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_feed_feedback_user_idx
  ON public.social_feed_feedback (user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 5. STORY HIGHLIGHTS (Preserves 24h expiry on social_stories via safe snapshots)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_story_highlights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 48),
  cover_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_story_highlights_owner_idx
  ON public.social_story_highlights (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.social_story_highlight_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  highlight_id UUID NOT NULL REFERENCES public.social_story_highlights(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  source_story_id UUID REFERENCES public.social_stories(id) ON DELETE SET NULL,
  story_type TEXT NOT NULL CHECK (story_type IN ('image', 'video', 'text')),
  caption TEXT NOT NULL DEFAULT '' CHECK (char_length(caption) <= 500),
  background_style TEXT NOT NULL DEFAULT 'obsidian',
  media_storage_path TEXT,
  media_mime_type TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_story_highlight_items_hl_idx
  ON public.social_story_highlight_items (highlight_id, sort_order ASC);

-- -----------------------------------------------------------------------------
-- 6. COLLECTIONS & COLLABORATIVE WATCHLISTS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 80),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 400),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers', 'private')),
  is_collaborative BOOLEAN NOT NULL DEFAULT false,
  cover_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_collections_owner_idx
  ON public.social_collections (owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.social_collection_collaborators (
  collection_id UUID NOT NULL REFERENCES public.social_collections(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.social_collection_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES public.social_collections(id) ON DELETE CASCADE,
  added_by UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.social_posts(id) ON DELETE CASCADE,
  content_ref JSONB,
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 280),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (post_id IS NOT NULL OR content_ref IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS social_collection_items_col_idx
  ON public.social_collection_items (collection_id, sort_order ASC, created_at DESC);

-- -----------------------------------------------------------------------------
-- 7. MESSAGING 2.0 (Group Chats, Reactions, Media, Replies, Search)
-- -----------------------------------------------------------------------------

ALTER TABLE public.social_conversations
  ADD COLUMN IF NOT EXISTS is_group BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS title TEXT CHECK (title IS NULL OR char_length(title) <= 80),
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 300),
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.social_profiles(user_id) ON DELETE SET NULL;

ALTER TABLE public.social_conversation_members
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member'));

ALTER TABLE public.social_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id UUID REFERENCES public.social_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS link_preview JSONB,
  ADD COLUMN IF NOT EXISTS is_edited BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.social_message_reactions (
  message_id UUID NOT NULL REFERENCES public.social_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  reaction_key TEXT NOT NULL CHECK (char_length(trim(reaction_key)) BETWEEN 1 AND 64),
  is_custom BOOLEAN NOT NULL DEFAULT false,
  custom_emoji_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (message_id, user_id, reaction_key)
);

CREATE INDEX IF NOT EXISTS social_message_reactions_msg_idx
  ON public.social_message_reactions (message_id);

-- -----------------------------------------------------------------------------
-- 8. COMMUNITY EVENTS (Discussions, Watch Sessions, Q&As with RSVP & Reminders)
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  community_id UUID REFERENCES public.social_communities(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  event_type TEXT NOT NULL DEFAULT 'discussion' CHECK (event_type IN ('discussion', 'watch_session', 'qa', 'community_meetup')),
  privacy TEXT NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'community', 'followers')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (char_length(timezone) <= 64),
  content_ref JSONB,
  watch_party_room_code TEXT,
  moderation_status TEXT NOT NULL DEFAULT 'active' CHECK (moderation_status IN ('active', 'cancelled', 'removed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS social_events_upcoming_idx
  ON public.social_events (starts_at ASC)
  WHERE moderation_status = 'active';

CREATE TABLE IF NOT EXISTS public.social_event_rsvps (
  event_id UUID NOT NULL REFERENCES public.social_events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('going', 'interested')),
  reminder_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (event_id, user_id)
);

-- -----------------------------------------------------------------------------
-- 9. MODERATION APPEALS & EXTENDED NOTIFICATIONS / REPORTS / STICKERS
-- -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.social_moderation_appeals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appellant_id UUID NOT NULL REFERENCES public.social_profiles(user_id) ON DELETE CASCADE,
  action_id UUID REFERENCES public.social_moderation_actions(id) ON DELETE SET NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('account', 'post', 'comment', 'story', 'community', 'event')),
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (char_length(trim(reason)) BETWEEN 5 AND 1000),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewing', 'approved', 'denied')),
  reviewer_id UUID REFERENCES public.social_profiles(user_id) ON DELETE SET NULL,
  resolution_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Expand notifications CHECK constraints cleanly
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.social_notifications'::regclass AND contype = 'c'
      AND (pg_get_constraintdef(oid) LIKE '%type%' OR pg_get_constraintdef(oid) LIKE '%target_type%')
  LOOP
    EXECUTE format('ALTER TABLE public.social_notifications DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.social_notifications
  DROP CONSTRAINT IF EXISTS social_notifications_type_v2_check,
  DROP CONSTRAINT IF EXISTS social_notifications_target_type_v2_check;

ALTER TABLE public.social_notifications
  ADD CONSTRAINT social_notifications_type_v2_check CHECK (type IN (
    'post_like', 'post_reaction', 'repost', 'quote', 'comment', 'comment_reply', 'mention',
    'follow', 'follow_request', 'follow_request_accepted',
    'story_reaction', 'story_reply',
    'message', 'message_reaction', 'incoming_call', 'missed_call',
    'community_invite', 'community_join_request', 'community_post',
    'event_reminder', 'event_rsvp', 'appeal_update',
    'moderation_update', 'release_update'
  )),
  ADD CONSTRAINT social_notifications_target_type_v2_check CHECK (
    target_type IS NULL OR target_type IN (
      'profile', 'post', 'comment', 'story', 'conversation', 'call',
      'community', 'event', 'collection', 'appeal', 'release', 'report'
    )
  );

-- Expand reports CHECK constraint
DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.social_reports'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%target_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.social_reports DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.social_reports
  DROP CONSTRAINT IF EXISTS social_reports_target_type_v2_check;

ALTER TABLE public.social_reports
  ADD CONSTRAINT social_reports_target_type_v2_check CHECK (
    target_type IN ('account', 'post', 'comment', 'story', 'message', 'community', 'event', 'collection', 'emoji_pack')
  );

-- Add pack_type ('emoji' | 'sticker') onto existing emoji_packs if present
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'emoji_packs'
  ) THEN
    ALTER TABLE public.emoji_packs
      ADD COLUMN IF NOT EXISTS pack_type TEXT NOT NULL DEFAULT 'emoji'
      CHECK (pack_type IN ('emoji', 'sticker'));
  END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 10. STORAGE BUCKET UPDATES (Allow post video attachments & community assets)
-- -----------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('social-post-media', 'social-post-media', false, 26214400, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']),
  ('social-community-media', 'social-community-media', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'])
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS social_community_storage_insert_own ON storage.objects;
CREATE POLICY social_community_storage_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'social-community-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  );

DROP POLICY IF EXISTS social_community_storage_delete_own ON storage.objects;
CREATE POLICY social_community_storage_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'social-community-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- -----------------------------------------------------------------------------
-- 11. ROW LEVEL SECURITY ON ALL NEW COMMUNITY 2.0 TABLES (STRICT, NON-RECURSIVE)
-- -----------------------------------------------------------------------------

ALTER TABLE public.social_communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_community_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_post_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_post_reposts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_feed_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_story_highlights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_story_highlight_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_collection_collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_event_rsvps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_moderation_appeals ENABLE ROW LEVEL SECURITY;

-- Security-definer helper for community membership check without recursive RLS loops
CREATE OR REPLACE FUNCTION public.social_is_community_member(cid UUID, uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.social_community_members m
    WHERE m.community_id = cid AND m.user_id = uid AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.social_is_community_staff(cid UUID, uid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.social_community_members m
    WHERE m.community_id = cid AND m.user_id = uid AND m.status = 'active'
      AND m.role IN ('owner', 'admin', 'moderator')
  );
$$;

-- Communities policies
DROP POLICY IF EXISTS social_communities_read ON public.social_communities;
CREATE POLICY social_communities_read ON public.social_communities FOR SELECT
  USING (
    moderation_status = 'active'
    AND (privacy = 'public' OR created_by = auth.uid() OR public.social_is_community_member(id, auth.uid()))
  );

DROP POLICY IF EXISTS social_communities_insert ON public.social_communities;
CREATE POLICY social_communities_insert ON public.social_communities FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS social_communities_update ON public.social_communities;
CREATE POLICY social_communities_update ON public.social_communities FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.social_is_community_staff(id, auth.uid()))
  WITH CHECK (created_by = auth.uid() OR public.social_is_community_staff(id, auth.uid()));

-- Community members
DROP POLICY IF EXISTS social_community_members_read ON public.social_community_members;
CREATE POLICY social_community_members_read ON public.social_community_members FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.social_is_community_member(community_id, auth.uid())
    OR EXISTS (SELECT 1 FROM public.social_communities c WHERE c.id = community_id AND c.privacy = 'public')
  );

DROP POLICY IF EXISTS social_community_members_insert ON public.social_community_members;
CREATE POLICY social_community_members_insert ON public.social_community_members FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS social_community_members_update ON public.social_community_members;
CREATE POLICY social_community_members_update ON public.social_community_members FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR public.social_is_community_staff(community_id, auth.uid()));

-- Community invites
DROP POLICY IF EXISTS social_community_invites_rw ON public.social_community_invites;
CREATE POLICY social_community_invites_rw ON public.social_community_invites FOR ALL TO authenticated
  USING (inviter_id = auth.uid() OR invitee_id = auth.uid() OR public.social_is_community_staff(community_id, auth.uid()))
  WITH CHECK (inviter_id = auth.uid());

-- Post reactions & reposts
DROP POLICY IF EXISTS social_post_reactions_read ON public.social_post_reactions;
CREATE POLICY social_post_reactions_read ON public.social_post_reactions FOR SELECT
  USING (true);
DROP POLICY IF EXISTS social_post_reactions_write ON public.social_post_reactions;
CREATE POLICY social_post_reactions_write ON public.social_post_reactions FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS social_post_reposts_read ON public.social_post_reposts;
CREATE POLICY social_post_reposts_read ON public.social_post_reposts FOR SELECT
  USING (true);
DROP POLICY IF EXISTS social_post_reposts_write ON public.social_post_reposts;
CREATE POLICY social_post_reposts_write ON public.social_post_reposts FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Feed feedback
DROP POLICY IF EXISTS social_feed_feedback_owner ON public.social_feed_feedback;
CREATE POLICY social_feed_feedback_owner ON public.social_feed_feedback FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Story highlights
DROP POLICY IF EXISTS social_story_highlights_read ON public.social_story_highlights;
CREATE POLICY social_story_highlights_read ON public.social_story_highlights FOR SELECT
  USING (true);
DROP POLICY IF EXISTS social_story_highlights_write ON public.social_story_highlights;
CREATE POLICY social_story_highlights_write ON public.social_story_highlights FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS social_story_highlight_items_read ON public.social_story_highlight_items;
CREATE POLICY social_story_highlight_items_read ON public.social_story_highlight_items FOR SELECT
  USING (true);
DROP POLICY IF EXISTS social_story_highlight_items_write ON public.social_story_highlight_items;
CREATE POLICY social_story_highlight_items_write ON public.social_story_highlight_items FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

-- Collections
DROP POLICY IF EXISTS social_collections_read ON public.social_collections;
CREATE POLICY social_collections_read ON public.social_collections FOR SELECT
  USING (
    visibility = 'public'
    OR owner_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.social_collection_collaborators col WHERE col.collection_id = id AND col.user_id = auth.uid())
  );
DROP POLICY IF EXISTS social_collections_write ON public.social_collections;
CREATE POLICY social_collections_write ON public.social_collections FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS social_collection_collaborators_rw ON public.social_collection_collaborators;
CREATE POLICY social_collection_collaborators_rw ON public.social_collection_collaborators FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.social_collections c WHERE c.id = collection_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.social_collections c WHERE c.id = collection_id AND c.owner_id = auth.uid())
  );

DROP POLICY IF EXISTS social_collection_items_read ON public.social_collection_items;
CREATE POLICY social_collection_items_read ON public.social_collection_items FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.social_collections c
      WHERE c.id = collection_id
        AND (c.visibility = 'public' OR c.owner_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.social_collection_collaborators col WHERE col.collection_id = c.id AND col.user_id = auth.uid()))
    )
  );
DROP POLICY IF EXISTS social_collection_items_write ON public.social_collection_items;
CREATE POLICY social_collection_items_write ON public.social_collection_items FOR ALL TO authenticated
  USING (
    added_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.social_collections c WHERE c.id = collection_id AND c.owner_id = auth.uid())
  )
  WITH CHECK (
    added_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.social_collections c
      WHERE c.id = collection_id
        AND (c.owner_id = auth.uid()
          OR (c.is_collaborative = true AND EXISTS (SELECT 1 FROM public.social_collection_collaborators col WHERE col.collection_id = c.id AND col.user_id = auth.uid() AND col.role = 'editor')))
    )
  );

-- Message reactions
DROP POLICY IF EXISTS social_message_reactions_rw ON public.social_message_reactions;
CREATE POLICY social_message_reactions_rw ON public.social_message_reactions FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.social_messages m
      JOIN public.social_conversation_members cm ON cm.conversation_id = m.conversation_id
      WHERE m.id = message_id AND cm.user_id = auth.uid() AND cm.membership_status = 'active'
    )
  )
  WITH CHECK (user_id = auth.uid());

-- Events
DROP POLICY IF EXISTS social_events_read ON public.social_events;
CREATE POLICY social_events_read ON public.social_events FOR SELECT
  USING (
    moderation_status = 'active'
    AND (privacy = 'public' OR host_id = auth.uid() OR (community_id IS NOT NULL AND public.social_is_community_member(community_id, auth.uid())))
  );
DROP POLICY IF EXISTS social_events_write ON public.social_events;
CREATE POLICY social_events_write ON public.social_events FOR ALL TO authenticated
  USING (host_id = auth.uid()) WITH CHECK (host_id = auth.uid());

DROP POLICY IF EXISTS social_event_rsvps_rw ON public.social_event_rsvps;
CREATE POLICY social_event_rsvps_rw ON public.social_event_rsvps FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Moderation appeals
DROP POLICY IF EXISTS social_moderation_appeals_owner ON public.social_moderation_appeals;
CREATE POLICY social_moderation_appeals_owner ON public.social_moderation_appeals FOR SELECT TO authenticated
  USING (appellant_id = auth.uid());
DROP POLICY IF EXISTS social_moderation_appeals_insert ON public.social_moderation_appeals;
CREATE POLICY social_moderation_appeals_insert ON public.social_moderation_appeals FOR INSERT TO authenticated
  WITH CHECK (appellant_id = auth.uid());

-- Realtime publication enrollment (idempotent, guarded)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_notifications;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_call_signals;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_post_reactions;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.social_message_reactions;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

COMMIT;
