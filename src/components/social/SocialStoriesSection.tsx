// ULTRA+ Community 2.0 — 24-Hour Disappearing Stories Bar, Grouped Player, Owner Viewers & Story Highlights
// Expiration is strictly enforced server-side (`expiresAt = createdAt + 24h`).
// Highlights create curated snapshots without bypassing 24h expiry on temporary stories.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Pause,
  Play,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  SOCIAL_LIMITS,
  SocialProfileSummary,
  SocialStory,
  SocialStoryHighlight,
  SocialStoryReaction,
  SocialVisibility
} from '../../types/social';
import { formatRemainingStoryTime } from '../../utils/socialValidation';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';
import { SocialReportModal } from './SocialReportModal';

const REACTIONS: { id: SocialStoryReaction; emoji: string; label: string }[] = [
  { id: 'like', emoji: '👍', label: 'Like' },
  { id: 'love', emoji: '❤️', label: 'Love' },
  { id: 'laugh', emoji: '😂', label: 'Haha' },
  { id: 'wow', emoji: '🤯', label: 'Wow' },
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'clap', emoji: '👏', label: 'Clap' }
];

interface AuthorStoryGroup {
  authorId: string;
  author: SocialProfileSummary;
  stories: SocialStory[];
  hasUnviewed: boolean;
}

interface SocialStoriesSectionProps {
  currentUserId?: string;
  serverNowIso?: string;
  onNavigate?: (path: string) => void;
}

