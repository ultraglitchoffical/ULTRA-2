// ULTRA+ Community 2.0 — Studio Post Composer
// Supports rich formats (review + rating, poll, video/gallery, spoilers, Watch Party invite, link preview, drafts & scheduling).

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Film,
  ImagePlus,
  Link2,
  Plus,
  Radio,
  Save,
  Smile,
  Star,
  Trash2,
  Video,
  X
} from 'lucide-react';
import {
  SOCIAL_LIMITS,
  SocialCommunity,
  SocialPost,
  SocialPostType,
  SocialVisibility
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';
import { SocialEmojiPicker } from './SocialEmojiPicker';

const POST_TYPE_OPTIONS: { id: SocialPostType; label: string }[] = [
  { id: 'text', label: 'Note' },
  { id: 'discussion', label: 'Discussion' },
  { id: 'review', label: 'Review' },
  { id: 'recommendation', label: 'Recommend' },
  { id: 'question', label: 'Question' },
  { id: 'poll', label: 'Poll' },
  { id: 'movie', label: 'Movie' },
  { id: 'tv', label: 'Series' },
  { id: 'anime', label: 'Anime' },
  { id: 'watch_party_invite', label: 'Watch Party' },
  { id: 'link', label: 'Link' },
  { id: 'image', label: 'Media' }
];

interface SocialPostComposerProps {
  defaultVisibility?: SocialVisibility;
  communities?: SocialCommunity[];
  defaultCommunityId?: string | null;
  canPinCommunityPost?: boolean;
  quotedPost?: SocialPost | null;
  onCancelQuote?: () => void;
  onCreated: (post: SocialPost) => void;
}

export const SocialPostComposer: React.FC<SocialPostComposerProps> = ({
  defaultVisibility = 'public',
  communities = [],
  defaultCommunityId = null,
  canPinCommunityPost = false,
  quotedPost = null,
  onCancelQuote,
  onCreated
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [postType, setPostType] = useState<SocialPostType>(quotedPost ? 'quote' : 'text');
  const [body, setBody] = useState('');
  const [visibility, setVisibility] = useState<SocialVisibility>(defaultVisibility);
  const [communityId, setCommunityId] = useState<string>(defaultCommunityId || '');
  const [isSpoiler, setIsSpoiler] = useState(false);
  const [spoilerLabel, setSpoilerLabel] = useState('');
  const [rating, setRating] = useState<number>(4);
  const [showRef, setShowRef] = useState(false);
  const [refTitle, setRefTitle] = useState('');
  const [refId, setRefId] = useState('');
  const [refType, setRefType] = useState<'movie' | 'tv' | 'anime'>('movie');

  const [showLink, setShowLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');

  const [wpRoomCode, setWpRoomCode] = useState('');
  const [wpTitle, setWpTitle] = useState('');

  const [isPinned, setIsPinned] = useState(false);
  const [isAnnouncement, setIsAnnouncement] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduledLocal, setScheduledLocal] = useState('');

  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [uploadedMedia, setUploadedMedia] = useState<
    { storagePath: string; mimeType: string; byteSize: number; signedUrl: string; altText: string }[]
  >([]);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setBody((prev) => `${prev}${snippet}`.slice(0, SOCIAL_LIMITS.postBodyMax));
      return;
    }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = `${body.slice(0, start)}${snippet}${body.slice(end)}`.slice(0, SOCIAL_LIMITS.postBodyMax);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = Math.min(next.length, start + snippet.length);
      el.setSelectionRange(pos, pos);
    });
  };

  const wrapSelection = (before: string, after: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const selected = body.slice(start, end) || 'text';
    const next = `${body.slice(0, start)}${before}${selected}${after}${body.slice(end)}`.slice(0, SOCIAL_LIMITS.postBodyMax);
    setBody(next);
  };

  const handleMediaPick = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      const remainingSlots = SOCIAL_LIMITS.maxPostMediaItems - uploadedMedia.length;
      for (const file of Array.from(files).slice(0, remainingSlots)) {
        const isVideo = file.type.startsWith('video/');
        const max = isVideo ? SOCIAL_LIMITS.postVideoMaxBytes : SOCIAL_LIMITS.postImageMaxBytes;
        if (file.size > max) {
          setError(`${file.name} exceeds the ${isVideo ? '25 MB video' : '10 MB image'} limit.`);
          continue;
        }
        const res = await socialApi.uploadFile('social-post-media', file);
        setUploadedMedia((prev) => [...prev, { ...res, altText: '' }]);
        if (isVideo) {
          setPostType('video');
        } else if (uploadedMedia.length >= 1) {
          setPostType('gallery');
        } else if (postType === 'text') {
          setPostType('image');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Media upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const submitWithStatus = async (pubStatus: 'published' | 'draft' | 'scheduled') => {
    setError(null);
    setNotice(null);
    setPosting(true);
    try {
      const payload: Record<string, unknown> = {
        postType: quotedPost ? 'quote' : postType,
        body,
        visibility,
        publicationStatus: pubStatus,
        isSpoiler,
        spoilerLabel: isSpoiler ? spoilerLabel.trim() || null : null,
        isPinned,
        isAnnouncement,
        media: uploadedMedia.map((m) => ({
          storagePath: m.storagePath,
          mimeType: m.mimeType,
          byteSize: m.byteSize,
          altText: m.altText
        }))
      };

      if (communityId) payload.communityId = communityId;
      if (quotedPost) payload.quotedPostId = quotedPost.id;
      if (postType === 'review') payload.rating = rating;

      if (pubStatus === 'scheduled') {
        if (!scheduledLocal) throw new Error('Select a date and time to schedule.');
        payload.scheduledFor = new Date(scheduledLocal).toISOString();
      }

      if (showRef && refTitle.trim() && Number(refId) > 0) {
        payload.contentRef = {
          mediaType: refType,
          tmdbId: Number(refId),
          title: refTitle.trim()
        };
      }

      if ((showLink || postType === 'link') && linkUrl.trim()) {
        payload.externalLink = {
          url: linkUrl.trim(),
          title: linkTitle.trim() || undefined
        };
      }

      if (postType === 'watch_party_invite') {
        if (!wpRoomCode.trim() || !wpTitle.trim()) {
          throw new Error('Provide both the public Watch Party room code and title.');
        }
        payload.watchPartyInvite = {
          roomCode: wpRoomCode.trim(),
          title: wpTitle.trim(),
          visibility: 'public'
        };
      }

      if (postType === 'poll') {
        payload.pollQuestion = body.trim();
        payload.pollOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
      }

      const created = await socialApi.createPost(payload);
      setBody('');
      setRefTitle('');
      setRefId('');
      setShowRef(false);
      setShowLink(false);
      setLinkUrl('');
      setLinkTitle('');
      setWpRoomCode('');
      setWpTitle('');
      setIsSpoiler(false);
      setSpoilerLabel('');
      setIsPinned(false);
      setIsAnnouncement(false);
      setScheduleOpen(false);
      setScheduledLocal('');
      setPollOptions(['', '']);
      setUploadedMedia([]);
      setPostType('text');

      if (pubStatus === 'draft') {
        setNotice('Saved to your drafts.');
      } else if (pubStatus === 'scheduled') {
        setNotice('Post scheduled.');
      }
      onCreated(created);
    } catch (err: any) {
      setError(err?.message || 'Unable to save post.');
    } finally {
      setPosting(false);
    }
  };

  const surfaceCls = isLight
    ? 'bg-white border border-black/10 text-black shadow-sm'
    : 'bg-[#0C1018] border border-white/[0.09] text-white';
  const fieldCls = isLight
    ? 'bg-neutral-50 border border-black/15 text-black placeholder:text-black/45'
    : 'bg-[#131824] border border-white/12 text-white placeholder:text-zinc-500';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submitWithStatus('published');
      }}
      className={`rounded-2xl p-4 sm:p-5 space-y-3 ${surfaceCls}`}
    >
      {/* Top Format & Audience Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!quotedPost && (
            <select
              aria-label="Post format"
              value={postType}
              onChange={(e) => setPostType(e.target.value as SocialPostType)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer ${fieldCls}`}
            >
              {POST_TYPE_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          )}

          {communities.length > 0 && (
            <select
              aria-label="Target community"
              value={communityId}
              onChange={(e) => setCommunityId(e.target.value)}
              className={`rounded-xl px-3 py-1.5 text-xs max-w-[180px] cursor-pointer ${fieldCls}`}
            >
              <option value="">Personal Feed</option>
              {communities.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}
        </div>

        <select
          aria-label="Post visibility"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value as SocialVisibility)}
          className={`rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer ${fieldCls}`}
        >
          <option value="public">Public</option>
          <option value="followers">Followers</option>
          <option value="private">Only me</option>
        </select>
      </div>

      {/* Star Rating Bar for Reviews */}
      {postType === 'review' && (
        <div className={`flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl border ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.02]'}`}>
          <span className={`text-xs font-medium ${mutedCls}`}>Your rating:</span>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((star) => (
              <button
                key={star}
                type="button"
                onClick={() => setRating(star)}
                aria-label={`Rate ${star} stars`}
                className="p-1 cursor-pointer"
              >
                <Star
                  className={`w-4 h-4 ${
                    star <= rating ? 'text-amber-400 fill-amber-400' : mutedCls
                  }`}
                />
              </button>
            ))}
          </div>
          <span className="text-xs font-semibold tabular-nums">{rating.toFixed(1)} / 5.0</span>
        </div>
      )}

      {/* Quoted Post Preview */}
      {quotedPost && (
        <div className={`rounded-xl p-3 border text-xs flex items-start justify-between gap-2 ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.03]'}`}>
          <div className="min-w-0">
            <p className="font-semibold">Quoting @{quotedPost.author.handle}</p>
            <p className={`line-clamp-2 mt-0.5 ${mutedCls}`}>{quotedPost.body || quotedPost.contentRef?.title || 'Media post'}</p>
          </div>
          {onCancelQuote && (
            <button type="button" onClick={onCancelQuote} aria-label="Cancel quote" className="p-1 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Textarea */}
      <textarea
        ref={textareaRef}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={SOCIAL_LIMITS.postBodyMax}
        rows={3}
        placeholder={
          postType === 'poll'
            ? 'Ask your community poll question...'
            : postType === 'review'
            ? 'Write your spoiler-safe take or mark spoilers below. Supports **bold**, *italic*, ||spoiler||, #tags, @mentions...'
            : 'Share a scene breakdown, watchlist pick, or question (#hashtags, @mentions, ||spoilers||)...'
        }
        className={`w-full rounded-xl px-3.5 py-2.5 text-sm leading-relaxed focus:outline-none focus-visible:ring-2 ${fieldCls}`}
      />

      {/* Quick Formatting Row */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <button type="button" onClick={() => wrapSelection('**', '**')} className={`px-2 py-1 rounded-lg border cursor-pointer font-bold ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'}`} title="Bold">B</button>
        <button type="button" onClick={() => wrapSelection('*', '*')} className={`px-2 py-1 rounded-lg border cursor-pointer italic ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'}`} title="Italic">I</button>
        <button type="button" onClick={() => wrapSelection('||', '||')} className={`px-2 py-1 rounded-lg border cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'}`} title="Inline spoiler">||Spoiler||</button>
        <button
          type="button"
          onClick={() => setIsSpoiler((s) => !s)}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
            isSpoiler
              ? 'border-amber-400/50 bg-amber-400/15 text-amber-300 font-semibold'
              : isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'
          }`}
        >
          <AlertTriangle className="w-3 h-3" />
          <span>Spoiler Warning</span>
        </button>

        {canPinCommunityPost && communityId && (
          <>
            <label className="inline-flex items-center gap-1.5 ml-2 cursor-pointer">
              <input type="checkbox" checked={isPinned} onChange={(e) => setIsPinned(e.target.checked)} className="accent-white" />
              <span>Pin</span>
            </label>
            <label className="inline-flex items-center gap-1.5 ml-2 cursor-pointer">
              <input type="checkbox" checked={isAnnouncement} onChange={(e) => setIsAnnouncement(e.target.checked)} className="accent-white" />
              <span>Announcement</span>
            </label>
          </>
        )}
      </div>

      {isSpoiler && (
        <input
          value={spoilerLabel}
          onChange={(e) => setSpoilerLabel(e.target.value)}
          maxLength={120}
          placeholder="Spoiler label (e.g. Season 2 Finale spoilers)"
          className={`w-full rounded-xl px-3 py-2 text-xs ${fieldCls}`}
        />
      )}

      {/* Watch Party Public Invite Builder */}
      {postType === 'watch_party_invite' && (
        <div className={`p-3 rounded-xl border grid sm:grid-cols-2 gap-2 ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.02]'}`}>
          <div className="sm:col-span-2 flex items-center gap-1.5 text-xs font-semibold">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span>Share Public Watch Party Room</span>
          </div>
          <input
            value={wpRoomCode}
            onChange={(e) => setWpRoomCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, ''))}
            placeholder="Public room code (e.g. DUNE24)"
            className={`rounded-lg px-3 py-2 text-xs font-mono ${fieldCls}`}
          />
          <input
            value={wpTitle}
            onChange={(e) => setWpTitle(e.target.value)}
            placeholder="Screening title"
            className={`rounded-lg px-3 py-2 text-xs ${fieldCls}`}
          />
        </div>
      )}

      {/* External Link Preview Fields */}
      {(showLink || postType === 'link') && (
        <div className={`p-3 rounded-xl border grid sm:grid-cols-2 gap-2 ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.02]'}`}>
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com/article"
            className={`rounded-lg px-3 py-2 text-xs ${fieldCls}`}
          />
          <input
            value={linkTitle}
            onChange={(e) => setLinkTitle(e.target.value)}
            placeholder="Link headline (optional)"
            className={`rounded-lg px-3 py-2 text-xs ${fieldCls}`}
          />
        </div>
      )}

      {/* Poll Options */}
      {postType === 'poll' && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Poll options (2–6)</span>
          </div>
          {pollOptions.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                value={opt}
                onChange={(e) => setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                maxLength={SOCIAL_LIMITS.pollOptionLabelMax}
                placeholder={`Option ${idx + 1}`}
                className={`flex-1 rounded-lg px-3 py-2 text-xs ${fieldCls}`}
              />
              {pollOptions.length > 2 && (
                <button
                  type="button"
                  onClick={() => setPollOptions((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                  aria-label="Remove poll option"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {pollOptions.length < SOCIAL_LIMITS.pollOptionMax && (
            <button
              type="button"
              onClick={() => setPollOptions((prev) => [...prev, ''])}
              className={`inline-flex items-center gap-1 text-xs font-medium cursor-pointer ${mutedCls}`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add option</span>
            </button>
          )}
        </div>
      )}

      {/* Title Tagging */}
      {showRef && (
        <div className={`p-3 rounded-xl border grid sm:grid-cols-3 gap-2 ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.02]'}`}>
          <select
            aria-label="Referenced media type"
            value={refType}
            onChange={(e) => setRefType(e.target.value as any)}
            className={`rounded-lg px-2.5 py-2 text-xs ${fieldCls}`}
          >
            <option value="movie">Movie</option>
            <option value="tv">TV Series</option>
            <option value="anime">Anime</option>
          </select>
          <input
            value={refTitle}
            onChange={(e) => setRefTitle(e.target.value)}
            placeholder="Title (e.g. Arrival)"
            className={`rounded-lg px-2.5 py-2 text-xs ${fieldCls}`}
          />
          <input
            value={refId}
            onChange={(e) => setRefId(e.target.value.replace(/\D/g, ''))}
            placeholder="TMDB ID (required to link)"
            className={`rounded-lg px-2.5 py-2 text-xs ${fieldCls}`}
          />
        </div>
      )}

      {/* Schedule Picker */}
      {scheduleOpen && (
        <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${isLight ? 'border-black/10 bg-black/[0.02]' : 'border-white/10 bg-white/[0.02]'}`}>
          <label className="flex items-center gap-2">
            <span className="font-semibold">Publish at:</span>
            <input
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className={`rounded-lg px-2.5 py-1.5 ${fieldCls}`}
            />
          </label>
          <button
            type="button"
            disabled={posting || !scheduledLocal}
            onClick={() => void submitWithStatus('scheduled')}
            className={`px-3.5 min-h-[34px] rounded-lg font-semibold cursor-pointer disabled:opacity-50 ${isLight ? 'bg-black text-white' : 'bg-white text-black'}`}
          >
            Confirm Schedule
          </button>
        </div>
      )}

      {/* Attached Media List */}
      {uploadedMedia.length > 0 && (
        <div className="space-y-2">
          {uploadedMedia.map((m, idx) => (
            <div key={m.storagePath} className="flex items-center gap-2.5">
              <div className="relative w-16 h-16 shrink-0 rounded-lg overflow-hidden border border-white/15 bg-black">
                {m.mimeType.startsWith('video/') ? (
                  <video src={m.signedUrl} className="w-full h-full object-cover" />
                ) : (
                  <img src={m.signedUrl} alt={m.altText || 'Uploaded media'} className="w-full h-full object-cover" />
                )}
                <button
                  type="button"
                  aria-label="Remove media"
                  onClick={() => setUploadedMedia((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <input
                value={m.altText}
                maxLength={300}
                aria-label={`Alt text for media ${idx + 1}`}
                placeholder="Describe this media (accessibility alt text)"
                onChange={(e) =>
                  setUploadedMedia((prev) =>
                    prev.map((item, i) => (i === idx ? { ...item, altText: e.target.value } : item))
                  )
                }
                className={`flex-1 rounded-lg px-3 py-2 text-xs ${fieldCls}`}
              />
            </div>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-rose-400">{error}</p>}
      {notice && <p className="text-xs text-emerald-400">{notice}</p>}

      {/* Bottom Toolbar */}
      <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 relative ${isLight ? 'border-black/10' : 'border-white/10'}`}>
        <div className="flex flex-wrap items-center gap-1">
          <label className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}>
            <ImagePlus className="w-4 h-4" />
            <span>{uploading ? 'Uploading...' : 'Media'}</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              className="sr-only"
              onChange={(e) => handleMediaPick(e.target.files)}
            />
          </label>

          <button
            type="button"
            onClick={() => setShowRef((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
          >
            <Film className="w-4 h-4" />
            <span className="hidden sm:inline">Title</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLink((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
          >
            <Link2 className="w-4 h-4" />
            <span className="hidden sm:inline">Link</span>
          </button>

          <button
            type="button"
            onClick={() => setEmojiOpen((prev) => !prev)}
            aria-label="Insert emoji or sticker"
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
          >
            <Smile className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setScheduleOpen((prev) => !prev)}
            aria-label="Schedule post"
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-[36px] rounded-lg text-xs font-medium cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
          >
            <CalendarClock className="w-4 h-4" />
          </button>

          {uploadedMedia.some((m) => m.mimeType.startsWith('video/')) && (
            <span className={`text-[11px] inline-flex items-center gap-1 px-2 ${mutedCls}`}>
              <Video className="w-3 h-3" /> Video attached
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className={`text-[11px] tabular-nums ${body.length >= SOCIAL_LIMITS.postBodyMax * 0.9 ? 'text-amber-400' : mutedCls}`}>
            {body.length}/{SOCIAL_LIMITS.postBodyMax}
          </span>
          <button
            type="button"
            disabled={posting || uploading}
            onClick={() => void submitWithStatus('draft')}
            title="Save as draft"
            className={`inline-flex items-center gap-1 px-3 min-h-[38px] rounded-xl text-xs border cursor-pointer disabled:opacity-50 ${
              isLight ? 'border-black/15 hover:bg-black/5' : 'border-white/15 hover:bg-white/10'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Draft</span>
          </button>
          <button
            type="submit"
            disabled={posting || uploading}
            className={`px-5 min-h-[38px] rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
              isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200'
            }`}
          >
            {posting ? 'Posting...' : 'Post'}
          </button>
        </div>

        {emojiOpen && (
          <div className="absolute bottom-14 left-0 z-30">
            <SocialEmojiPicker
              onSelect={(picked) => {
                insertAtCursor(picked.insertText);
                setEmojiOpen(false);
              }}
              onClose={() => setEmojiOpen(false)}
            />
          </div>
        )}
      </div>
    </form>
  );
};
