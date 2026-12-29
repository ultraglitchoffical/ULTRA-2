-- ============================================================================
-- ULTRA+ PERSONALISATION V2 — ADDITIVE, NON-DESTRUCTIVE SUPABASE MIGRATION
-- ============================================================================
-- Purpose:
--   1. Preserve genre/country/language metadata on `not_interested` rows so
--      negative feedback survives reloads.
--   2. Add `personalization_feedback` for reversible explicit signals:
--      like, dislike, not_interested, more_like_this, less_like_this.
--   3. Add `taste_profile_cache` for cached structured taste synthesis per
--      profile (strictly isolated per user & profile, zero cross-profile leak).
--   4. Does NOT alter or drop any existing viewing history, ratings, or lists.
--   5. Recombee tables are left untouched and remain paused at runtime.
-- ============================================================================

-- 1. Enrich existing not_interested table (safe, idempotent)
ALTER TABLE public.not_interested
  ADD COLUMN IF NOT EXISTS genres JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.not_interested
  ADD COLUMN IF NOT EXISTS origin_countries JSONB DEFAULT '[]'::jsonb;

ALTER TABLE public.not_interested
  ADD COLUMN IF NOT EXISTS original_language TEXT;

-- 2. Reversible Explicit Feedback Table
CREATE TABLE IF NOT EXISTS public.personalization_feedback (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  profile_id TEXT NOT NULL REFERENCES public.profiles(profile_id) ON DELETE CASCADE,
  content_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('movie', 'tv')),
  title TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('like', 'dislike', 'not_interested', 'more_like_this', 'less_like_this')),
  genres JSONB DEFAULT '[]'::jsonb,
  origin_countries JSONB DEFAULT '[]'::jsonb,
  original_language TEXT,
  release_year INTEGER,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  CONSTRAINT unq_personalization_feedback_profile_item UNIQUE (profile_id, content_id, type)
);

CREATE INDEX IF NOT EXISTS idx_p_feedback_profile_updated
  ON public.personalization_feedback(profile_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_p_feedback_user_id
  ON public.personalization_feedback(user_id);

-- 3. Cached Synthesized Taste Profile Insights
CREATE TABLE IF NOT EXISTS public.taste_profile_cache (
  profile_id TEXT PRIMARY KEY REFERENCES public.profiles(profile_id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  signal_hash TEXT NOT NULL,
  synthesized_insights JSONB DEFAULT '{}'::jsonb NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_taste_profile_cache_user_id
  ON public.taste_profile_cache(user_id);

-- 4. Strict Owner-Scoped Row Level Security (RLS)
DO $$
DECLARE
  tbl TEXT;
  target_tables TEXT[] := ARRAY[
    'personalization_feedback',
    'taste_profile_cache'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Users read own %s" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Users insert own %s" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Users update own %s" ON public.%I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "Users delete own %s" ON public.%I', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY "Users read own %1$s" ON public.%1$I FOR SELECT USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.profile_id = %1$I.profile_id AND p.user_id = auth.uid()))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "Users insert own %1$s" ON public.%1$I FOR INSERT WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.profile_id = %1$I.profile_id AND p.user_id = auth.uid()))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "Users update own %1$s" ON public.%1$I FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.profile_id = %1$I.profile_id AND p.user_id = auth.uid()))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY "Users delete own %1$s" ON public.%1$I FOR DELETE USING (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.profile_id = %1$I.profile_id AND p.user_id = auth.uid()))',
      tbl
    );
  END LOOP;
END $$;
