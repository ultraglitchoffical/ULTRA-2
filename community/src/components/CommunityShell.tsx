// Standalone Community 2.0 Application Shell (/community)
// Renders the full Community 2.0 platform across header, 3-column workspace, feeds,
// Communities, Collections, Events, Messaging 2.0, Calling, Notifications, Profiles, Settings, Mod & Admin.
// Intentionally excludes the legacy ULTRA+ Social release-announcement page.

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Bookmark,
  Calendar,
  Compass,
  FileEdit,
  Flame,
  Home,
  Layers,
  Lock,
  LogOut,
  MessageSquare,
  Moon,
  Phone,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sun,
  User,
  Users,
  X
} from 'lucide-react';
import { COMMUNITY_BRAND, mergeUniqueById } from '../../../src/config/communityBrand';
import { useSocial } from '../../../src/context/SocialContext';
import { socialApi } from '../../../src/services/socialApi';
import {
  SocialCommunity,
  SocialEvent,
  SocialFeedTab,
  SocialPost,
  SocialTrendingTopic
} from '../../../src/types/social';
import { SocialAdminAndModPanel } from '../../../src/components/social/SocialAdminAndModPanel';
import { SocialCallsView } from '../../../src/components/social/SocialCallsView';
import { SocialCollectionsView } from '../../../src/components/social/SocialCollectionsView';
import { SocialCommunitiesView } from '../../../src/components/social/SocialCommunitiesView';
import { SocialDiscoverView } from '../../../src/components/social/SocialDiscoverView';
import { SocialEventsView } from '../../../src/components/social/SocialEventsView';
import { SocialMessagesView } from '../../../src/components/social/SocialMessagesView';
import { SocialNotificationsView } from '../../../src/components/social/SocialNotificationsView';
import { SocialPostCard } from '../../../src/components/social/SocialPostCard';
import { SocialPostComposer } from '../../../src/components/social/SocialPostComposer';
import { SocialPrivacyCenter } from '../../../src/components/social/SocialPrivacyCenter';
import { SocialProfileView } from '../../../src/components/social/SocialProfileView';
import { SocialSetupCard } from '../../../src/components/social/SocialSetupCard';
import { SocialStoriesSection } from '../../../src/components/social/SocialStoriesSection';
import { useAuth } from '../context/CommunityAuthContext';
import { useTheme } from '../context/CommunityThemeContext';

type CommunityView =
  | 'feed'
  | 'post'
  | 'discover'
  | 'communities'
  | 'collections'
  | 'events'
  | 'messages'
  | 'calls'
  | 'notifications'
  | 'saved'
  | 'drafts'
  | 'profile'
  | 'privacy'
  | 'settings'
  | 'moderation'
  | 'admin';

function detectBasePath(): string {
  if (typeof window === 'undefined') return '';
  const path = window.location.pathname;
  if (path === '/community' || path.startsWith('/community/')) {
    return '/community';
  }
  return '';
}

function stripBasePath(pathname: string, basePath: string): string {
  if (basePath && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
    return pathname.slice(basePath.length) || '/';
  }
  return pathname || '/';
}

