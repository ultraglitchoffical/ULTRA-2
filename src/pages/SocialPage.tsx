// ULTRA+ Community 2.0 — Main Social Hub Shell (/social)
// Preserves ULTRA+ tokens, dark/light themes, Kids Mode guard, release gating, and strict isolation.

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Bookmark,
  Calendar,
  Compass,
  FileEdit,
  Flame,
  Home,
  Info,
  Layers,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  User,
  Users,
  X
} from 'lucide-react';
import {
  SocialCommunity,
  SocialEvent,
  SocialFeedTab,
  SocialPost,
  SocialTrendingTopic
} from '../types/social';
import { socialApi } from '../services/socialApi';
import { COMMUNITY_BRAND, mergeUniqueById } from '../config/communityBrand';
import { useAuth } from '../context/AuthContext';
import { useSocial } from '../context/SocialContext';
import { useTheme } from '../context/ThemeContext';
import { SocialInfoSection } from '../components/social/SocialInfoSection';
import { SocialSetupCard } from '../components/social/SocialSetupCard';
import { SocialPostComposer } from '../components/social/SocialPostComposer';
import { SocialPostCard } from '../components/social/SocialPostCard';
import { SocialStoriesSection } from '../components/social/SocialStoriesSection';
import { SocialDiscoverView } from '../components/social/SocialDiscoverView';
import { SocialProfileView } from '../components/social/SocialProfileView';
import { SocialMessagesView } from '../components/social/SocialMessagesView';
import { SocialCallsView } from '../components/social/SocialCallsView';
import { SocialNotificationsView } from '../components/social/SocialNotificationsView';
import { SocialPrivacyCenter } from '../components/social/SocialPrivacyCenter';
import { SocialAdminAndModPanel } from '../components/social/SocialAdminAndModPanel';
import { SocialCommunitiesView } from '../components/social/SocialCommunitiesView';
import { SocialCollectionsView } from '../components/social/SocialCollectionsView';
import { SocialEventsView } from '../components/social/SocialEventsView';

interface SocialPageProps {
  route: string;
  onNavigate: (path: string) => void;
}

type SocialSection =
  | 'feed'
  | 'info'
  | 'discover'
  | 'communities'
  | 'collections'
  | 'events'
  | 'messages'
  | 'calls'
  | 'notifications'
  | 'saved'
  | 'drafts'
  | 'privacy'
  | 'settings'
  | 'moderation'
  | 'admin'
  | 'profile'
  | 'post';

function parseSocialRoute(route: string): { section: SocialSection; param?: string } {
  const clean = route.split('?')[0].replace(/^\/social\/?/, '');
  if (!clean) return { section: 'feed' };
  const [first, second] = clean.split('/');
  if (first === 'info') return { section: 'info' };
  if (first === 'discover') return { section: 'discover' };
  if (first === 'communities') return { section: 'communities', param: second ? decodeURIComponent(second) : undefined };
  if (first === 'collections') return { section: 'collections', param: second ? decodeURIComponent(second) : undefined };
  if (first === 'events') return { section: 'events' };
  if (first === 'messages') return { section: 'messages' };
  if (first === 'calls') return { section: 'calls' };
  if (first === 'notifications') return { section: 'notifications' };
  if (first === 'saved') return { section: 'saved' };
  if (first === 'drafts') return { section: 'drafts' };
  if (first === 'privacy') return { section: 'privacy' };
  if (first === 'settings') return { section: 'settings' };
  if (first === 'moderation') return { section: 'moderation' };
  if (first === 'admin') return { section: 'admin' };
  if (first === 'profile' && second) return { section: 'profile', param: decodeURIComponent(second) };
  if (first === 'post' && second) return { section: 'post', param: decodeURIComponent(second) };
  return { section: 'feed' };
}

const FEED_TABS: { id: SocialFeedTab; label: string }[] = [
  { id: 'for_you', label: 'For You' },
  { id: 'following', label: 'Following' },
  { id: 'trending', label: 'Trending' },
  { id: 'latest', label: 'Latest' },
  { id: 'movies', label: 'Movies' },
  { id: 'television', label: 'TV' },
  { id: 'anime', label: 'Anime' },
  { id: 'creators', label: 'Creators' }
];

