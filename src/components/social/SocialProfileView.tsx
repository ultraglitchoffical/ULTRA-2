// ULTRA+ Community 2.0 — Rich Creator & Member Profile View
// Includes cover banner, theme accent, interests, Followers/Following modal, Highlights, Collections, and Creator Analytics.

import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  Flag,
  Layers,
  MessageSquare,
  Phone,
  ShieldBan,
  Sparkles,
  Video,
  VolumeX,
  X
} from 'lucide-react';
import {
  SocialCollection,
  SocialCreatorAnalytics,
  SocialPost,
  SocialProfile,
  SocialProfileSummary,
  SocialStoryHighlight
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';
import { SocialPostCard } from './SocialPostCard';
import { SocialReportModal } from './SocialReportModal';

interface SocialProfileViewProps {
  handle: string;
  currentUserId?: string;
  canModerate?: boolean;
  onNavigate: (path: string) => void;
  onStartMessage: (userId: string) => void;
  onStartCall: (userId: string, callType: 'voice' | 'video') => void;
  onQuotePost?: (post: SocialPost) => void;
}

const ACCENT_RING: Record<string, string> = {
  slate: 'ring-slate-400/50',
  cobalt: 'ring-sky-400/60',
  emerald: 'ring-emerald-400/60',
  amber: 'ring-amber-400/60',
  rose: 'ring-rose-400/60',
  violet: 'ring-violet-400/60'
};

export const SocialProfileView: React.FC<SocialProfileViewProps> = ({
  handle,
  currentUserId,
  canModerate,
  onNavigate,
  onStartMessage,
  onStartCall,
  onQuotePost
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [tab, setTab] = useState<'posts' | 'media' | 'likes' | 'highlights' | 'collections' | 'analytics'>('posts');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [highlights, setHighlights] = useState<SocialStoryHighlight[]>([]);
  const [collections, setCollections] = useState<SocialCollection[]>([]);
  const [analytics, setAnalytics] = useState<SocialCreatorAnalytics | null>(null);

  const [connectionsModal, setConnectionsModal] = useState<'followers' | 'following' | null>(null);
  const [connections, setConnections] = useState<(SocialProfileSummary & { bio: string; viewerIsFollowing: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = await socialApi.getProfile(handle);
      setProfile(p);
      const isSelf = currentUserId === p.userId;
      const [feed, hl, cols] = await Promise.all([
        socialApi.getFeed({
          handle,
          profileTab: tab === 'media' ? 'media' : tab === 'likes' ? 'likes' : 'posts'
        }),
        socialApi.getHighlights(handle).catch(() => []),
        socialApi.getCollections({ handle }).catch(() => [])
      ]);
      setPosts(feed.items);
      setHighlights(hl);
      setCollections(cols);
      if (isSelf && tab === 'analytics') {
        setAnalytics(await socialApi.getCreatorAnalytics().catch(() => null));
      }
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Profile unavailable.');
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [handle, tab, currentUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openConnections = async (kind: 'followers' | 'following') => {
    setConnectionsModal(kind);
    try {
      setConnections(await socialApi.getProfileConnections(handle, kind));
    } catch {
      setConnections([]);
    }
  };

  if (loading) return <p className={`text-xs ${isLight ? 'text-black/60' : 'text-zinc-400'}`}>Loading profile...</p>;
  if (error || !profile) return <p className="text-sm text-rose-400">{error || 'Profile not found.'}</p>;

  const isSelf = currentUserId === profile.userId;
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const accentRing = ACCENT_RING[profile.themeConfig?.accent || 'slate'] || ACCENT_RING.slate;

  const handleFollowToggle = async () => {
    try {
      if (profile.viewerIsFollowing || profile.viewerHasPendingRequest) {
        await socialApi.unfollow(profile.userId);
      } else {
        await socialApi.follow(profile.userId);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to update follow status.');
    }
  };

  const handleBlock = async () => {
    try {
      await socialApi.blockUser(profile.userId);
      onNavigate('/social');
    } catch (err: any) {
      setError(err?.message || 'Unable to block account.');
    }
  };

  const handleMute = async () => {
    try {
      if (profile.viewerIsMuted) {
        await socialApi.unmuteUser(profile.userId);
      } else {
        await socialApi.muteUser(profile.userId);
      }
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to update mute status.');
    }
  };

  const profileTabs: { id: typeof tab; label: string; show: boolean }[] = [
    { id: 'posts', label: 'Posts', show: true },
    { id: 'media', label: 'Media', show: true },
    { id: 'likes', label: 'Likes', show: true },
    { id: 'highlights', label: `Highlights (${highlights.length})`, show: true },
    { id: 'collections', label: `Collections (${collections.length})`, show: true },
    { id: 'analytics', label: 'Creator Studio', show: isSelf }
  ];

  return (
    <div className="space-y-5">
      {/* Profile Hero Banner Card */}
      <section className={`rounded-2xl overflow-hidden ${cardCls}`}>
        <div className="h-36 sm:h-44 w-full bg-gradient-to-r from-[#0F172A] via-[#131824] to-[#0B0F17] overflow-hidden relative">
          {profile.coverUrl && (
            <img src={profile.coverUrl} alt={`${profile.displayName} cover`} className="w-full h-full object-cover" />
          )}
        </div>

        <div className="p-5 sm:p-6 -mt-10 relative space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              <div
                className={`w-20 h-20 rounded-full shrink-0 flex items-center justify-center text-xl font-bold border-4 overflow-hidden ring-2 ${accentRing} ${
                  isLight ? 'border-white bg-neutral-100' : 'border-[#0C1018] bg-[#141A26]'
                }`}
              >
                {profile.avatarUrl ? (
                  <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
                ) : (
                  profile.displayName.slice(0, 1).toUpperCase()
                )}
              </div>
              <div className="min-w-0 pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold truncate">{profile.displayName}</h2>
                  {profile.isCreator && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                      <Sparkles className="w-3 h-3" /> Creator
                    </span>
                  )}
                </div>
                <p className={`text-xs ${mutedCls}`}>
                  @{profile.handle}
                  {profile.isPrivate ? ' · Private' : ''}
                  {profile.creatorTagline ? ` · ${profile.creatorTagline}` : ''}
                </p>
              </div>
            </div>

            {isSelf ? (
              <button
                type="button"
                onClick={() => onNavigate('/social/settings')}
                className={`px-4 min-h-[38px] rounded-xl text-xs font-semibold border cursor-pointer ${
                  isLight ? 'border-black/15 hover:bg-black/5' : 'border-white/15 hover:bg-white/10'
                }`}
              >
                Edit Profile
              </button>
            ) : currentUserId ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleFollowToggle}
                  className={`px-4 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${
                    profile.viewerIsFollowing || profile.viewerHasPendingRequest
                      ? 'border border-white/20 hover:bg-white/10'
                      : isLight
                      ? 'bg-black text-white'
                      : 'bg-white text-black'
                  }`}
                >
                  {profile.viewerIsFollowing ? 'Following' : profile.viewerHasPendingRequest ? 'Requested' : 'Follow'}
                </button>
                <button
                  type="button"
                  onClick={() => onStartMessage(profile.userId)}
                  aria-label="Message"
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(profile.userId, 'voice')}
                  aria-label="Voice call"
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(profile.userId, 'video')}
                  aria-label="Video call"
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleMute}
                  aria-label={profile.viewerIsMuted ? 'Unmute' : 'Mute'}
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer"
                >
                  <VolumeX className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleBlock}
                  aria-label="Block"
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                >
                  <ShieldBan className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  aria-label="Report"
                  className="p-2.5 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </div>
            ) : null}
          </div>

          {profile.bio && <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{profile.bio}</p>}

          {/* Stats row */}
          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <button
              type="button"
              onClick={() => void openConnections('followers')}
              className="hover:underline cursor-pointer"
            >
              <strong className="font-bold">{profile.followerCount ?? 0}</strong>{' '}
              <span className={mutedCls}>followers</span>
            </button>
            <button
              type="button"
              onClick={() => void openConnections('following')}
              className="hover:underline cursor-pointer"
            >
              <strong className="font-bold">{profile.followingCount ?? 0}</strong>{' '}
              <span className={mutedCls}>following</span>
            </button>
            <span>
              <strong className="font-bold">{profile.postCount ?? 0}</strong>{' '}
              <span className={mutedCls}>posts</span>
            </span>
          </div>

          {/* Interests / Genres / Links */}
          {((profile.interests && profile.interests.length > 0) ||
            (profile.favoriteGenres && profile.favoriteGenres.length > 0) ||
            (profile.creatorLinks && profile.creatorLinks.length > 0)) && (
            <div className="space-y-1.5 text-xs">
              {(profile.interests?.length || 0) > 0 && (
                <p className={mutedCls}>
                  Interests: <span className="text-current">{profile.interests!.join(' · ')}</span>
                </p>
              )}
              {(profile.favoriteGenres?.length || 0) > 0 && (
                <p className={mutedCls}>
                  Favorite genres: <span className="text-current">{profile.favoriteGenres!.join(' · ')}</span>
                </p>
              )}
              {(profile.creatorLinks?.length || 0) > 0 && (
                <div className="flex flex-wrap gap-3 pt-1">
                  {profile.creatorLinks!.map((lnk, idx) => (
                    <a
                      key={idx}
                      href={lnk.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 underline font-medium"
                    >
                      <span>{lnk.label}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Profile Sub-Tabs */}
          <div className={`flex items-center gap-5 overflow-x-auto border-t pt-3 text-xs ${isLight ? 'border-black/10' : 'border-white/10'}`}>
            {profileTabs
              .filter((t) => t.show)
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`pb-1 whitespace-nowrap border-b-2 cursor-pointer transition-colors ${
                    tab === t.id
                      ? isLight
                        ? 'border-black font-semibold text-black'
                        : 'border-white font-semibold text-white'
                      : `border-transparent ${mutedCls}`
                  }`}
                >
                  {t.label}
                </button>
              ))}
          </div>
        </div>
      </section>

      {/* Tab Contents */}
      {tab === 'highlights' ? (
        <section className="grid sm:grid-cols-2 gap-3">
          {highlights.length === 0 ? (
            <p className={`text-xs px-1 ${mutedCls}`}>No Story highlights saved yet.</p>
          ) : (
            highlights.map((hl) => (
              <div key={hl.id} className={`rounded-2xl p-4 space-y-2 ${cardCls}`}>
                <p className="text-sm font-bold">{hl.title}</p>
                <p className={`text-xs tabular-nums ${mutedCls}`}>{hl.items.length} snapshots</p>
                {hl.items[0]?.caption && <p className="text-xs line-clamp-2">{hl.items[0].caption}</p>}
              </div>
            ))
          )}
        </section>
      ) : tab === 'collections' ? (
        <section className="grid sm:grid-cols-2 gap-3">
          {collections.length === 0 ? (
            <p className={`text-xs px-1 ${mutedCls}`}>No visible collections yet.</p>
          ) : (
            collections.map((col) => (
              <button
                key={col.id}
                type="button"
                onClick={() => onNavigate('/social/collections')}
                className={`rounded-2xl p-4 text-left space-y-1.5 cursor-pointer ${cardCls}`}
              >
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 opacity-75" />
                  <p className="text-sm font-bold truncate">{col.title}</p>
                </div>
                <p className={`text-xs tabular-nums ${mutedCls}`}>
                  {col.itemCount} items · {col.visibility}
                </p>
              </button>
            ))
          )}
        </section>
      ) : tab === 'analytics' && isSelf ? (
        <section className={`rounded-2xl p-5 sm:p-6 space-y-4 ${cardCls}`}>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4" />
            <h3 className="text-sm font-semibold">Creator Studio Analytics</h3>
          </div>
          {!analytics ? (
            <p className={`text-xs ${mutedCls}`}>Loading creator analytics...</p>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                {[
                  { label: 'Published', value: analytics.publishedPosts },
                  { label: 'Drafts / Sched.', value: analytics.draftPosts + analytics.scheduledPosts },
                  { label: 'Total Likes', value: analytics.totalLikes },
                  { label: 'Comments + Reposts', value: analytics.totalComments + analytics.totalReposts }
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl p-3 border border-white/10">
                    <p className="text-lg font-bold tabular-nums">{stat.value}</p>
                    <p className={`text-[11px] ${mutedCls}`}>{stat.label}</p>
                  </div>
                ))}
              </div>
              {analytics.topPosts.length > 0 && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-semibold uppercase tracking-wider">Top Performing Posts</p>
                  {analytics.topPosts.map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => onNavigate(`/social/post/${tp.id}`)}
                      className="w-full text-left p-3 rounded-xl border border-white/10 hover:bg-white/[0.04] flex items-center justify-between gap-3 text-xs cursor-pointer"
                    >
                      <span className="truncate">{tp.excerpt || tp.postType}</span>
                      <span className={`tabular-nums shrink-0 ${mutedCls}`}>
                        {tp.likeCount} likes · {tp.commentCount} comments
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      ) : (
        <section className="space-y-3">
          {posts.length === 0 ? (
            <p className={`text-xs px-1 ${mutedCls}`}>No visible items in this tab yet.</p>
          ) : (
            posts.map((post) => (
              <SocialPostCard
                key={post.id}
                post={post}
                currentUserId={currentUserId}
                canModerate={canModerate}
                onNavigate={onNavigate}
                onQuote={onQuotePost}
                onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
              />
            ))
          )}
        </section>
      )}

      {/* Followers / Following Modal */}
      {connectionsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={connectionsModal === 'followers' ? 'Followers' : 'Following'}
        >
          <div className={`w-full max-w-md rounded-2xl p-5 space-y-3 max-h-[80vh] overflow-y-auto ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold capitalize">{connectionsModal}</h3>
              <button
                type="button"
                onClick={() => setConnectionsModal(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {connections.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>No visible accounts in this list.</p>
            ) : (
              <div className="divide-y divide-white/10">
                {connections.map((c) => (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => {
                      setConnectionsModal(null);
                      onNavigate(`/social/profile/${c.handle}`);
                    }}
                    className="w-full py-2.5 text-left flex items-center justify-between gap-2 text-xs cursor-pointer"
                  >
                    <div>
                      <p className="font-semibold">{c.displayName}</p>
                      <p className={mutedCls}>@{c.handle}</p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {reportOpen && (
        <SocialReportModal
          targetType="account"
          targetId={profile.userId}
          targetLabel={`@${profile.handle}`}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
};