export const SocialStoriesSection: React.FC<SocialStoriesSectionProps> = ({
  currentUserId,
  serverNowIso,
  onNavigate
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [stories, setStories] = useState<SocialStory[]>([]);
  const [highlights, setHighlights] = useState<SocialStoryHighlight[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [storyType, setStoryType] = useState<'text' | 'image' | 'video'>('text');
  const [caption, setCaption] = useState('');
  const [visibility, setVisibility] = useState<SocialVisibility>('followers');
  const [bgStyle, setBgStyle] = useState<'obsidian' | 'slate' | 'midnight'>('obsidian');
  const [mediaInfo, setMediaInfo] = useState<{
    storagePath: string;
    mimeType: string;
    byteSize: number;
    signedUrl: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  // Fullscreen grouped player state
  const [activeGroupIndex, setActiveGroupIndex] = useState<number | null>(null);
  const [activeSlideIndex, setActiveSlideIndex] = useState<number>(0);
  const [paused, setPaused] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [reportTarget, setReportTarget] = useState<SocialStory | null>(null);

  // Owner-only viewers drawer
  const [viewersOpen, setViewersOpen] = useState(false);
  const [viewers, setViewers] = useState<SocialProfileSummary[]>([]);
  const [loadingViewers, setLoadingViewers] = useState(false);

  // Highlights modal & viewer state
  const [highlightModalStory, setHighlightModalStory] = useState<SocialStory | null>(null);
  const [newHighlightTitle, setNewHighlightTitle] = useState('');
  const [activeHighlight, setActiveHighlight] = useState<SocialStoryHighlight | null>(null);
  const [activeHighlightItemIdx, setActiveHighlightItemIdx] = useState(0);

  const viewedIdsRef = useRef<Set<string>>(new Set());

  const loadAll = useCallback(async () => {
    if (!currentUserId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [storiesData, highlightsData] = await Promise.all([
        socialApi.getStories(),
        socialApi.getHighlights().catch(() => [])
      ]);
      setStories(storiesData);
      setHighlights(highlightsData);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Stories.');
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const groups = useMemo<AuthorStoryGroup[]>(() => {
    const map = new Map<string, AuthorStoryGroup>();
    for (const s of stories) {
      const existing = map.get(s.authorId);
      if (existing) {
        existing.stories.push(s);
        if (!s.viewerHasViewed) existing.hasUnviewed = true;
      } else {
        map.set(s.authorId, {
          authorId: s.authorId,
          author: s.author,
          stories: [s],
          hasUnviewed: !s.viewerHasViewed
        });
      }
    }
    const arr = Array.from(map.values());
    arr.sort((a, b) => {
      if (a.authorId === currentUserId) return -1;
      if (b.authorId === currentUserId) return 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return 0;
    });
    return arr;
  }, [stories, currentUserId]);

  const currentGroup = activeGroupIndex !== null ? groups[activeGroupIndex] ?? null : null;
  const activeStory = currentGroup ? currentGroup.stories[activeSlideIndex] ?? null : null;

  // Record server view when activeStory changes
  useEffect(() => {
    if (!activeStory) return;
    setViewersOpen(false);
    setProgress(0);
    if (viewedIdsRef.current.has(activeStory.id)) return;
    viewedIdsRef.current.add(activeStory.id);
    void socialApi
      .viewStory(activeStory.id)
      .then((fresh) => {
        setStories((prev) => prev.map((s) => (s.id === fresh.id ? fresh : s)));
      })
      .catch(() => {
        // Ignore transient view error
      });
  }, [activeStory?.id]);

  const closePlayer = useCallback(() => {
    setActiveGroupIndex(null);
    setActiveSlideIndex(0);
    setPaused(false);
    setViewersOpen(false);
    setProgress(0);
  }, []);

  const stepNext = useCallback(() => {
    if (activeGroupIndex === null || !currentGroup) return;
    if (activeSlideIndex + 1 < currentGroup.stories.length) {
      setActiveSlideIndex((i) => i + 1);
      setProgress(0);
    } else if (activeGroupIndex + 1 < groups.length) {
      setActiveGroupIndex((g) => (g === null ? null : g + 1));
      setActiveSlideIndex(0);
      setProgress(0);
    } else {
      closePlayer();
    }
  }, [activeGroupIndex, activeSlideIndex, currentGroup, groups.length, closePlayer]);

  const stepPrev = useCallback(() => {
    if (activeGroupIndex === null) return;
    if (activeSlideIndex > 0) {
      setActiveSlideIndex((i) => i - 1);
      setProgress(0);
    } else if (activeGroupIndex > 0) {
      const prevGroup = groups[activeGroupIndex - 1];
      setActiveGroupIndex(activeGroupIndex - 1);
      setActiveSlideIndex(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  }, [activeGroupIndex, activeSlideIndex, groups]);

  // Auto-advance timer for text & image stories (videos advance onEnded or after 15s fallback)
  useEffect(() => {
    if (!activeStory || paused || viewersOpen || Boolean(highlightModalStory) || Boolean(reportTarget)) {
      return;
    }
    const durationMs = activeStory.storyType === 'video' ? 15000 : 6000;
    const tickMs = 80;
    const interval = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tickMs / durationMs) * 100;
        if (next >= 100) {
          clearInterval(interval);
          stepNext();
          return 100;
        }
        return next;
      });
    }, tickMs);
    return () => clearInterval(interval);
  }, [activeStory, paused, viewersOpen, highlightModalStory, reportTarget, stepNext]);

  // Keyboard navigation when Story Viewer is open
  useEffect(() => {
    if (!activeStory) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') closePlayer();
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePlayer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeStory, stepNext, stepPrev, closePlayer]);

  const openGroup = (groupIdx: number) => {
    const grp = groups[groupIdx];
    if (!grp) return;
    const firstUnviewed = grp.stories.findIndex((s) => !s.viewerHasViewed);
    setActiveGroupIndex(groupIdx);
    setActiveSlideIndex(firstUnviewed >= 0 ? firstUnviewed : 0);
    setPaused(false);
    setProgress(0);
  };

  const handleOpenViewers = async () => {
    if (!activeStory || activeStory.authorId !== currentUserId) return;
    setPaused(true);
    setViewersOpen(true);
    setLoadingViewers(true);
    try {
      const list = await socialApi.getStoryViewers(activeStory.id);
      setViewers(list);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Story viewers.');
    } finally {
      setLoadingViewers(false);
    }
  };

  const handleFilePick = async (file: File | null) => {
    if (!file) return;
    if (file.size > SOCIAL_LIMITS.storyMediaMaxBytes) {
      setError('Story media exceeds the 25 MB limit.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await socialApi.uploadFile('social-story-media', file);
      setMediaInfo(res);
      setStoryType(res.mimeType.startsWith('video/') ? 'video' : 'image');
    } catch (err: any) {
      setError(err?.message || 'Story upload failed.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await socialApi.createStory({
        storyType,
        caption,
        visibility,
        backgroundStyle: bgStyle,
        ...(mediaInfo
          ? { storagePath: mediaInfo.storagePath, mimeType: mediaInfo.mimeType, byteSize: mediaInfo.byteSize }
          : {})
      });
      setStories((prev) => [created, ...prev]);
      setComposerOpen(false);
      setCaption('');
      setMediaInfo(null);
      setStoryType('text');
    } catch (err: any) {
      setError(err?.message || 'Unable to publish Story.');
    } finally {
      setSaving(false);
    }
  };

  const handleReact = async (reaction: SocialStoryReaction) => {
    if (!activeStory) return;
    const next = activeStory.viewerReaction === reaction ? null : reaction;
    try {
      const res = await socialApi.reactToStory(activeStory.id, next);
      setStories((prev) =>
        prev.map((s) => (s.id === activeStory.id ? { ...s, viewerReaction: res.viewerReaction } : s))
      );
    } catch (err: any) {
      setError(err?.message || 'Reaction failed.');
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim()) return;
    try {
      await socialApi.replyToStory(activeStory.id, replyText.trim());
      setReplyText('');
      setStories((prev) =>
        prev.map((s) => (s.id === activeStory.id ? { ...s, replyCount: s.replyCount + 1 } : s))
      );
    } catch (err: any) {
      setError(err?.message || 'Reply failed.');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await socialApi.deleteStory(id);
      setStories((prev) => prev.filter((s) => s.id !== id));
      closePlayer();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete Story.');
    }
  };

  const handleMute = async (authorId: string) => {
    try {
      await socialApi.muteStory(authorId, true);
      setStories((prev) => prev.filter((s) => s.authorId !== authorId));
      closePlayer();
    } catch {
      // Non-blocking
    }
  };

  const handleCreateHighlightWithStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!highlightModalStory || !newHighlightTitle.trim()) return;
    try {
      const created = await socialApi.createHighlight({
        title: newHighlightTitle.trim(),
        coverUrl: highlightModalStory.mediaUrl || null,
        storyId: highlightModalStory.id
      });
      setHighlights((prev) => [created, ...prev]);
      setNewHighlightTitle('');
      setHighlightModalStory(null);
      setPaused(false);
    } catch (err: any) {
      setError(err?.message || 'Unable to create Story highlight.');
    }
  };

  const handleAddToExistingHighlight = async (highlightId: string) => {
    if (!highlightModalStory) return;
    try {
      await socialApi.addHighlightItem(highlightId, highlightModalStory.id);
      const fresh = await socialApi.getHighlights();
      setHighlights(fresh);
      setHighlightModalStory(null);
      setPaused(false);
    } catch (err: any) {
      setError(err?.message || 'Unable to add Story to highlight.');
    }
  };

  const handleDeleteHighlight = async (highlightId: string) => {
    try {
      await socialApi.deleteHighlight(highlightId);
      setHighlights((prev) => prev.filter((h) => h.id !== highlightId));
      setActiveHighlight(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to remove highlight.');
    }
  };

  const nowMs = serverNowIso ? Date.parse(serverNowIso) : Date.now();
  const bgMap: Record<string, string> = {
    obsidian: 'bg-gradient-to-b from-[#0C111C] to-[#06080D]',
    slate: 'bg-gradient-to-b from-slate-800 to-slate-950',
    midnight: 'bg-gradient-to-b from-zinc-800 to-black'
  };

  const myHighlights = highlights.filter((h) => h.ownerId === currentUserId);
  const surfaceCls = isLight
    ? 'bg-white border-black/10 text-black'
    : 'bg-[#0C1018] border-white/10 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';

  return (
    <section className={`rounded-2xl p-4 sm:p-5 border ${surfaceCls}`}>
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <div>
          <h3 className="text-sm font-semibold tracking-tight">Stories & Highlights</h3>
          <p className={`text-[11px] ${mutedCls}`}>
            Stories auto-expire after 24 hours · Save favorites to permanent Highlights
          </p>
        </div>
        {currentUserId && (
          <button
            type="button"
            onClick={() => setComposerOpen(true)}
            className={`inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
              isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Story</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`shrink-0 w-20 h-28 rounded-2xl animate-pulse ${isLight ? 'bg-black/5' : 'bg-white/5'}`}
            />
          ))}
        </div>
      ) : groups.length === 0 && highlights.length === 0 ? (
        <p className={`text-xs ${mutedCls}`}>No active Stories right now. Share a quick reaction or watch update.</p>
      ) : (
        <div className="space-y-3">
          {groups.length > 0 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {groups.map((grp, idx) => {
                const latest = grp.stories[0];
                return (
                  <button
                    key={grp.authorId}
                    type="button"
                    onClick={() => openGroup(idx)}
                    className="shrink-0 w-20 text-center cursor-pointer group focus:outline-none"
                  >
                    <div
                      className={`mx-auto w-16 h-16 rounded-full p-[2.5px] transition-transform group-hover:scale-[1.03] ${
                        grp.hasUnviewed
                          ? 'bg-gradient-to-tr from-amber-400 via-rose-500 to-sky-400'
                          : isLight
                          ? 'bg-black/15'
                          : 'bg-white/20'
                      }`}
                    >
                      <div
                        className={`w-full h-full rounded-full overflow-hidden border-2 flex items-center justify-center text-xs font-bold ${
                          isLight ? 'border-white bg-neutral-100 text-black' : 'border-[#0C1018] bg-[#141A26] text-white'
                        }`}
                      >
                        {grp.author.avatarUrl ? (
                          <img
                            src={grp.author.avatarUrl}
                            alt={grp.author.displayName}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          grp.author.displayName.slice(0, 1).toUpperCase()
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] font-medium truncate mt-1.5">
                      {grp.authorId === currentUserId ? 'Your Story' : `@${grp.author.handle}`}
                    </p>
                    <p className={`text-[10px] tabular-nums ${mutedCls}`}>
                      {grp.stories.length} · {formatRemainingStoryTime(latest.expiresAt, nowMs)}
                    </p>
                  </button>
                );
              })}
            </div>
          )}

          {highlights.length > 0 && (
            <div className={`pt-3 border-t ${isLight ? 'border-black/10' : 'border-white/10'}`}>
              <div className="flex items-center gap-1.5 mb-2">
                <Sparkles className="w-3.5 h-3.5 opacity-75" />
                <span className={`text-[11px] font-semibold uppercase tracking-wider ${mutedCls}`}>
                  Story Highlights
                </span>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {highlights.map((hl) => (
                  <button
                    key={hl.id}
                    type="button"
                    onClick={() => {
                      setActiveHighlight(hl);
                      setActiveHighlightItemIdx(0);
                    }}
                    className={`shrink-0 flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left cursor-pointer transition-colors ${
                      isLight ? 'border-black/10 hover:bg-black/[0.03]' : 'border-white/10 hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="w-8 h-8 rounded-lg overflow-hidden bg-zinc-800 shrink-0 flex items-center justify-center text-xs font-bold text-white">
                      {hl.coverUrl ? (
                        <img src={hl.coverUrl} alt={hl.title} className="w-full h-full object-cover" />
                      ) : (
                        hl.title.slice(0, 1).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate max-w-[120px]">{hl.title}</p>
                      <p className={`text-[10px] tabular-nums ${mutedCls}`}>{hl.items.length} saved</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}

      {/* Story Composer Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create Story"
        >
          <form
            onSubmit={handlePublish}
            className={`w-full max-w-md rounded-2xl p-5 border space-y-4 ${
              isLight ? 'bg-white border-black/15 text-black' : 'bg-[#0C1018] border-white/15 text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">New 24-hour Story</h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close Story composer"
                className="p-2 rounded-full hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as SocialVisibility)}
                aria-label="Story visibility"
                className={`rounded-xl px-3 py-2 text-xs border ${
                  isLight ? 'bg-neutral-50 border-black/15' : 'bg-[#141A26] border-white/15'
                }`}
              >
                <option value="followers">Followers</option>
                <option value="public">Public</option>
                <option value="private">Only me</option>
              </select>
              <select
                value={bgStyle}
                onChange={(e) => setBgStyle(e.target.value as any)}
                aria-label="Story background"
                className={`rounded-xl px-3 py-2 text-xs border ${
                  isLight ? 'bg-neutral-50 border-black/15' : 'bg-[#141A26] border-white/15'
                }`}
              >
                <option value="obsidian">Obsidian</option>
                <option value="slate">Slate</option>
                <option value="midnight">Midnight</option>
              </select>
            </div>

            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={SOCIAL_LIMITS.storyCaptionMax}
              rows={3}
              placeholder="Write your Story text or caption..."
              className={`w-full rounded-xl px-3.5 py-2.5 text-sm border ${
                isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.03] border-white/15'
              }`}
            />

            <label
              className={`block text-xs border border-dashed rounded-xl p-3.5 text-center cursor-pointer ${
                isLight ? 'border-black/20 hover:bg-black/[0.02]' : 'border-white/20 hover:bg-white/[0.03]'
              }`}
            >
              <span>{mediaInfo ? 'Media ready (click to replace)' : 'Attach image or video (max 25 MB)'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                className="sr-only"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className={`w-full min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-50 ${
                isLight ? 'bg-black text-white' : 'bg-white text-black'
              }`}
            >
              {saving ? 'Publishing...' : 'Publish Story (24h)'}
            </button>
          </form>
        </div>
      )}

      {/* Fullscreen Grouped Story Viewer */}
      {activeStory && currentGroup && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Story viewer"
        >
          <button
            type="button"
            onClick={stepPrev}
            aria-label="Previous Story"
            className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white mr-3 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div
            className={`relative w-full max-w-md rounded-2xl overflow-hidden border border-white/15 flex flex-col max-h-[92vh] ${
              bgMap[activeStory.backgroundStyle] || bgMap.obsidian
            } text-white`}
          >
            {/* Segmented Progress Bars */}
            <div className="px-3 pt-3 flex gap-1">
              {currentGroup.stories.map((st, idx) => {
                const fill =
                  idx < activeSlideIndex ? 100 : idx === activeSlideIndex ? Math.min(100, progress) : 0;
                return (
                  <div key={st.id} className="flex-1 h-1 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full bg-white transition-[width] duration-75"
                      style={{ width: `${fill}%` }}
                    />
                  </div>
                );
              })}
            </div>

            {/* Header */}
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <button
                type="button"
                onClick={() => {
                  closePlayer();
                  onNavigate?.(`/social/profile/${activeStory.author.handle}`);
                }}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-white/15 overflow-hidden flex items-center justify-center text-xs font-bold shrink-0">
                  {activeStory.author.avatarUrl ? (
                    <img
                      src={activeStory.author.avatarUrl}
                      alt={activeStory.author.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    activeStory.author.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">@{activeStory.author.handle}</p>
                  <p className="text-[11px] text-zinc-400 tabular-nums">
                    {formatRemainingStoryTime(activeStory.expiresAt)} · {activeStory.viewCount} views
                  </p>
                </div>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPaused((p) => !p)}
                  aria-label={paused ? 'Resume Story' : 'Pause Story'}
                  className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
                {activeStory.storyType === 'video' && (
                  <button
                    type="button"
                    onClick={() => setVideoMuted((m) => !m)}
                    aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                    className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                  >
                    {videoMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                )}
                {activeStory.authorId === currentUserId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleOpenViewers()}
                      aria-label="Story viewers"
                      className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaused(true);
                        setHighlightModalStory(activeStory);
                      }}
                      aria-label="Add to Highlight"
                      className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <BookmarkPlus className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(activeStory.id)}
                      aria-label="Delete Story"
                      className="p-2 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleMute(activeStory.authorId)}
                      aria-label="Mute user Stories"
                      className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <VolumeX className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPaused(true);
                        setReportTarget(activeStory);
                      }}
                      aria-label="Report Story"
                      className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={closePlayer}
                  aria-label="Close Story"
                  className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Tap Zones + Story Body */}
            <div
              className="relative flex-1 min-h-[290px] flex flex-col items-center justify-center p-6 text-center select-none"
              onMouseDown={() => setPaused(true)}
              onMouseUp={() => setPaused(false)}
              onTouchStart={() => setPaused(true)}
              onTouchEnd={() => setPaused(false)}
            >
              <button
                type="button"
                aria-label="Previous slide"
                onClick={(e) => {
                  e.stopPropagation();
                  stepPrev();
                }}
                className="sm:hidden absolute inset-y-0 left-0 w-1/3 z-10"
              />
              <button
                type="button"
                aria-label="Next slide"
                onClick={(e) => {
                  e.stopPropagation();
                  stepNext();
                }}
                className="sm:hidden absolute inset-y-0 right-0 w-1/3 z-10"
              />

              {activeStory.mediaUrl && activeStory.storyType === 'image' && (
                <img
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || 'Story'}
                  className="max-h-[380px] w-auto rounded-xl object-contain mb-4"
                />
              )}
              {activeStory.mediaUrl && activeStory.storyType === 'video' && (
                <video
                  src={activeStory.mediaUrl}
                  autoPlay
                  playsInline
                  muted={videoMuted}
                  controls
                  onEnded={stepNext}
                  className="max-h-[380px] w-full rounded-xl mb-4"
                />
              )}
              {activeStory.caption && (
                <p className="text-base leading-relaxed whitespace-pre-wrap break-words">{activeStory.caption}</p>
              )}
            </div>

            {/* Owner-Only Viewers Drawer */}
            {viewersOpen && activeStory.authorId === currentUserId && (
              <div className="p-4 border-t border-white/15 bg-[#090C14] max-h-48 overflow-y-auto space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>Viewers ({viewers.length})</span>
                  <button
                    type="button"
                    onClick={() => {
                      setViewersOpen(false);
                      setPaused(false);
                    }}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                {loadingViewers ? (
                  <p className="text-xs text-zinc-400">Loading viewers...</p>
                ) : viewers.length === 0 ? (
                  <p className="text-xs text-zinc-400">No viewers recorded yet.</p>
                ) : (
                  viewers.map((v) => (
                    <div key={v.userId} className="flex items-center gap-2 text-xs">
                      <span className="font-medium">{v.displayName}</span>
                      <span className="text-zinc-400">@{v.handle}</span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Reactions & Reply Footer */}
            <div className="p-4 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap gap-1.5">
                {REACTIONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => void handleReact(r.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs border cursor-pointer transition-colors ${
                      activeStory.viewerReaction === r.id
                        ? 'bg-white text-black border-white font-semibold'
                        : 'border-white/20 text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span>{r.emoji}</span> <span className="ml-1">{r.label}</span>
                  </button>
                ))}
              </div>
              <form onSubmit={handleReply} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onFocus={() => setPaused(true)}
                  onBlur={() => setPaused(false)}
                  maxLength={500}
                  placeholder="Send a reply to this Story..."
                  className="flex-1 rounded-xl px-3 py-2 text-xs bg-white/10 border border-white/15 text-white placeholder:text-zinc-400"
                />
                <button
                  type="submit"
                  aria-label="Send reply"
                  className="px-3.5 min-h-[38px] rounded-xl bg-white text-black cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          <button
            type="button"
            onClick={stepNext}
            aria-label="Next Story"
            className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white ml-3 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Highlight Picker Modal */}
      {highlightModalStory && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Save to Story Highlight"
        >
          <div
            className={`w-full max-w-sm rounded-2xl p-5 border space-y-4 ${
              isLight ? 'bg-white border-black/15 text-black' : 'bg-[#0C1018] border-white/15 text-white'
            }`}
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">Save to Highlight</h4>
              <button
                type="button"
                onClick={() => {
                  setHighlightModalStory(null);
                  setPaused(false);
                }}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {myHighlights.length > 0 && (
              <div className="space-y-1.5">
                <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedCls}`}>Existing highlights</p>
                {myHighlights.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => void handleAddToExistingHighlight(h.id)}
                    className={`w-full text-left px-3 py-2 rounded-xl border text-xs flex items-center justify-between cursor-pointer ${
                      isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'
                    }`}
                  >
                    <span className="font-medium truncate">{h.title}</span>
                    <span className={`tabular-nums ${mutedCls}`}>{h.items.length}</span>
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleCreateHighlightWithStory} className="space-y-2 pt-2 border-t border-white/10">
              <label className="block text-xs font-semibold">Create new highlight</label>
              <input
                value={newHighlightTitle}
                onChange={(e) => setNewHighlightTitle(e.target.value)}
                maxLength={60}
                placeholder="e.g., Film Reviews, Anime Marathon"
                className={`w-full rounded-xl px-3 py-2 text-xs border ${
                  isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.04] border-white/15'
                }`}
              />
              <button
                type="submit"
                disabled={!newHighlightTitle.trim()}
                className={`w-full min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                  isLight ? 'bg-black text-white' : 'bg-white text-black'
                }`}
              >
                Create & Save Story
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Highlight Viewer Modal */}
      {activeHighlight && (
        <div
          className="fixed inset-0 z-50 bg-black/92 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Highlight viewer"
        >
          <div className="w-full max-w-md rounded-2xl overflow-hidden border border-white/15 bg-[#0C1018] text-white flex flex-col max-h-[88vh]">
            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div>
                <p className="text-sm font-bold">{activeHighlight.title}</p>
                <p className="text-[11px] text-zinc-400 tabular-nums">
                  {activeHighlight.items.length > 0
                    ? `${activeHighlightItemIdx + 1} / ${activeHighlight.items.length}`
                    : 'Empty highlight'}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {activeHighlight.ownerId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteHighlight(activeHighlight.id)}
                    aria-label="Delete highlight"
                    className="p-2 rounded-lg hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveHighlight(null)}
                  aria-label="Close highlight"
                  className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {activeHighlight.items.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">No saved Stories in this highlight yet.</div>
            ) : (
              <>
                <div className="flex-1 min-h-[260px] p-6 flex flex-col items-center justify-center text-center">
                  {activeHighlight.items[activeHighlightItemIdx]?.mediaUrl &&
                    activeHighlight.items[activeHighlightItemIdx]?.storyType === 'image' && (
                      <img
                        src={activeHighlight.items[activeHighlightItemIdx].mediaUrl!}
                        alt={activeHighlight.items[activeHighlightItemIdx].caption || activeHighlight.title}
                        className="max-h-[360px] rounded-xl object-contain mb-4"
                      />
                    )}
                  {activeHighlight.items[activeHighlightItemIdx]?.mediaUrl &&
                    activeHighlight.items[activeHighlightItemIdx]?.storyType === 'video' && (
                      <video
                        src={activeHighlight.items[activeHighlightItemIdx].mediaUrl!}
                        controls
                        className="max-h-[360px] w-full rounded-xl mb-4"
                      />
                    )}
                  {activeHighlight.items[activeHighlightItemIdx]?.caption && (
                    <p className="text-base leading-relaxed">
                      {activeHighlight.items[activeHighlightItemIdx].caption}
                    </p>
                  )}
                </div>
                {activeHighlight.items.length > 1 && (
                  <div className="p-3 border-t border-white/10 flex items-center justify-between text-xs">
                    <button
                      type="button"
                      disabled={activeHighlightItemIdx === 0}
                      onClick={() => setActiveHighlightItemIdx((i) => Math.max(0, i - 1))}
                      className="px-3 py-1.5 rounded-lg border border-white/15 disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={activeHighlightItemIdx >= activeHighlight.items.length - 1}
                      onClick={() =>
                        setActiveHighlightItemIdx((i) => Math.min(activeHighlight.items.length - 1, i + 1))
                      }
                      className="px-3 py-1.5 rounded-lg border border-white/15 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {reportTarget && (
        <SocialReportModal
          targetType="story"
          targetId={reportTarget.id}
          targetLabel="Story"
          onClose={() => {
            setReportTarget(null);
            setPaused(false);
          }}
        />
      )}
    </section>
  );
};