export const SocialPage: React.FC<SocialPageProps> = ({ route, onNavigate }) => {
  const { user, isKidsMode } = useAuth();
  const {
    status,
    profile,
    loading,
    setupError,
    unreadNotifications,
    unreadMessages,
    toasts,
    dismissToast,
    refreshStatus,
    refreshProfile,
    setProfile
  } = useSocial();
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const { section, param } = parseSocialRoute(route);
  const [feedTab, setFeedTab] = useState<SocialFeedTab>('for_you');
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [draftsTab, setDraftsTab] = useState<'drafts' | 'scheduled'>('drafts');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [singlePost, setSinglePost] = useState<SocialPost | null>(null);
  const [quotedPost, setQuotedPost] = useState<SocialPost | null>(null);
  const [joinedCommunities, setJoinedCommunities] = useState<SocialCommunity[]>([]);
  const [trendingTopics, setTrendingTopics] = useState<SocialTrendingTopic[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<SocialEvent[]>([]);
  const [feedLoading, setFeedLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [pendingMessageTarget, setPendingMessageTarget] = useState<string | null>(null);
  const [pendingCallTarget, setPendingCallTarget] = useState<{ userId: string; callType: 'voice' | 'video' } | null>(null);

  const canModerate = status?.userRole === 'moderator' || status?.userRole === 'admin';
  const isAdmin = status?.userRole === 'admin';
  const canAccessFull = Boolean(status?.canAccessFullSocial);

  const loadFeed = useCallback(
    async (cursor?: string | null) => {
      if (!canAccessFull || !profile) return;
      if (cursor) {
        setLoadingMore(true);
      } else {
        setFeedLoading(true);
      }
      try {
        const tab = section === 'saved' ? 'saved' : section === 'drafts' ? draftsTab : feedTab;
        const res = await socialApi.getFeed({
          tab,
          hashtag: section === 'feed' && activeHashtag ? activeHashtag : undefined,
          before: cursor || undefined
        });
        setPosts((prev) => (cursor ? mergeUniqueById(prev, res.items) : res.items));
        setNextCursor(res.nextCursor);
        setFeedError(null);
      } catch (err: any) {
        setFeedError(err?.message || 'Unable to load feed.');
      } finally {
        setFeedLoading(false);
        setLoadingMore(false);
      }
    },
    [canAccessFull, profile, section, feedTab, draftsTab, activeHashtag]
  );

  // Load sidebar/composer contextual metadata
  useEffect(() => {
    if (!canAccessFull || !profile) return;
    void Promise.all([
      socialApi.getCommunities({ joined: true }).then(setJoinedCommunities).catch(() => {}),
      socialApi.getTrendingTopics().then(setTrendingTopics).catch(() => {}),
      socialApi.getEvents({ upcoming: true }).then((ev) => setUpcomingEvents(ev.slice(0, 3))).catch(() => {})
    ]);
  }, [canAccessFull, profile]);

  useEffect(() => {
    if (section === 'feed' || section === 'saved' || section === 'drafts') {
      void loadFeed();
    }
    if (section === 'post' && param) {
      void (async () => {
        try {
          setSinglePost(await socialApi.getPost(param));
          setFeedError(null);
        } catch (err: any) {
          setSinglePost(null);
          setFeedError(err?.message || 'Post unavailable.');
        }
      })();
    }
  }, [section, param, loadFeed]);

  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';

  const navItems: {
    id: SocialSection;
    label: string;
    path: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'feed', label: 'Feed', path: '/social', icon: Home },
    { id: 'discover', label: 'Explore', path: '/social/discover', icon: Compass },
    { id: 'communities', label: 'Communities', path: '/social/communities', icon: Users },
    { id: 'collections', label: 'Collections', path: '/social/collections', icon: Layers },
    { id: 'events', label: 'Events', path: '/social/events', icon: Calendar },
    { id: 'messages', label: 'Messages', path: '/social/messages', icon: MessageSquare, badge: unreadMessages },
    { id: 'notifications', label: 'Alerts', path: '/social/notifications', icon: Bell, badge: unreadNotifications },
    { id: 'calls', label: 'Calls', path: '/social/calls', icon: Phone },
    { id: 'saved', label: 'Saved', path: '/social/saved', icon: Bookmark },
    { id: 'drafts', label: 'Drafts', path: '/social/drafts', icon: FileEdit },
    ...(profile ? [{ id: 'profile' as const, label: 'Profile', path: `/social/profile/${profile.handle}`, icon: User }] : []),
    { id: 'privacy', label: 'Privacy', path: '/social/privacy', icon: Shield },
    { id: 'settings', label: 'Settings', path: '/social/settings', icon: Settings },
    { id: 'info', label: 'Release', path: '/social/info', icon: Info },
    ...(canModerate ? [{ id: 'moderation' as const, label: 'Moderation', path: '/social/moderation', icon: ShieldAlert }] : []),
    ...(isAdmin ? [{ id: 'admin' as const, label: 'Admin', path: '/social/admin', icon: Lock }] : [])
  ];

  // Kids Mode safety guard — do not expose adult social surfaces inside Kids viewing mode
  if (isKidsMode) {
    return (
      <div className="max-w-3xl mx-auto px-4 pt-28 pb-16">
        <div className={`rounded-2xl p-8 border text-center ${cardCls}`}>
          <Shield className="w-8 h-8 mx-auto mb-3 opacity-80" />
          <h1 className="text-xl font-bold mb-2">Social is hidden in Kids Mode</h1>
          <p className={`text-sm ${mutedCls}`}>
            Switch to an adult viewing profile to view ULTRA+ Social release information or participate in beta testing.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-24 pb-24 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <Users className="w-4 h-4 shrink-0" />
            <span>{COMMUNITY_BRAND.name}</span>
            {(!status || status.betaActive || !status.launchApproved) && (
              <>
                <span className={mutedCls}>·</span>
                <span className={mutedCls}>BETA</span>
              </>
            )}
          </div>
          <p className={`text-xs mt-1 ${mutedCls}`}>
            {profile
              ? `Signed in as @${profile.handle}`
              : 'Account-level entertainment network · Planned release 16 January 2027'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/community"
            className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold transition-colors ${
              isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200'
            }`}
          >
            <span>Open Standalone Community</span>
            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
          </a>
          {!user && (
            <button
              type="button"
              onClick={() => onNavigate('/signin')}
              className={`px-4 min-h-[40px] rounded-xl text-xs font-semibold border cursor-pointer ${
                isLight ? 'border-black/15 text-black hover:bg-black/5' : 'border-white/15 text-white hover:bg-white/[0.06]'
              }`}
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Honest Unconfigured Backend Banner */}
      {setupError && (
        <div className={`rounded-2xl p-5 border text-xs space-y-1.5 ${cardCls}`}>
          <p className="font-semibold">Live Social storage is not connected yet</p>
          <p className={mutedCls}>{setupError.message}</p>
          <p className={mutedCls}>
            Apply migration <span className="font-mono">supabase/migrations/2026_ultra_social_platform.sql</span> and{' '}
            <span className="font-mono">2026_ultra_community_2_0.sql</span> with server-side{' '}
            <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> to enable live accounts, posts, Stories,
            communities, messaging, and moderation.
          </p>
        </div>
      )}

      {/* Main 3-Column Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_280px] gap-6 items-start">
        {/* Left Navigation Rail */}
        <aside className="lg:sticky lg:top-24">
          <nav
            aria-label="Social navigation"
            className="flex lg:flex-col items-center lg:items-stretch gap-1 overflow-x-auto pb-2 lg:pb-0"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'feed') setActiveHashtag(null);
                    onNavigate(item.path);
                  }}
                  className={`inline-flex items-center justify-between gap-2 px-3.5 min-h-[40px] rounded-xl text-xs whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                    active
                      ? isLight
                        ? 'bg-black text-white border-black font-semibold'
                        : 'bg-white text-black border-white font-semibold'
                      : isLight
                      ? 'border-transparent hover:bg-black/5 text-black/80'
                      : 'border-transparent hover:bg-white/[0.06] text-zinc-300'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="tabular-nums font-bold text-[11px]">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Center Workspace */}
        <main className="min-w-0 space-y-5">
          {loading && !setupError ? (
            <p className={`text-xs ${mutedCls}`}>Loading ULTRA+ Community...</p>
          ) : section === 'info' || setupError || !user || !canAccessFull ? (
            <SocialInfoSection onNavigate={onNavigate} />
          ) : !profile ? (
            <SocialSetupCard onSaved={(p) => { setProfile(p); void refreshProfile(); }} />
          ) : section === 'discover' ? (
            <SocialDiscoverView currentUserId={profile.userId} canModerate={canModerate} onNavigate={onNavigate} />
          ) : section === 'communities' ? (
            <SocialCommunitiesView
              currentUserId={profile.userId}
              canModerate={canModerate}
              onNavigate={onNavigate}
              initialCommunityId={param}
            />
          ) : section === 'collections' ? (
            <SocialCollectionsView
              currentUserId={profile.userId}
              onNavigate={onNavigate}
              initialCollectionId={param}
            />
          ) : section === 'events' ? (
            <SocialEventsView currentUserId={profile.userId} onNavigate={onNavigate} />
          ) : section === 'messages' ? (
            <SocialMessagesView
              currentUserId={profile.userId}
              initialTargetUserId={pendingMessageTarget}
              onStartCall={(uid, callType) => {
                setPendingCallTarget({ userId: uid, callType });
                onNavigate('/social/calls');
              }}
              onNavigate={onNavigate}
            />
          ) : section === 'calls' ? (
            <SocialCallsView currentUserId={profile.userId} callingInfra={status?.callingInfra} initialCallee={pendingCallTarget} />
          ) : section === 'notifications' ? (
            <SocialNotificationsView />
          ) : section === 'privacy' ? (
            <SocialPrivacyCenter profile={profile} onUpdated={(p) => setProfile(p)} />
          ) : section === 'settings' ? (
            <SocialSetupCard existingProfile={profile} onSaved={(p) => { setProfile(p); void refreshProfile(); }} />
          ) : section === 'moderation' ? (
            <SocialAdminAndModPanel mode="moderation" />
          ) : section === 'admin' ? (
            <SocialAdminAndModPanel mode="admin" onConfigChanged={() => void refreshStatus()} />
          ) : section === 'profile' && param ? (
            <SocialProfileView
              handle={param}
              currentUserId={profile.userId}
              canModerate={canModerate}
              onNavigate={onNavigate}
              onStartMessage={(uid) => {
                setPendingMessageTarget(uid);
                onNavigate('/social/messages');
              }}
              onStartCall={(uid, callType) => {
                setPendingCallTarget({ userId: uid, callType });
                onNavigate('/social/calls');
              }}
              onQuotePost={(p) => {
                setQuotedPost(p);
                onNavigate('/social');
              }}
            />
          ) : section === 'post' && param ? (
            singlePost ? (
              <SocialPostCard
                post={singlePost}
                currentUserId={profile.userId}
                canModerate={canModerate}
                onNavigate={onNavigate}
                onQuote={(p) => {
                  setQuotedPost(p);
                  onNavigate('/social');
                }}
                onUpdated={setSinglePost}
                onDeleted={() => onNavigate('/social')}
              />
            ) : (
              <p className="text-sm text-rose-400">{feedError || 'Post not found.'}</p>
            )
          ) : (
            <div className="space-y-5">
              {section === 'feed' && (
                <>
                  <SocialStoriesSection
                    currentUserId={profile.userId}
                    serverNowIso={status?.serverNow}
                    onNavigate={onNavigate}
                  />
                  <SocialPostComposer
                    defaultVisibility={profile.whoCanSeePosts}
                    communities={joinedCommunities}
                    quotedPost={quotedPost}
                    onCancelQuote={() => setQuotedPost(null)}
                    onCreated={(created) => {
                      if (created.publicationStatus === 'published' || !created.publicationStatus) {
                        setPosts((prev) => [created, ...prev]);
                      }
                      setQuotedPost(null);
                    }}
                  />

                  <div className="flex items-center justify-between gap-3 border-b border-white/10 text-xs">
                    <div className="flex items-center gap-4 overflow-x-auto">
                      {FEED_TABS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveHashtag(null);
                            setFeedTab(t.id);
                          }}
                          className={`pb-2.5 whitespace-nowrap cursor-pointer border-b-2 transition-colors ${
                            feedTab === t.id && !activeHashtag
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
                    <button
                      type="button"
                      onClick={() => void loadFeed()}
                      aria-label="Refresh feed"
                      className={`inline-flex items-center gap-1 pb-2.5 shrink-0 cursor-pointer ${mutedCls} hover:opacity-100`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {activeHashtag && (
                    <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl border border-white/10">
                      <span>
                        Filtering by <strong>#{activeHashtag}</strong>
                      </span>
                      <button type="button" onClick={() => setActiveHashtag(null)} className="underline cursor-pointer">
                        Clear filter
                      </button>
                    </div>
                  )}
                </>
              )}

              {section === 'drafts' && (
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-xs">
                  <div className="flex gap-3">
                    {(['drafts', 'scheduled'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setDraftsTab(t)}
                        className={`capitalize pb-1 border-b-2 cursor-pointer ${
                          draftsTab === t
                            ? isLight
                              ? 'border-black font-semibold text-black'
                              : 'border-white font-semibold text-white'
                            : `border-transparent ${mutedCls}`
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {feedError && <p className="text-xs text-rose-400">{feedError}</p>}

              {feedLoading ? (
                <div className="space-y-4" aria-busy="true" aria-label="Loading posts">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className={`h-32 rounded-2xl animate-pulse ${cardCls}`} />
                  ))}
                </div>
              ) : posts.length === 0 ? (
                <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
                  {section === 'saved'
                    ? 'No saved posts yet.'
                    : section === 'drafts'
                    ? `No ${draftsTab} posts yet.`
                    : 'No posts yet in this stream. Start a discussion or follow members to fill your feed.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {posts.map((post) => (
                    <SocialPostCard
                      key={post.id}
                      post={post}
                      currentUserId={profile.userId}
                      canModerate={canModerate}
                      onNavigate={onNavigate}
                      onHashtagClick={(tag) => setActiveHashtag(tag)}
                      onQuote={(p) => {
                        setQuotedPost(p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                      onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                    />
                  ))}
                  {nextCursor && section === 'feed' && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => void loadFeed(nextCursor)}
                      className={`w-full min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${cardCls}`}
                    >
                      {loadingMore ? 'Loading more posts...' : 'Load more posts'}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </main>

        {/* Right Contextual Rail (Desktop XL) */}
        <aside className="hidden xl:block sticky top-24 space-y-4">
          {profile && (
            <section className={`rounded-2xl p-4 space-y-3 ${cardCls}`}>
              <button
                type="button"
                onClick={() => onNavigate(`/social/profile/${profile.handle}`)}
                className="flex items-center gap-3 text-left w-full cursor-pointer"
              >
                <div className="w-11 h-11 rounded-full overflow-hidden bg-white/10 flex items-center justify-center text-sm font-bold shrink-0">
                  {profile.avatarUrl ? (
                    <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
                  ) : (
                    profile.displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{profile.displayName}</p>
                  <p className={`text-xs truncate ${mutedCls}`}>@{profile.handle}</p>
                </div>
              </button>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-center text-xs tabular-nums">
                <div>
                  <p className="font-bold">{profile.followerCount ?? 0}</p>
                  <p className={`text-[10px] ${mutedCls}`}>Followers</p>
                </div>
                <div>
                  <p className="font-bold">{profile.followingCount ?? 0}</p>
                  <p className={`text-[10px] ${mutedCls}`}>Following</p>
                </div>
                <div>
                  <p className="font-bold">{profile.postCount ?? 0}</p>
                  <p className={`text-[10px] ${mutedCls}`}>Posts</p>
                </div>
              </div>
            </section>
          )}

          {trendingTopics.length > 0 && (
            <section className={`rounded-2xl p-4 space-y-2.5 ${cardCls}`}>
              <h3 className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>Trending Topics</span>
              </h3>
              <div className="space-y-1.5">
                {trendingTopics.slice(0, 6).map((topic) => (
                  <button
                    key={topic.tag}
                    type="button"
                    onClick={() => {
                      setActiveHashtag(topic.tag);
                      onNavigate('/social');
                    }}
                    className="w-full text-left flex items-center justify-between text-xs py-1 hover:underline cursor-pointer"
                  >
                    <span className="font-medium">#{topic.tag}</span>
                    <span className={`tabular-nums ${mutedCls}`}>{topic.postCount}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {upcomingEvents.length > 0 && (
            <section className={`rounded-2xl p-4 space-y-2.5 ${cardCls}`}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider">Upcoming Events</h3>
                <button type="button" onClick={() => onNavigate('/social/events')} className="text-[11px] underline cursor-pointer">
                  All
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {upcomingEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('/social/events')}
                    className="w-full text-left space-y-0.5 cursor-pointer hover:opacity-85"
                  >
                    <p className="font-medium truncate">{ev.title}</p>
                    <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                      {new Date(ev.startsAt).toLocaleDateString()} · {ev.goingCount} going
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      {/* Live Toast Alerts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-xs">
          {toasts.map((t) => (
            <div key={t.id} className={`rounded-xl px-4 py-3 text-xs shadow-lg flex items-center justify-between gap-3 ${cardCls}`}>
              <span className="truncate">{t.title}</span>
              <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification" className="cursor-pointer shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
