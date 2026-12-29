// ULTRA+ Community 2.0 — Account-Level Identity, Branding & Creator Studio Editor
// Clearly separated from ULTRA+ household viewing profiles & Kids mode.

import React, { useState } from 'react';
import { ImagePlus, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { SocialCreatorLink, SocialProfile, SocialProfileThemeConfig } from '../../types/social';
import { normalizeHandle, validateHandle } from '../../utils/socialValidation';
import { socialApi } from '../../services/socialApi';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';

const GENRE_OPTIONS = [
  'Sci-Fi',
  'Anime',
  'Thriller',
  'Drama',
  'Horror',
  'Fantasy',
  'Documentary',
  'Comedy',
  'Mystery',
  'Animation'
];

const ACCENT_OPTIONS: { id: NonNullable<SocialProfileThemeConfig['accent']>; label: string }[] = [
  { id: 'slate', label: 'Obsidian Slate' },
  { id: 'cobalt', label: 'Cinema Cobalt' },
  { id: 'emerald', label: 'Emerald' },
  { id: 'amber', label: 'Premiere Gold' },
  { id: 'rose', label: 'Crimson' },
  { id: 'violet', label: 'Violet' }
];

interface SocialSetupCardProps {
  existingProfile?: SocialProfile | null;
  onSaved: (profile: SocialProfile) => void;
}

export const SocialSetupCard: React.FC<SocialSetupCardProps> = ({ existingProfile, onSaved }) => {
  const { user } = useAuth();
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [handle, setHandle] = useState(existingProfile?.handle || '');
  const [displayName, setDisplayName] = useState(
    existingProfile?.displayName || user?.name || user?.email?.split('@')[0] || ''
  );
  const [bio, setBio] = useState(existingProfile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(existingProfile?.avatarUrl ?? null);
  const [coverUrl, setCoverUrl] = useState<string | null>(existingProfile?.coverUrl ?? null);
  const [interestsText, setInterestsText] = useState((existingProfile?.interests || []).join(', '));
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>(existingProfile?.favoriteGenres || []);
  const [accent, setAccent] = useState<NonNullable<SocialProfileThemeConfig['accent']>>(
    existingProfile?.themeConfig?.accent || 'slate'
  );
  const [isCreator, setIsCreator] = useState(existingProfile?.isCreator ?? false);
  const [creatorTagline, setCreatorTagline] = useState(existingProfile?.creatorTagline || '');
  const [creatorLinkLabel, setCreatorLinkLabel] = useState(existingProfile?.creatorLinks?.[0]?.label || '');
  const [creatorLinkUrl, setCreatorLinkUrl] = useState(existingProfile?.creatorLinks?.[0]?.url || '');
  const [isPrivate, setIsPrivate] = useState(existingProfile?.isPrivate ?? false);

  const [uploading, setUploading] = useState<'avatar' | 'cover' | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleImageUpload = async (kind: 'avatar' | 'cover', file: File | null) => {
    if (!file) return;
    setUploading(kind);
    setError(null);
    try {
      const bucket = kind === 'avatar' ? 'social-avatars' : 'social-post-media';
      const res = await socialApi.uploadFile(bucket, file);
      if (kind === 'avatar') setAvatarUrl(res.signedUrl);
      else setCoverUrl(res.signedUrl);
    } catch (err: any) {
      setError(err?.message || `Failed to upload ${kind} image.`);
    } finally {
      setUploading(null);
    }
  };

  const toggleGenre = (genre: string) => {
    setFavoriteGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre].slice(0, 8)
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    const check = validateHandle(handle);
    if (check.ok === false) {
      setError(check.error);
      return;
    }
    if (!displayName.trim()) {
      setError('Display name is required.');
      return;
    }

    const interests = interestsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const creatorLinks: SocialCreatorLink[] = [];
    if (creatorLinkLabel.trim() && creatorLinkUrl.trim()) {
      creatorLinks.push({ label: creatorLinkLabel.trim(), url: creatorLinkUrl.trim() });
    }

    setSaving(true);
    try {
      const saved = await socialApi.saveMe({
        handle: check.handle,
        displayName: displayName.trim(),
        bio: bio.trim(),
        avatarUrl,
        coverUrl,
        interests,
        favoriteGenres,
        themeConfig: { accent },
        isCreator,
        creatorTagline: creatorTagline.trim(),
        creatorLinks,
        isPrivate,
        whoCanFollow: isPrivate ? 'approval_required' : 'everyone',
        whoCanSeePosts: isPrivate ? 'followers' : 'public'
      });
      onSaved(saved);
      setSavedNotice('Profile settings saved.');
    } catch (err: any) {
      setError(err?.message || 'Unable to save your Social identity.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls = isLight
    ? 'w-full rounded-xl px-3.5 py-2.5 text-sm border bg-neutral-50 border-black/15 text-black focus:outline-none focus-visible:ring-2 focus-visible:ring-black'
    : 'w-full rounded-xl px-3.5 py-2.5 text-sm border bg-[#131824] border-white/15 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-2xl p-6 max-w-2xl mx-auto border space-y-5 ${
        isLight ? 'bg-white border-black/10 text-black' : 'bg-[#0C1018] border-white/10 text-white'
      }`}
    >
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>Account-Level Social Identity</span>
        </div>
        <h2 className="text-xl font-bold">
          {existingProfile ? 'Edit Community Profile & Branding' : 'Set up your Community Identity'}
        </h2>
        <p className={`text-xs leading-relaxed mt-1 ${mutedCls}`}>
          Tied to your account — isolated from streaming profiles and Kids mode. Your email address is never shown publicly.
        </p>
      </div>

      {/* Avatar & Cover Uploaders */}
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="rounded-xl p-3 border border-dashed border-white/20 flex items-center gap-3 cursor-pointer hover:bg-white/[0.03]">
          <div className="w-12 h-12 rounded-full overflow-hidden bg-white/10 flex items-center justify-center shrink-0">
            {avatarUrl ? <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" /> : <Upload className="w-4 h-4" />}
          </div>
          <div className="text-xs min-w-0">
            <p className="font-semibold">{uploading === 'avatar' ? 'Uploading avatar...' : 'Profile Avatar'}</p>
            <p className={mutedCls}>PNG/JPG/WebP up to 5 MB</p>
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => void handleImageUpload('avatar', e.target.files?.[0] || null)}
          />
        </label>

        <label className="rounded-xl p-3 border border-dashed border-white/20 flex items-center gap-3 cursor-pointer hover:bg-white/[0.03]">
          <div className="w-16 h-12 rounded-lg overflow-hidden bg-white/10 flex items-center justify-center shrink-0">
            {coverUrl ? <img src={coverUrl} alt="Cover" className="w-full h-full object-cover" /> : <ImagePlus className="w-4 h-4" />}
          </div>
          <div className="text-xs min-w-0">
            <p className="font-semibold">{uploading === 'cover' ? 'Uploading banner...' : 'Cover Banner'}</p>
            <p className={mutedCls}>Wide hero banner image</p>
          </div>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => void handleImageUpload('cover', e.target.files?.[0] || null)}
          />
        </label>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold mb-1.5" htmlFor="social-handle">Username</label>
          <div className="relative">
            <span className={`absolute left-3.5 top-1/2 -translate-y-1/2 text-sm ${mutedCls}`}>@</span>
            <input
              id="social-handle"
              value={handle}
              onChange={(e) => setHandle(normalizeHandle(e.target.value))}
              maxLength={30}
              required
              placeholder="cinema_fan"
              className={`${inputCls} pl-8`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5" htmlFor="social-display-name">Display name</label>
          <input
            id="social-display-name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={60}
            required
            placeholder="Your display name"
            className={inputCls}
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5" htmlFor="social-bio">Bio</label>
        <textarea
          id="social-bio"
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="Favorite directors, series, anime, or what you review..."
          className={inputCls}
        />
      </div>

      {/* Genres & Interests */}
      <div className="space-y-2">
        <p className="text-xs font-semibold">Favorite Genres</p>
        <div className="flex flex-wrap gap-1.5">
          {GENRE_OPTIONS.map((g) => {
            const active = favoriteGenres.includes(g);
            return (
              <button
                key={g}
                type="button"
                onClick={() => toggleGenre(g)}
                className={`px-3 py-1 rounded-lg text-xs border cursor-pointer ${
                  active
                    ? isLight
                      ? 'bg-black text-white border-black font-semibold'
                      : 'bg-white text-black border-white font-semibold'
                    : isLight
                    ? 'border-black/15 hover:bg-black/5'
                    : 'border-white/15 hover:bg-white/10'
                }`}
              >
                {g}
              </button>
            );
          })}
        </div>
        <input
          value={interestsText}
          onChange={(e) => setInterestsText(e.target.value)}
          placeholder="Additional interests separated by comma (e.g., IMAX, A24, Studio Ghibli)"
          className={inputCls}
        />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <label className="space-y-1.5">
          <span className="block text-xs font-semibold">Profile Accent Ring</span>
          <select value={accent} onChange={(e) => setAccent(e.target.value as any)} className={inputCls}>
            {ACCENT_OPTIONS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-start gap-3 cursor-pointer pt-6">
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-white"
          />
          <div className="text-xs">
            <p className="font-semibold">Private account</p>
            <p className={mutedCls}>Require follow approval before sharing follower-only posts.</p>
          </div>
        </label>
      </div>

      {/* Creator Mode */}
      <div className="rounded-xl p-4 border border-white/10 space-y-3">
        <label className="flex items-center gap-2.5 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={isCreator}
            onChange={(e) => setIsCreator(e.target.checked)}
            className="w-4 h-4 accent-white"
          />
          <span className="font-semibold inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            Enable Creator Profile & Analytics Studio
          </span>
        </label>

        {isCreator && (
          <div className="space-y-2.5 pt-1">
            <input
              value={creatorTagline}
              onChange={(e) => setCreatorTagline(e.target.value)}
              maxLength={80}
              placeholder="Creator tagline (e.g., Film Critic & Anime Essayist)"
              className={inputCls}
            />
            <div className="grid sm:grid-cols-2 gap-2">
              <input
                value={creatorLinkLabel}
                onChange={(e) => setCreatorLinkLabel(e.target.value)}
                maxLength={40}
                placeholder="Portfolio / Channel label"
                className={inputCls}
              />
              <input
                value={creatorLinkUrl}
                onChange={(e) => setCreatorLinkUrl(e.target.value)}
                type="url"
                placeholder="https://example.com"
                className={inputCls}
              />
            </div>
          </div>
        )}
      </div>

      {savedNotice && <p className="text-xs text-emerald-400">{savedNotice}</p>}
      {error && <p className="text-xs text-rose-400">{error}</p>}

      <button
        type="submit"
        disabled={saving || uploading !== null}
        className={`w-full min-h-[44px] rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
          isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200'
        }`}
      >
        {saving ? 'Saving...' : existingProfile ? 'Save Profile Changes' : 'Create Community Identity'}
      </button>
    </form>
  );
};
