// ULTRA+ Community 2.0 — Post Card, Custom Reactions, Reposts/Quotes, Spoiler Shield & Nested Comments
// Comments remain strictly isolated from title comments/reviews.

import React, { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Flag,
  FolderPlus,
  Heart,
  Link2,
  Megaphone,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Radio,
  Repeat2,
  SmilePlus,
  Star,
  Trash2
} from 'lucide-react';
import { SocialCollection, SocialComment, SocialPost } from '../../types/social';
import { socialApi } from '../../services/socialApi';
import {
  COMMUNITY_BRAND,
  getCommunityPostShareUrl,
  getContentRefDestination
} from '../../config/communityBrand';
import { useTheme } from '../../context/ThemeContext';
import { SocialReportModal } from './SocialReportModal';
import { SocialRichText } from './SocialRichText';
import { SocialEmojiPicker } from './SocialEmojiPicker';

interface SocialPostCardProps {
  post: SocialPost;
  currentUserId?: string;
  canModerate?: boolean;
  onNavigate: (path: string) => void;
  onHashtagClick?: (tag: string) => void;
  onQuote?: (post: SocialPost) => void;
  onUpdated: (post: SocialPost) => void;
  onDeleted: (postId: string) => void;
}

export const SocialPostCard: React.FC<SocialPostCardProps> = ({
  post,
  currentUserId,
  canModerate,
  onNavigate,
  onHashtagClick,
  onQuote,
  onUpdated,
  onDeleted
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';
  const isOwner = currentUserId === post.authorId;

  const [spoilerRevealed, setSpoilerRevealed] = useState(!post.isSpoiler);
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState(post.body);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reactPickerOpen, setReactPickerOpen] = useState(false);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<SocialComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyParentId, setReplyParentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState('');
  const [loadingComments, setLoadingComments] = useState(false);

  const [collectionModalOpen, setCollectionModalOpen] = useState(false);
  const [myCollections, setMyCollections] = useState<SocialCollection[]>([]);
  const [collectionNotice, setCollectionNotice] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<{ type: 'post' | 'comment'; id: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';

  const handleToggleLike = async () => {
    setActionError(null);
    try {
      const res = await socialApi.togglePostLike(post.id, !post.viewerHasLiked);
      onUpdated({ ...post, likeCount: res.likeCount, viewerHasLiked: res.viewerHasLiked });
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update like.');
    }
  };

  const handleToggleRepost = async () => {
    setActionError(null);
    try {
      const res = await socialApi.togglePostRepost(post.id, !post.viewerHasReposted);
      onUpdated({ ...post, repostCount: res.repostCount, viewerHasReposted: res.viewerHasReposted });
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update repost.');
    }
  };

  const handleToggleReaction = async (reactionKey: string, isCustom = false, customEmojiUrl?: string | null) => {
    setActionError(null);
    try {
      const res = await socialApi.togglePostReaction(post.id, { reactionKey, isCustom, customEmojiUrl });
      onUpdated({ ...post, reactions: res.reactions });
      setReactPickerOpen(false);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update reaction.');
    }
  };

  const handleToggleSave = async () => {
    setActionError(null);
    try {
      const res = await socialApi.togglePostSave(post.id, !post.viewerHasSaved);
      onUpdated({ ...post, viewerHasSaved: res.viewerHasSaved });
    } catch (err: any) {
      setActionError(err?.message || 'Unable to update bookmark.');
    }
  };

  const handleCopyLink = async () => {
    const url = getCommunityPostShareUrl(post.id, window.location.origin, COMMUNITY_BRAND);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSaveEdit = async () => {
    setActionError(null);
    try {
      const updated = await socialApi.editPost(post.id, { body: editBody });
      onUpdated(updated);
      setEditing(false);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to edit post.');
    }
  };

  const handlePublishDraft = async () => {
    try {
      const updated = await socialApi.editPost(post.id, { publicationStatus: 'published' });
      onUpdated(updated);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to publish draft.');
    }
  };

  const handleDelete = async () => {
    setActionError(null);
    try {
      await socialApi.deletePost(post.id);
      onDeleted(post.id);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to delete post.');
    }
  };

  const handleHide = async () => {
    try {
      await socialApi.hidePost(post.id);
      onDeleted(post.id);
    } catch {
      // ignore
    }
  };

  const handleFeedControl = async (feedbackType: 'more' | 'less_relevant' | 'mute_topic', topic?: string) => {
    setMenuOpen(false);
    try {
      await socialApi.submitFeedFeedback({ postId: post.id, topic: topic || null, feedbackType });
      if (feedbackType === 'less_relevant') {
        onDeleted(post.id);
      } else {
        setFeedbackBanner(feedbackType === 'more' ? 'We will prioritize similar posts.' : `Muted topic #${topic}.`);
        setTimeout(() => setFeedbackBanner(null), 2600);
      }
    } catch (err: any) {
      setActionError(err?.message || 'Unable to save preference.');
    }
  };

  const handleVote = async (optionId: string) => {
    setActionError(null);
    try {
      const updated = await socialApi.votePoll(post.id, optionId);
      onUpdated(updated);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to cast poll vote.');
    }
  };

  const openCollectionPicker = async () => {
    setMenuOpen(false);
    setCollectionModalOpen(true);
    setCollectionNotice(null);
    try {
      setMyCollections(await socialApi.getCollections({ mine: true }));
    } catch {
      setMyCollections([]);
    }
  };

  const addToCollection = async (collectionId: string) => {
    try {
      await socialApi.addCollectionItem(collectionId, { postId: post.id, contentRef: post.contentRef || undefined });
      setCollectionNotice('Added to collection.');
      setTimeout(() => setCollectionModalOpen(false), 900);
    } catch (err: any) {
      setCollectionNotice(err?.message || 'Unable to add post.');
    }
  };

  const openComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next) {
      setLoadingComments(true);
      try {
        setComments(await socialApi.getComments(post.id));
      } catch (err: any) {
        setActionError(err?.message || 'Unable to load comments.');
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const submitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setActionError(null);
    try {
      const created = await socialApi.addComment(post.id, commentText.trim(), replyParentId);
      setComments((prev) => [...prev, created]);
      setCommentText('');
      setReplyParentId(null);
      onUpdated({ ...post, commentCount: post.commentCount + 1 });
    } catch (err: any) {
      setActionError(err?.message || 'Unable to post comment.');
    }
  };

  const totalPollVotes = (post.pollOptions || []).reduce((acc, o) => acc + o.voteCount, 0);
  const topLevelComments = comments.filter((c) => !c.parentCommentId);
  const repliesByParent = new Map<string, SocialComment[]>();
  for (const c of comments) {
    if (c.parentCommentId) {
      const list = repliesByParent.get(c.parentCommentId) || [];
      list.push(c);
      repliesByParent.set(c.parentCommentId, list);
    }
  }

  return (
    <article
      className={`rounded-2xl p-4 sm:p-5 border transition-colors ${
        isLight
          ? 'bg-white border-black/10 text-black shadow-sm'
          : 'bg-[#0C1018] border-white/[0.09] text-white'
      }`}
    >
      {/* Top Pinned / Announcement / Draft Context */}
      {(post.isPinned || post.isAnnouncement || post.publicationStatus === 'draft' || post.publicationStatus === 'scheduled') && (
        <div className={`flex items-center gap-3 text-[11px] font-medium mb-2.5 ${mutedCls}`}>
          {post.isPinned && (
            <span className="inline-flex items-center gap-1">
              <Pin className="w-3 h-3" /> Pinned
            </span>
          )}
          {post.isAnnouncement && (
            <span className="inline-flex items-center gap-1 text-amber-400">
              <Megaphone className="w-3 h-3" /> Announcement
            </span>
          )}
          {post.publicationStatus === 'draft' && (
            <span className="inline-flex items-center gap-2 text-sky-400">
              Draft ·
              <button type="button" onClick={handlePublishDraft} className="underline cursor-pointer">
                Publish now
              </button>
            </span>
          )}
          {post.publicationStatus === 'scheduled' && post.scheduledFor && (
            <span className="text-sky-400">
              Scheduled for {new Date(post.scheduledFor).toLocaleString()}
            </span>
          )}
        </div>
      )}

      {/* Author Header */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate(`/social/profile/${post.author.handle}`)}
            className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-xs font-bold border overflow-hidden cursor-pointer ${
              isLight ? 'bg-black/5 border-black/10' : 'bg-white/10 border-white/15'
            }`}
          >
            {post.author.avatarUrl ? (
              <img src={post.author.avatarUrl} alt={post.author.displayName} className="w-full h-full object-cover" />
            ) : (
              post.author.displayName.slice(0, 1).toUpperCase()
            )}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => onNavigate(`/social/profile/${post.author.handle}`)}
                className="text-sm font-semibold truncate hover:underline cursor-pointer"
              >
                {post.author.displayName}
              </button>
              {post.author.isCreator && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">Creator</span>
              )}
              {post.community && (
                <button
                  type="button"
                  onClick={() => onNavigate(`/social/communities`)}
                  className={`text-xs truncate hover:underline cursor-pointer ${mutedCls}`}
                >
                  · {post.community.name}
                </button>
              )}
            </div>
            <p className={`text-xs truncate tabular-nums ${mutedCls}`}>
              @{post.author.handle} · {new Date(post.createdAt).toLocaleDateString()} · {post.visibility}
              {post.isEdited ? ' · edited' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0 relative">
          {post.rating && (
            <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-400/10 text-amber-400 text-xs font-semibold tabular-nums mr-1">
              <Star className="w-3.5 h-3.5 fill-current" />
              <span>{post.rating.toFixed(1)}</span>
            </div>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={() => {
                setEditing((v) => !v);
                setEditBody(post.body);
              }}
              aria-label="Edit post"
              className={`p-2 rounded-lg cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
          {(isOwner || canModerate) && (
            <button
              type="button"
              onClick={handleDelete}
              aria-label="Delete post"
              className={`p-2 rounded-lg cursor-pointer ${isLight ? 'hover:bg-rose-500/10 text-rose-700' : 'hover:bg-rose-500/15 text-rose-400'}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {currentUserId && (
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="More post options"
              className={`p-2 rounded-lg cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          )}

          {menuOpen && (
            <div
              className={`absolute right-0 top-9 z-30 w-52 rounded-xl border p-1.5 text-xs shadow-xl ${
                isLight ? 'bg-white border-black/15 text-black' : 'bg-[#121723] border-white/15 text-white'
              }`}
            >
              <button
                type="button"
                onClick={openCollectionPicker}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 cursor-pointer text-left"
              >
                <FolderPlus className="w-3.5 h-3.5" /> Save to Collection
              </button>
              <button
                type="button"
                onClick={() => void handleFeedControl('more')}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 cursor-pointer text-left"
              >
                Show more like this
              </button>
              <button
                type="button"
                onClick={() => void handleFeedControl('less_relevant')}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 cursor-pointer text-left"
              >
                Less like this
              </button>
              {(post.hashtags || []).slice(0, 1).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => void handleFeedControl('mute_topic', tag)}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 cursor-pointer text-left"
                >
                  Mute #{tag}
                </button>
              ))}
              {!isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void handleHide();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-white/10 cursor-pointer text-left"
                  >
                    <EyeOff className="w-3.5 h-3.5" /> Hide post
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportTarget({ type: 'post', id: post.id });
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer text-left"
                  >
                    <Flag className="w-3.5 h-3.5" /> Report post
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Body / Spoiler Shield */}
      {editing ? (
        <div className="space-y-2 mb-3">
          <textarea
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            rows={3}
            className={`w-full rounded-xl px-3 py-2 text-sm border ${isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.03] border-white/15'}`}
          />
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-lg text-xs border border-white/15 cursor-pointer">
              Cancel
            </button>
            <button type="button" onClick={handleSaveEdit} className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${isLight ? 'bg-black text-white' : 'bg-white text-black'}`}>
              Save
            </button>
          </div>
        </div>
      ) : !spoilerRevealed && post.isSpoiler ? (
        <div className={`mb-3 p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${isLight ? 'border-amber-500/30 bg-amber-500/10' : 'border-amber-400/25 bg-amber-400/[0.07]'}`}>
          <div className="flex items-center gap-2 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{post.spoilerLabel || 'This post contains spoilers.'}</span>
          </div>
          <button
            type="button"
            onClick={() => setSpoilerRevealed(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-400 text-black cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Reveal spoiler</span>
          </button>
        </div>
      ) : (
        <>
          {post.body && (
            <SocialRichText
              text={post.body}
              onNavigate={onNavigate}
              onHashtagClick={onHashtagClick}
              className="text-sm leading-relaxed mb-3"
            />
          )}

          {/* Optional Content Reference */}
          {post.contentRef && (() => {
            const dest = getContentRefDestination(post.contentRef.mediaType, post.contentRef.tmdbId, COMMUNITY_BRAND);
            const content = (
              <>
                <Film className="w-4 h-4 shrink-0 text-sky-400" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{post.contentRef.title}</p>
                  <p className={`text-[11px] uppercase tracking-wider ${mutedCls}`}>
                    {post.contentRef.mediaType}
                    {post.contentRef.year ? ` · ${post.contentRef.year}` : ''}
                  </p>
                </div>
              </>
            );
            const boxCls = `mb-3 w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
              isLight ? 'border-black/10 bg-black/[0.02] hover:bg-black/[0.05]' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
            }`;
            if (!dest) return <div className={boxCls}>{content}</div>;
            if (dest.external) {
              return (
                <a href={dest.href} target="_blank" rel="noopener noreferrer" className={`${boxCls} cursor-pointer`}>
                  {content}
                </a>
              );
            }
            return (
              <button type="button" onClick={() => onNavigate(dest.href)} className={`${boxCls} cursor-pointer`}>
                {content}
              </button>
            );
          })()}

          {/* Public Watch Party Invite Card */}
          {post.watchPartyInvite && (
            <div className={`mb-3 p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${isLight ? 'border-emerald-600/25 bg-emerald-500/10' : 'border-emerald-400/25 bg-emerald-500/[0.08]'}`}>
              <div className="flex items-center gap-3 min-w-0">
                <Radio className="w-5 h-5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{post.watchPartyInvite.title}</p>
                  <p className={`text-[11px] font-mono ${mutedCls}`}>
                    Public Watch Party · Room {post.watchPartyInvite.roomCode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`/watch-party/${encodeURIComponent(post.watchPartyInvite!.roomCode)}`)}
                className="px-3.5 min-h-[36px] rounded-xl bg-emerald-500 text-black text-xs font-semibold cursor-pointer hover:bg-emerald-400"
              >
                Join Watch Party
              </button>
            </div>
          )}

          {/* External Link Preview */}
          {post.externalLink && (
            <a
              href={post.externalLink.url}
              target="_blank"
              rel="noopener noreferrer"
              className={`mb-3 p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
                isLight ? 'border-black/10 bg-black/[0.02] hover:bg-black/[0.04]' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{post.externalLink.title || post.externalLink.url}</p>
                <p className={`text-[11px] truncate ${mutedCls}`}>{post.externalLink.domain || post.externalLink.url}</p>
              </div>
              <ExternalLink className={`w-4 h-4 shrink-0 ${mutedCls}`} />
            </a>
          )}

          {/* Media Grid (Images + Videos) */}
          {post.media.length > 0 && (
            <div className={`mb-3 grid gap-2 ${post.media.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {post.media.map((m) =>
                m.mediaKind === 'video' || m.mimeType.startsWith('video/') ? (
                  <video
                    key={m.id}
                    src={m.url}
                    controls
                    preload="metadata"
                    className="w-full max-h-[420px] rounded-xl border border-white/10 bg-black"
                  />
                ) : (
                  <img
                    key={m.id}
                    src={m.url}
                    alt={m.altText || 'Post attachment'}
                    loading="lazy"
                    className="w-full max-h-[420px] object-cover rounded-xl border border-white/10"
                  />
                )
              )}
            </div>
          )}

          {/* Quoted Post Embed */}
          {post.quotedPost && (
            <button
              type="button"
              onClick={() => onNavigate(`/social/post/${post.quotedPost!.id}`)}
              className={`mb-3 w-full text-left p-3.5 rounded-xl border cursor-pointer ${
                isLight ? 'border-black/10 bg-black/[0.02] hover:bg-black/[0.04]' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.04]'
              }`}
            >
              <p className="text-xs font-semibold">
                {post.quotedPost.author.displayName}{' '}
                <span className={`font-normal ${mutedCls}`}>@{post.quotedPost.author.handle}</span>
              </p>
              {post.quotedPost.body && <p className="text-xs mt-1 line-clamp-3">{post.quotedPost.body}</p>}
            </button>
          )}

          {/* Poll */}
          {post.postType === 'poll' && post.pollOptions && (
            <div className="mb-3 space-y-2">
              {post.pollOptions.map((opt) => {
                const pct = totalPollVotes > 0 ? Math.round((opt.voteCount / totalPollVotes) * 100) : 0;
                const selected = post.viewerPollOptionId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleVote(opt.id)}
                    className={`relative w-full text-left px-3.5 py-2.5 rounded-xl border text-xs overflow-hidden cursor-pointer ${
                      selected
                        ? isLight ? 'border-black font-semibold' : 'border-white font-semibold'
                        : isLight ? 'border-black/15' : 'border-white/15'
                    }`}
                  >
                    <div
                      className={`absolute inset-y-0 left-0 ${isLight ? 'bg-black/10' : 'bg-white/10'}`}
                      style={{ width: `${pct}%` }}
                    />
                    <div className="relative flex items-center justify-between gap-2">
                      <span>{opt.label}</span>
                      <span className={`tabular-nums ${mutedCls}`}>{pct}%</span>
                    </div>
                  </button>
                );
              })}
              <p className={`text-[11px] tabular-nums ${mutedCls}`}>{totalPollVotes} votes</p>
            </div>
          )}
        </>
      )}

      {/* Existing Reaction Chips */}
      {post.reactions && post.reactions.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {post.reactions.map((r) => (
            <button
              key={r.reactionKey}
              type="button"
              onClick={() => void handleToggleReaction(r.reactionKey, r.isCustom, r.customEmojiUrl)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-xs tabular-nums cursor-pointer ${
                r.viewerReacted
                  ? isLight ? 'bg-black text-white border-black' : 'bg-white/15 border-white/40 text-white'
                  : isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/[0.06]'
              }`}
            >
              {r.isCustom && r.customEmojiUrl ? (
                <img src={r.customEmojiUrl} alt={r.reactionKey} className="w-4 h-4 object-contain" />
              ) : (
                <span>{r.reactionKey}</span>
              )}
              <span>{r.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* Action Bar */}
      <div className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs relative ${isLight ? 'border-black/10' : 'border-white/10'}`}>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={handleToggleLike}
            className={`inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer ${post.viewerHasLiked ? 'text-rose-400 font-semibold' : mutedCls}`}
          >
            <Heart className={`w-4 h-4 ${post.viewerHasLiked ? 'fill-current' : ''}`} />
            <span className="tabular-nums">{post.likeCount}</span>
          </button>

          <button
            type="button"
            onClick={openComments}
            className={`inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer ${mutedCls}`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="tabular-nums">{post.commentCount}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRepost}
            className={`inline-flex items-center gap-1.5 min-h-[36px] cursor-pointer ${post.viewerHasReposted ? 'text-emerald-400 font-semibold' : mutedCls}`}
          >
            <Repeat2 className="w-4 h-4" />
            <span className="tabular-nums">{post.repostCount ?? 0}</span>
          </button>

          {onQuote && (
            <button
              type="button"
              onClick={() => onQuote(post)}
              className={`inline-flex items-center gap-1 min-h-[36px] cursor-pointer ${mutedCls}`}
            >
              <span>Quote</span>
            </button>
          )}

          {currentUserId && (
            <button
              type="button"
              onClick={() => setReactPickerOpen((v) => !v)}
              aria-label="Add emoji reaction"
              className={`inline-flex items-center gap-1 min-h-[36px] cursor-pointer ${mutedCls}`}
            >
              <SmilePlus className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleSave}
            className={`inline-flex items-center gap-1 min-h-[36px] cursor-pointer ${post.viewerHasSaved ? (isLight ? 'text-black font-semibold' : 'text-white font-semibold') : mutedCls}`}
          >
            <Bookmark className={`w-4 h-4 ${post.viewerHasSaved ? 'fill-current' : ''}`} />
            <span className="hidden sm:inline">{post.viewerHasSaved ? 'Saved' : 'Save'}</span>
          </button>

          <button type="button" onClick={handleCopyLink} className={`inline-flex items-center gap-1 min-h-[36px] cursor-pointer ${mutedCls}`}>
            <Link2 className="w-4 h-4" />
            <span className="hidden sm:inline">{copied ? 'Copied' : 'Share'}</span>
          </button>
        </div>

        {reactPickerOpen && (
          <div className="absolute bottom-11 left-0 z-30">
            <SocialEmojiPicker
              mode="reaction"
              onSelect={(p) => void handleToggleReaction(p.key, p.isCustom, p.customEmojiUrl)}
              onClose={() => setReactPickerOpen(false)}
            />
          </div>
        )}
      </div>

      {feedbackBanner && <p className="mt-2 text-xs text-emerald-400">{feedbackBanner}</p>}
      {actionError && <p className="mt-2 text-xs text-rose-400">{actionError}</p>}

      {/* Comments Drawer (2-level Replies, Edit, Delete, Like, Report) */}
      {showComments && (
        <div className={`mt-3 pt-3 border-t space-y-3 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
          {loadingComments ? (
            <p className={`text-xs ${mutedCls}`}>Loading comments...</p>
          ) : topLevelComments.length === 0 ? (
            <p className={`text-xs ${mutedCls}`}>No comments yet.</p>
          ) : (
            <div className="space-y-2.5">
              {topLevelComments.map((c) => {
                const replies = repliesByParent.get(c.id) || [];
                const renderCommentRow = (item: SocialComment, isReply = false) => {
                  const mine = item.authorId === currentUserId;
                  return (
                    <div
                      key={item.id}
                      className={`text-xs rounded-xl p-3 space-y-1.5 ${
                        isReply ? 'ml-6 border-l-2 border-white/15 pl-3' : ''
                      } ${isLight ? 'bg-black/[0.03]' : 'bg-white/[0.03]'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/social/profile/${item.author.handle}`)}
                          className="font-semibold hover:underline cursor-pointer"
                        >
                          @{item.author.handle}{' '}
                          <span className={`font-normal tabular-nums ${mutedCls}`}>
                            · {new Date(item.createdAt).toLocaleDateString()}
                            {item.isEdited ? ' · edited' : ''}
                          </span>
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await socialApi.toggleCommentLike(item.id, !item.viewerHasLiked);
                              setComments((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, likeCount: res.likeCount, viewerHasLiked: res.viewerHasLiked } : x))
                              );
                            }}
                            className={`inline-flex items-center gap-1 cursor-pointer tabular-nums ${item.viewerHasLiked ? 'text-rose-400' : mutedCls}`}
                          >
                            <Heart className={`w-3 h-3 ${item.viewerHasLiked ? 'fill-current' : ''}`} />
                            {item.likeCount}
                          </button>
                          {!isReply && currentUserId && (
                            <button type="button" onClick={() => setReplyParentId(item.id)} className={`cursor-pointer hover:underline ${mutedCls}`}>
                              Reply
                            </button>
                          )}
                          {mine && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(item.id);
                                setEditingCommentBody(item.body);
                              }}
                              className={`cursor-pointer hover:underline ${mutedCls}`}
                            >
                              Edit
                            </button>
                          )}
                          {(mine || canModerate) && (
                            <button
                              type="button"
                              onClick={async () => {
                                await socialApi.deleteComment(item.id);
                                setComments((prev) => prev.filter((x) => x.id !== item.id));
                                onUpdated({ ...post, commentCount: Math.max(0, post.commentCount - 1) });
                              }}
                              className="cursor-pointer text-rose-400 hover:underline"
                            >
                              Delete
                            </button>
                          )}
                          {!mine && currentUserId && (
                            <button
                              type="button"
                              onClick={() => setReportTarget({ type: 'comment', id: item.id })}
                              className={`cursor-pointer ${mutedCls}`}
                              aria-label="Report comment"
                            >
                              <Flag className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      {editingCommentId === item.id ? (
                        <div className="flex gap-2 pt-1">
                          <input
                            value={editingCommentBody}
                            onChange={(e) => setEditingCommentBody(e.target.value)}
                            className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs border ${isLight ? 'bg-white border-black/15' : 'bg-[#121723] border-white/15'}`}
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const upd = await socialApi.editComment(item.id, editingCommentBody);
                              setComments((prev) => prev.map((x) => (x.id === item.id ? { ...x, body: upd.body, isEdited: true } : x)));
                              setEditingCommentId(null);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${isLight ? 'bg-black text-white' : 'bg-white text-black'}`}
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <SocialRichText text={item.body} onNavigate={onNavigate} onHashtagClick={onHashtagClick} />
                      )}
                    </div>
                  );
                };

                return (
                  <div key={c.id} className="space-y-1.5">
                    {renderCommentRow(c, false)}
                    {replies.map((rep) => renderCommentRow(rep, true))}
                  </div>
                );
              })}
            </div>
          )}

          {currentUserId && (
            <form onSubmit={submitComment} className="space-y-1.5">
              {replyParentId && (
                <div className={`text-[11px] flex items-center justify-between ${mutedCls}`}>
                  <span>Replying to a comment</span>
                  <button type="button" onClick={() => setReplyParentId(null)} className="underline cursor-pointer">
                    Cancel reply
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  maxLength={1000}
                  placeholder="Write a comment..."
                  className={`flex-1 rounded-xl px-3 py-2 text-xs border ${isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.03] border-white/15'}`}
                />
                <button
                  type="submit"
                  className={`px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${isLight ? 'bg-black text-white' : 'bg-white text-black'}`}
                >
                  Reply
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Add to Collection Picker */}
      {collectionModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Save post to collection">
          <div className={`w-full max-w-sm rounded-2xl p-5 border space-y-3 ${isLight ? 'bg-white border-black/15 text-black' : 'bg-[#0C1018] border-white/15 text-white'}`}>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold">Save to Collection</h4>
              <button type="button" onClick={() => setCollectionModalOpen(false)} className="text-xs underline cursor-pointer">Close</button>
            </div>
            {collectionNotice && <p className="text-xs text-emerald-400">{collectionNotice}</p>}
            {myCollections.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>Create a collection first under the Collections tab.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {myCollections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => void addToCollection(col.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl border text-xs cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'}`}
                  >
                    <p className="font-semibold">{col.title}</p>
                    <p className={`text-[11px] ${mutedCls}`}>{col.itemCount} items · {col.visibility}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {reportTarget && (
        <SocialReportModal
          targetType={reportTarget.type}
          targetId={reportTarget.id}
          targetLabel={reportTarget.type}
          onClose={() => setReportTarget(null)}
        />
      )}
    </article>
  );
};