function parseRoute(rawPathname: string, basePath: string): { view: CommunityView; param?: string } {
  const stripped = stripBasePath(rawPathname, basePath);
  const clean = stripped.replace(/\/+$/, '') || '/';
  if (clean.startsWith('/profile/')) {
    return { view: 'profile', param: decodeURIComponent(clean.slice('/profile/'.length)) };
  }
  if (clean.startsWith('/post/')) {
    return { view: 'post', param: decodeURIComponent(clean.slice('/post/'.length)) };
  }
  if (clean.startsWith('/communities/')) {
    return { view: 'communities', param: decodeURIComponent(clean.slice('/communities/'.length)) };
  }
  if (clean.startsWith('/collections/')) {
    return { view: 'collections', param: decodeURIComponent(clean.slice('/collections/'.length)) };
  }
  const map: Record<string, CommunityView> = {
    '/': 'feed',
    '/feed': 'feed',
    '/discover': 'discover',
    '/explore': 'discover',
    '/communities': 'communities',
    '/collections': 'collections',
    '/events': 'events',
    '/messages': 'messages',
    '/calls': 'calls',
    '/notifications': 'notifications',
    '/saved': 'saved',
    '/drafts': 'drafts',
    '/privacy': 'privacy',
    '/settings': 'settings',
    '/moderation': 'moderation',
    '/admin': 'admin'
  };
  return { view: map[clean] || 'feed' };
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

export const CommunityShell: React.FC = () => {
  const { user, loading: authLoading, configured, signIn, signUp, signOut } = useAuth();
  const { themeMode, toggleTheme } = useTheme();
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
  const isLight = themeMode === 'white';

  const basePath = detectBasePath();
  const [route, setRoute] = useState<{ view: CommunityView; param?: string }>(() =>
    parseRoute(typeof window !== 'undefined' ? window.location.pathname : '/', basePath)
  );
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
  const [pendingMsgUser, setPendingMsgUser] = useState<string | null>(null);
  const [pendingCall, setPendingCall] = useState<{ userId: string; type: 'voice' | 'video' } | null>(null);
  const [headerSearch, setHeaderSearch] = useState('');

  // Sign-in form state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const navigate = useCallback(
    (path: string) => {
      if (path.startsWith('/watch-party')) {
        window.location.href = `${COMMUNITY_BRAND.parentPlatformOrigin}${path}`;
        return;
      }
      let target = path;
      if (target.startsWith('/social')) {
        target = target.slice('/social'.length) || '/';
      }
      if (!target.startsWith('/')) {
        target = `/${target}`;
      }
      const fullPath = basePath ? (target === '/' ? basePath : `${basePath}${target}`) : target;
      if (typeof window !== 'undefined') {
        window.history.pushState({}, '', fullPath);
      }
      setRoute(parseRoute(fullPath, basePath));
    },
    [basePath]
  );

  useEffect(() => {
    const onPopState = () => setRoute(parseRoute(window.location.pathname, basePath));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [basePath]);

  const canAccess = Boolean(status?.canAccessFullSocial);
  const isMod = status?.userRole === 'moderator' || status?.userRole === 'admin';
  const isAdmin = status?.userRole === 'admin';

  const loadFeed = useCallback(
    async (tab: string, cursor?: string | null) => {
      if (!user || !canAccess) return;
      if (cursor) {
        setLoadingMore(true);
      } else {
        setFeedLoading(true);
      }
      setFeedError(null);
      try {
        const res = await socialApi.getFeed({
          tab,
          hashtag: route.view === 'feed' && activeHashtag ? activeHashtag : undefined,
          limit: 20,
          before: cursor || undefined
        });
        setPosts((prev) => (cursor ? mergeUniqueById(prev, res.items) : res.items));
        setNextCursor(res.nextCursor);
      } catch (err: any) {
        setFeedError(err?.message || 'Unable to load feed.');
      } finally {
        setFeedLoading(false);
        setLoadingMore(false);
      }
    },
    [user, canAccess, route.view, activeHashtag]
  );

  useEffect(() => {
    if (!user || !canAccess || !profile) return;
    void Promise.all([
      socialApi.getCommunities({ joined: true }).then(setJoinedCommunities).catch(() => {}),
      socialApi.getTrendingTopics().then(setTrendingTopics).catch(() => {}),
      socialApi.getEvents({ upcoming: true }).then((ev) => setUpcomingEvents(ev.slice(0, 3))).catch(() => {})
    ]);
  }, [user, canAccess, profile]);

  useEffect(() => {
    if (route.view === 'feed' && user && canAccess) {
      void loadFeed(feedTab);
    } else if (route.view === 'saved' && user && canAccess) {
      void loadFeed('saved');
    } else if (route.view === 'drafts' && user && canAccess) {
      void loadFeed(draftsTab);
    } else if (route.view === 'post' && route.param) {
      setFeedLoading(true);
      setFeedError(null);
      socialApi
        .getPost(route.param)
        .then((p) => setSinglePost(p))
        .catch((err: any) => {
          setSinglePost(null);
          setFeedError(err?.message || 'Post not found or unavailable.');
        })
        .finally(() => setFeedLoading(false));
    }
  }, [route.view, route.param, feedTab, draftsTab, user, canAccess, loadFeed]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    setAuthMsg(null);
    try {
      if (authMode === 'signin') {
        await signIn(email, password);
      } else {
        const msg = await signUp(email, password, displayName);
        setAuthMsg(msg);
      }
    } catch (err: any) {
      setAuthErr(err?.message || 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('/discover');
  };

  const surfaceCls = isLight ? 'bg-neutral-50 text-black' : 'bg-[#06080D] text-white';
  const panelCls = isLight ? 'bg-white border-black/10 text-black' : 'bg-[#0C1018] border-white/10 text-white';
  const headerCls = isLight ? 'bg-white/95 border-black/10 text-black' : 'bg-[#06080D]/95 border-white/10 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const inputCls = isLight
    ? 'bg-neutral-50 border-black/15 text-black placeholder:text-black/45'
    : 'bg-[#131824] border-white/15 text-white placeholder:text-zinc-500';
  const primaryBtnCls = isLight
    ? 'bg-black text-white hover:bg-neutral-800'
    : 'bg-white text-black hover:bg-zinc-200';

  const navItems: {
    id: CommunityView;
    path: string;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    show: boolean;
  }[] = [
    { id: 'feed', path: '/', label: 'Home', icon: <Home className="w-4 h-4 shrink-0" />, show: true },
    { id: 'discover', path: '/discover', label: 'Explore', icon: <Compass className="w-4 h-4 shrink-0" />, show: true },
    { id: 'communities', path: '/communities', label: 'Communities', icon: <Users className="w-4 h-4 shrink-0" />, show: true },
    { id: 'collections', path: '/collections', label: 'Collections', icon: <Layers className="w-4 h-4 shrink-0" />, show: true },
    { id: 'events', path: '/events', label: 'Events', icon: <Calendar className="w-4 h-4 shrink-0" />, show: true },
    { id: 'messages', path: '/messages', label: 'Messages', icon: <MessageSquare className="w-4 h-4 shrink-0" />, badge: unreadMessages, show: true },
    { id: 'notifications', path: '/notifications', label: 'Alerts', icon: <Bell className="w-4 h-4 shrink-0" />, badge: unreadNotifications, show: true },
    { id: 'calls', path: '/calls', label: 'Calls', icon: <Phone className="w-4 h-4 shrink-0" />, show: Boolean(user && canAccess) },
    { id: 'saved', path: '/saved', label: 'Saved', icon: <Bookmark className="w-4 h-4 shrink-0" />, show: true },
    { id: 'drafts', path: '/drafts', label: 'Drafts', icon: <FileEdit className="w-4 h-4 shrink-0" />, show: Boolean(user && canAccess) },
    { id: 'profile', path: profile ? `/profile/${profile.handle}` : '/settings', label: 'Profile', icon: <User className="w-4 h-4 shrink-0" />, show: true },
    { id: 'privacy', path: '/privacy', label: 'Privacy', icon: <Shield className="w-4 h-4 shrink-0" />, show: Boolean(user && profile) },
    { id: 'settings', path: '/settings', label: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" />, show: true },
    { id: 'moderation', path: '/moderation', label: 'Moderation', icon: <ShieldAlert className="w-4 h-4 shrink-0" />, show: Boolean(user && isMod) },
    { id: 'admin', path: '/admin', label: 'Admin', icon: <Lock className="w-4 h-4 shrink-0" />, show: Boolean(user && isAdmin) }
  ];

  const visibleNav = navItems.filter((n) => n.show);
  const mobileNav = visibleNav.filter((n) => ['feed', 'discover', 'communities', 'messages', 'notifications'].includes(n.id));

  const renderSignInPanel = (headline = 'Sign in to Community') => (
    <section className={`rounded-2xl p-6 sm:p-7 border ${panelCls}`}>
      <div className="flex items-center gap-2.5 mb-2">
        <Users className="w-5 h-5" />
        <h1 className="text-lg font-bold tracking-tight">{authMode === 'signin' ? headline : 'Create your account'}</h1>
      </div>
      <p className={`text-xs leading-relaxed mb-5 ${mutedCls}`}>
        Use your existing Supabase account to access the live feed, Stories, communities, collections, events, messaging, and profile settings.
      </p>

      {!configured && (
        <div className={`rounded-xl p-3.5 mb-4 border text-xs ${isLight ? 'border-amber-500/40 bg-amber-500/10' : 'border-amber-400/30 bg-amber-400/10'}`}>
          <p className="font-semibold mb-0.5">Supabase client configuration required</p>
          <p className={mutedCls}>
            Set <code className="font-mono">VITE_SUPABASE_URL</code> and <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> (or serve via the main app&apos;s <code className="font-mono">/community</code> preview route) to sign in.
          </p>
        </div>
      )}

      <form onSubmit={handleAuthSubmit} className="space-y-3">
        {authMode === 'signup' && (
          <input
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Display name"
            className={`w-full rounded-xl px-3.5 py-2.5 text-sm border ${inputCls}`}
          />
        )}
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email address"
          autoComplete="email"
          className={`w-full rounded-xl px-3.5 py-2.5 text-sm border ${inputCls}`}
        />
        <input
          type="password"
          required
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
          className={`w-full rounded-xl px-3.5 py-2.5 text-sm border ${inputCls}`}
        />
        {authErr && <p className="text-xs text-rose-400">{authErr}</p>}
        {authMsg && <p className="text-xs text-emerald-400">{authMsg}</p>}
        <button
          type="submit"
          disabled={authBusy || !configured}
          className={`w-full min-h-[42px] rounded-xl text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
        >
          {authBusy ? 'Please wait...' : authMode === 'signin' ? 'Sign in' : 'Create account'}
        </button>
      </form>

      <div className="mt-4 flex items-center justify-between text-xs">
        <button
          type="button"
          onClick={() => {
            setAuthMode(authMode === 'signin' ? 'signup' : 'signin');
            setAuthErr(null);
            setAuthMsg(null);
          }}
          className={`underline cursor-pointer ${mutedCls}`}
        >
          {authMode === 'signin' ? 'Need an account? Sign up' : 'Already have an account? Sign in'}
        </button>
      </div>
    </section>
  );

  const renderRestrictedState = () => (
    <section className={`rounded-2xl p-6 border space-y-3 ${panelCls}`}>
      <div className="flex items-center gap-2">
        <Lock className="w-4 h-4" />
        <h1 className="text-base font-bold">Authorised access required for live feed</h1>
      </div>
      <p className={`text-xs leading-relaxed ${mutedCls}`}>
        Signed in as <span className="font-semibold">{user?.email}</span>. The backend release gate remains active (<code className="font-mono">launch_approved = false</code>), so the live Community 2.0 platform is currently restricted to authorised beta testers, moderators, and admins.
      </p>
      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            void refreshStatus();
            void refreshProfile();
          }}
          className={`inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recheck access</span>
        </button>
        <button
          type="button"
          onClick={() => void signOut()}
          className={`px-4 min-h-[38px] rounded-xl text-xs border cursor-pointer ${isLight ? 'border-black/15' : 'border-white/15'}`}
        >
          Sign out
        </button>
      </div>
    </section>
  );

  const renderMainContent = () => {
    if (setupError) {
      return (
        <section className={`rounded-2xl p-6 border space-y-3 ${panelCls}`}>
          <h1 className="text-base font-bold">Community API unavailable</h1>
          <p className={`text-xs ${mutedCls}`}>{setupError.message}</p>
          <button
            type="button"
            onClick={() => {
              void refreshStatus();
              void refreshProfile();
            }}
            className={`inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry connection</span>
          </button>
        </section>
      );
    }

    if (authLoading || loading) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label="Loading Community">
          <div className={`h-24 rounded-2xl border animate-pulse ${panelCls}`} />
          <div className={`h-40 rounded-2xl border animate-pulse ${panelCls}`} />
        </div>
      );
    }

    if (!user) return renderSignInPanel();
    if (!canAccess) return renderRestrictedState();

    if (!profile && route.view !== 'admin' && route.view !== 'moderation') {
      return <SocialSetupCard existingProfile={null} onSaved={(p) => { setProfile(p); void refreshProfile(); }} />;
    }

    switch (route.view) {
      case 'feed':
        return (
          <div className="space-y-4">
            <SocialStoriesSection currentUserId={user.id} serverNowIso={status?.serverNow} onNavigate={navigate} />
            <SocialPostComposer
              defaultVisibility={profile?.whoCanSeePosts}
              communities={joinedCommunities}
              quotedPost={quotedPost}
              onCancelQuote={() => setQuotedPost(null)}
              onCreated={(p) => {
                if (p.publicationStatus === 'published' || !p.publicationStatus) {
                  setPosts((prev) => mergeUniqueById([p], prev));
                }
                setQuotedPost(null);
              }}
            />

            <div className={`flex items-center justify-between gap-2 border-b ${isLight ? 'border-black/10' : 'border-white/10'}`}>
              <div className="flex items-center gap-4 overflow-x-auto text-xs">
                {FEED_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveHashtag(null);
                      setFeedTab(t.id);
                    }}
                    className={`pb-3 whitespace-nowrap cursor-pointer border-b-2 transition-colors ${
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
                onClick={() => void loadFeed(feedTab)}
                aria-label="Refresh feed"
                className={`inline-flex items-center gap-1.5 pb-3 text-xs shrink-0 cursor-pointer ${mutedCls} hover:opacity-100`}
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

            {feedError && (
              <div className={`rounded-2xl p-4 border border-rose-500/30 text-xs text-rose-400 flex items-center justify-between gap-3 ${panelCls}`}>
                <span>{feedError}</span>
                <button type="button" onClick={() => void loadFeed(feedTab)} className="underline cursor-pointer shrink-0">Retry</button>
              </div>
            )}

            {feedLoading ? (
              <div className="space-y-3" aria-busy="true" aria-label="Loading posts">
                {[1, 2, 3].map((i) => (
                  <div key={i} className={`h-36 rounded-2xl border animate-pulse ${panelCls}`} />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className={`rounded-2xl p-8 border text-center space-y-2 ${panelCls}`}>
                <p className="text-sm font-semibold">No posts in this feed yet</p>
                <p className={`text-xs ${mutedCls}`}>
                  Share a post above or explore other members and communities to build your feed.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post) => (
                  <SocialPostCard
                    key={post.id}
                    post={post}
                    currentUserId={user.id}
                    canModerate={isMod}
                    onNavigate={navigate}
                    onHashtagClick={(tag) => setActiveHashtag(tag)}
                    onQuote={(p) => {
                      setQuotedPost(p);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                    onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                  />
                ))}
                {nextCursor && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void loadFeed(feedTab, nextCursor)}
                    className={`w-full min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer disabled:opacity-50 ${panelCls}`}
                  >
                    {loadingMore ? 'Loading more posts...' : 'Load more posts'}
                  </button>
                )}
              </div>
            )}
          </div>
        );

      case 'communities':
        return (
          <SocialCommunitiesView
            currentUserId={user.id}
            canModerate={isMod}
            onNavigate={navigate}
            initialCommunityId={route.param}
          />
        );

      case 'collections':
        return (
          <SocialCollectionsView
            currentUserId={user.id}
            onNavigate={navigate}
            initialCollectionId={route.param}
          />
        );

      case 'events':
        return <SocialEventsView currentUserId={user.id} onNavigate={navigate} />;

      case 'post':
        return feedLoading ? (
          <div className={`h-44 rounded-2xl border animate-pulse ${panelCls}`} />
        ) : singlePost ? (
          <div className="space-y-3">
            <button type="button" onClick={() => navigate('/')} className={`text-xs underline cursor-pointer ${mutedCls}`}>
              Back to feed
            </button>
            <SocialPostCard
              post={singlePost}
              currentUserId={user.id}
              canModerate={isMod}
              onNavigate={navigate}
              onQuote={(p) => {
                setQuotedPost(p);
                navigate('/');
              }}
              onUpdated={setSinglePost}
              onDeleted={() => navigate('/')}
            />
          </div>
        ) : (
          <section className={`rounded-2xl p-6 border text-xs ${panelCls}`}>
            <p className="text-rose-400 mb-3">{feedError || 'Post not found.'}</p>
            <button type="button" onClick={() => navigate('/')} className="underline cursor-pointer">Back to feed</button>
          </section>
        );

      case 'discover':
        return (
          <SocialDiscoverView
            currentUserId={user.id}
            canModerate={isMod}
            onNavigate={navigate}
            initialQuery={headerSearch}
          />
        );

      case 'messages':
        return (
          <SocialMessagesView
            currentUserId={user.id}
            initialTargetUserId={pendingMsgUser}
            onStartCall={(uid, type) => {
              setPendingCall({ userId: uid, type });
              navigate('/calls');
            }}
            onNavigate={navigate}
          />
        );

      case 'calls':
        return (
          <SocialCallsView
            currentUserId={user.id}
            callingInfra={status?.callingInfra}
            initialCallee={pendingCall ? { userId: pendingCall.userId, callType: pendingCall.type } : null}
          />
        );

      case 'notifications':
        return <SocialNotificationsView />;

      case 'saved':
      case 'drafts':
        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h1 className="text-lg font-bold">
                {route.view === 'saved' ? 'Saved posts' : draftsTab === 'drafts' ? 'Drafts' : 'Scheduled posts'}
              </h1>
              {route.view === 'drafts' && (
                <div className="flex gap-2 text-xs">
                  {(['drafts', 'scheduled'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setDraftsTab(t)}
                      className={`px-3 py-1 rounded-lg capitalize cursor-pointer ${
                        draftsTab === t ? primaryBtnCls : 'border border-white/15'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {feedLoading ? (
              <div className={`h-32 rounded-2xl border animate-pulse ${panelCls}`} />
            ) : posts.length === 0 ? (
              <div className={`rounded-2xl p-8 border text-center text-xs ${panelCls} ${mutedCls}`}>
                {route.view === 'saved' ? 'No saved posts yet.' : `No ${draftsTab} posts yet.`}
              </div>
            ) : (
              posts.map((post) => (
                <SocialPostCard
                  key={post.id}
                  post={post}
                  currentUserId={user.id}
                  canModerate={isMod}
                  onNavigate={navigate}
                  onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                  onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                />
              ))
            )}
          </div>
        );

      case 'profile':
        return route.param ? (
          <SocialProfileView
            handle={route.param}
            currentUserId={user.id}
            canModerate={isMod}
            onNavigate={navigate}
            onStartMessage={(uid) => {
              setPendingMsgUser(uid);
              navigate('/messages');
            }}
            onStartCall={(uid, type) => {
              setPendingCall({ userId: uid, type });
              navigate('/calls');
            }}
            onQuotePost={(p) => {
              setQuotedPost(p);
              navigate('/');
            }}
          />
        ) : (
          <SocialSetupCard existingProfile={profile} onSaved={(p) => { setProfile(p); void refreshProfile(); }} />
        );

      case 'privacy':
        return profile ? <SocialPrivacyCenter profile={profile} onUpdated={(p) => setProfile(p)} /> : null;

      case 'settings':
        return (
          <div className="space-y-4">
            <SocialSetupCard existingProfile={profile} onSaved={(p) => { setProfile(p); void refreshProfile(); }} />
            <section className={`rounded-2xl p-5 border flex flex-wrap items-center justify-between gap-3 ${panelCls}`}>
              <div>
                <h2 className="text-sm font-semibold">Appearance</h2>
                <p className={`text-xs ${mutedCls}`}>Switch between dark and light themes.</p>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className={`inline-flex items-center gap-2 px-4 min-h-[38px] rounded-xl text-xs font-semibold border cursor-pointer ${
                  isLight ? 'border-black/15' : 'border-white/15'
                }`}
              >
                {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                <span>{isLight ? 'Dark mode' : 'Light mode'}</span>
              </button>
            </section>
          </div>
        );

      case 'moderation':
        return isMod ? (
          <SocialAdminAndModPanel mode="moderation" />
        ) : (
          <section className={`rounded-2xl p-6 border text-xs text-rose-400 ${panelCls}`}>Moderator access required.</section>
        );

      case 'admin':
        return isAdmin ? (
          <SocialAdminAndModPanel mode="admin" onConfigChanged={() => void refreshStatus()} />
        ) : (
          <section className={`rounded-2xl p-6 border text-xs text-rose-400 ${panelCls}`}>Admin access required.</section>
        );
    }
  };

  return (
    <div className={`min-h-screen flex flex-col ${surfaceCls}`}>
      {/* Sticky Community Top Header */}
      <header className={`sticky top-0 z-30 h-14 border-b backdrop-blur-md px-4 flex items-center justify-between gap-4 ${headerCls}`}>
        <button
          type="button"
          onClick={() => {
            setActiveHashtag(null);
            navigate('/');
          }}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer"
        >
          <Users className="w-5 h-5" />
          <span className="text-sm font-bold tracking-tight">{COMMUNITY_BRAND.shortName}</span>
        </button>

        <form onSubmit={handleHeaderSearchSubmit} className="hidden sm:flex flex-1 max-w-md relative">
          <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedCls}`} />
          <input
            value={headerSearch}
            onChange={(e) => setHeaderSearch(e.target.value)}
            placeholder="Search people, #tags, communities, events..."
            aria-label="Search Community"
            className={`w-full rounded-xl pl-9 pr-3 py-1.5 text-xs border ${inputCls}`}
          />
        </form>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className={`p-2 rounded-xl cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
          >
            {isLight ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          </button>

          {user && (
            <button
              type="button"
              onClick={() => navigate('/notifications')}
              aria-label="Notifications"
              className={`relative p-2 rounded-xl cursor-pointer ${isLight ? 'hover:bg-black/5' : 'hover:bg-white/10'}`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>
          )}

          {user ? (
            <button
              type="button"
              onClick={() => navigate(profile ? `/profile/${profile.handle}` : '/settings')}
              className={`inline-flex items-center gap-2 pl-1 pr-2.5 py-1 rounded-full border text-xs cursor-pointer ${
                isLight ? 'border-black/15 hover:bg-black/5' : 'border-white/15 hover:bg-white/10'
              }`}
            >
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold overflow-hidden ${isLight ? 'bg-black/10' : 'bg-white/15'}`}>
                {profile?.avatarUrl ? (
                  <img src={profile.avatarUrl} alt={profile.displayName} className="w-full h-full object-cover" />
                ) : (
                  (profile?.displayName || user.name || user.email).slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="hidden sm:inline max-w-[120px] truncate font-medium">
                {profile ? `@${profile.handle}` : user.name}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`px-3.5 min-h-[34px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Main 3-Column App Layout */}
      <div className="flex-1 w-full max-w-[1340px] mx-auto flex">
        {/* Desktop / Tablet Left Navigation */}
        <aside className={`hidden md:flex md:flex-col md:w-16 lg:w-56 shrink-0 border-r sticky top-14 h-[calc(100vh-3.5rem)] p-3 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
          <nav className="flex-1 space-y-1 overflow-y-auto" aria-label="Community navigation">
            {visibleNav.map((item) => {
              const active = route.view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'feed') setActiveHashtag(null);
                    navigate(item.path);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-3 min-h-[40px] rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? isLight
                        ? 'bg-black text-white'
                        : 'bg-white text-black'
                      : isLight
                      ? 'hover:bg-black/5 text-black/80'
                      : 'hover:bg-white/10 text-zinc-300'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    {item.icon}
                    <span className="hidden lg:inline truncate">{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="hidden lg:inline text-[10px] font-bold tabular-nums">{item.badge}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {user && (
            <button
              type="button"
              onClick={() => void signOut()}
              className={`mt-2 flex items-center gap-3 px-3 min-h-[38px] rounded-xl text-xs cursor-pointer ${
                isLight ? 'hover:bg-black/5 text-black/75' : 'hover:bg-white/10 text-zinc-300'
              }`}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden lg:inline">Sign out</span>
            </button>
          )}
        </aside>

        {/* Central Feed / Active View */}
        <main className="flex-1 min-w-0 px-4 py-5 pb-24 md:pb-12">
          <div className="max-w-2xl mx-auto">{renderMainContent()}</div>
        </main>

        {/* Right Utility Rail (Desktop XL) */}
        <aside className="hidden xl:block w-72 shrink-0 px-4 py-5 space-y-4">
          {user && profile && (
            <section className={`rounded-2xl p-4 border space-y-2 ${panelCls}`}>
              <button
                type="button"
                onClick={() => navigate(`/profile/${profile.handle}`)}
                className="flex items-center gap-3 text-left w-full cursor-pointer"
              >
                <div className={`w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-sm font-bold border overflow-hidden ${isLight ? 'bg-black/5 border-black/10' : 'bg-white/10 border-white/15'}`}>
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
              <div className={`grid grid-cols-3 gap-2 pt-2 border-t text-center text-xs tabular-nums ${isLight ? 'border-black/10' : 'border-white/10'}`}>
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
            <section className={`rounded-2xl p-4 border space-y-2 text-xs ${panelCls}`}>
              <h2 className="font-semibold flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>Trending Topics</span>
              </h2>
              <div className="space-y-1">
                {trendingTopics.slice(0, 5).map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => {
                      setActiveHashtag(t.tag);
                      navigate('/');
                    }}
                    className="w-full text-left flex items-center justify-between py-1 hover:underline cursor-pointer"
                  >
                    <span>#{t.tag}</span>
                    <span className={`tabular-nums ${mutedCls}`}>{t.postCount}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {upcomingEvents.length > 0 && (
            <section className={`rounded-2xl p-4 border space-y-2 text-xs ${panelCls}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Upcoming Events</h2>
                <button type="button" onClick={() => navigate('/events')} className="underline text-[11px] cursor-pointer">
                  View all
                </button>
              </div>
              {upcomingEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => navigate('/events')}
                  className="w-full text-left space-y-0.5 cursor-pointer hover:opacity-85"
                >
                  <p className="font-medium truncate">{ev.title}</p>
                  <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                    {new Date(ev.startsAt).toLocaleDateString()} · {ev.goingCount} going
                  </p>
                </button>
              ))}
            </section>
          )}

          <section className={`rounded-2xl p-4 border space-y-2 text-xs ${panelCls}`}>
            <h2 className="font-semibold">Quick links</h2>
            <div className="grid grid-cols-2 gap-1.5">
              <button type="button" onClick={() => navigate('/communities')} className={`px-2.5 py-2 rounded-lg text-left border cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/[0.06]'}`}>Communities</button>
              <button type="button" onClick={() => navigate('/collections')} className={`px-2.5 py-2 rounded-lg text-left border cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/[0.06]'}`}>Collections</button>
              <button type="button" onClick={() => navigate('/events')} className={`px-2.5 py-2 rounded-lg text-left border cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/[0.06]'}`}>Events</button>
              <button type="button" onClick={() => navigate('/messages')} className={`px-2.5 py-2 rounded-lg text-left border cursor-pointer ${isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/[0.06]'}`}>Messages</button>
            </div>
          </section>
        </aside>
      </div>

      {/* Live Toast Alerts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-16 md:bottom-4 right-4 z-50 space-y-2 max-w-xs">
          {toasts.map((t) => (
            <div key={t.id} className={`rounded-xl border px-4 py-3 text-xs shadow-lg flex items-center justify-between gap-3 ${panelCls}`}>
              <span className="truncate">{t.title}</span>
              <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification" className="cursor-pointer shrink-0">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 border-t flex items-center justify-around px-2 py-1.5 ${panelCls}`}
      >
        {mobileNav.map((item) => {
          const active = route.view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              className={`relative flex flex-col items-center gap-0.5 px-3 py-1.5 min-h-[44px] justify-center rounded-lg text-[10px] cursor-pointer ${
                active ? (isLight ? 'font-bold text-black' : 'font-bold text-white') : mutedCls
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-rose-500" />
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
};
