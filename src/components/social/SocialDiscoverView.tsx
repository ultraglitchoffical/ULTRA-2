// ULTRA+ Community 2.0 — Unified Search & Discovery View
// Searches People, Posts, Communities, Collections, Events, and Hashtags without fabricating data.

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Flame, Layers, Search, Sparkles, Users } from 'lucide-react';
import {
  SocialCollection,
  SocialCommunity,
  SocialEvent,
  SocialPost,
  SocialProfileSummary,
  SocialTrendingTopic
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';
import { SocialPostCard } from './SocialPostCard';

interface SocialDiscoverViewProps {
  currentUserId?: string;
  canModerate?: boolean;
  onNavigate: (path: string) => void;
  initialQuery?: string;
}

export const SocialDiscoverView: React.FC<SocialDiscoverViewProps> = ({
  currentUserId,
  canModerate,
  onNavigate,
  initialQuery = ''
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<'all' | 'people' | 'posts' | 'communities' | 'collections' | 'events'>('all');
  const [people, setPeople] = useState<(SocialProfileSummary & { bio: string; isCreator?: boolean; creatorTagline?: string; viewerIsFollowing: boolean })[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [communities, setCommunities] = useState<SocialCommunity[]>([]);
  const [collections, setCollections] = useState<SocialCollection[]>([]);
  const [events, setEvents] = useState<SocialEvent[]>([]);
  const [trending, setTrending] = useState<SocialTrendingTopic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runSearch = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const res = await socialApi.discover(q.trim() || undefined);
      setPeople(res.people || []);
      setPosts(res.posts || []);
      setCommunities(res.communities || []);
      setCollections(res.collections || []);
      setEvents(res.events || []);
      setTrending(res.trendingTopics || []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load discovery.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runSearch(initialQuery);
  }, [initialQuery, runSearch]);

  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const primaryBtnCls = isLight ? 'bg-black text-white' : 'bg-white text-black';

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <Search className={`absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 ${mutedCls}`} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search members, @handles, #hashtags, communities, lists, events..."
            className={`w-full rounded-xl pl-10 pr-4 min-h-[44px] text-sm border ${
              isLight ? 'bg-white border-black/15 text-black' : 'bg-[#0C1018] border-white/15 text-white'
            }`}
          />
        </div>
        <button type="submit" className={`px-5 min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
          Search
        </button>
      </form>

      {/* Trending Hashtags from real posts */}
      {trending.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          {trending.map((t) => (
            <button
              key={t.tag}
              type="button"
              onClick={() => {
                setQuery(`#${t.tag}`);
                void runSearch(`#${t.tag}`);
              }}
              className={`px-3 py-1 rounded-lg text-xs whitespace-nowrap border cursor-pointer ${
                isLight ? 'border-black/10 hover:bg-black/5' : 'border-white/10 hover:bg-white/10'
              }`}
            >
              <span className="font-semibold">#{t.tag}</span>{' '}
              <span className={`tabular-nums ${mutedCls}`}>{t.postCount}</span>
            </button>
          ))}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'people', label: `People (${people.length})` },
            { id: 'posts', label: `Posts (${posts.length})` },
            { id: 'communities', label: `Communities (${communities.length})` },
            { id: 'collections', label: `Collections (${collections.length})` },
            { id: 'events', label: `Events (${events.length})` }
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap border cursor-pointer ${
              activeTab === t.id
                ? primaryBtnCls
                : isLight
                ? 'border-black/10 hover:bg-black/5'
                : 'border-white/10 hover:bg-white/10'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {loading ? (
        <p className={`text-xs ${mutedCls}`}>Searching...</p>
      ) : (
        <div className="space-y-5">
          {(activeTab === 'all' || activeTab === 'people') && (
            <section className={`rounded-2xl p-5 ${cardCls}`}>
              <h3 className="text-sm font-semibold mb-3">Members & Creators</h3>
              {people.length === 0 ? (
                <p className={`text-xs ${mutedCls}`}>No discoverable members matched.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {people.map((p) => (
                    <button
                      key={p.userId}
                      type="button"
                      onClick={() => onNavigate(`/social/profile/${p.handle}`)}
                      className={`p-3 rounded-xl border text-left cursor-pointer transition-colors ${
                        isLight ? 'border-black/10 hover:bg-black/[0.03]' : 'border-white/10 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold truncate">{p.displayName}</p>
                        {p.isCreator && <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                      </div>
                      <p className={`text-xs truncate ${mutedCls}`}>@{p.handle}</p>
                      {(p.creatorTagline || p.bio) && (
                        <p className={`text-xs line-clamp-2 mt-1 ${mutedCls}`}>{p.creatorTagline || p.bio}</p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'communities') && communities.length > 0 && (
            <section className={`rounded-2xl p-5 ${cardCls}`}>
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Users className="w-4 h-4" />
                <span>Communities</span>
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                {communities.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onNavigate('/social/communities')}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      isLight ? 'border-black/10 hover:bg-black/[0.03]' : 'border-white/10 hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-sm font-semibold truncate">{c.name}</p>
                    <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                      {c.category.replace(/_/g, ' ')} · {c.memberCount} members
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'collections') && collections.length > 0 && (
            <section className={`rounded-2xl p-5 ${cardCls}`}>
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                <span>Collections</span>
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                {collections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => onNavigate('/social/collections')}
                    className={`p-3 rounded-xl border text-left cursor-pointer ${
                      isLight ? 'border-black/10 hover:bg-black/[0.03]' : 'border-white/10 hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-sm font-semibold truncate">{col.title}</p>
                    <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                      @{col.owner.handle} · {col.itemCount} items
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'events') && events.length > 0 && (
            <section className={`rounded-2xl p-5 ${cardCls}`}>
              <h3 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                <span>Upcoming Events</span>
              </h3>
              <div className="space-y-2">
                {events.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onNavigate('/social/events')}
                    className={`w-full p-3 rounded-xl border text-left cursor-pointer ${
                      isLight ? 'border-black/10 hover:bg-black/[0.03]' : 'border-white/10 hover:bg-white/[0.04]'
                    }`}
                  >
                    <p className="text-sm font-semibold truncate">{ev.title}</p>
                    <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                      {new Date(ev.startsAt).toLocaleString()} · {ev.goingCount} going
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'posts') && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold px-1">Matching & Featured Posts</h3>
              {posts.length === 0 ? (
                <p className={`text-xs px-1 ${mutedCls}`}>No public posts matched.</p>
              ) : (
                posts.map((post) => (
                  <SocialPostCard
                    key={post.id}
                    post={post}
                    currentUserId={currentUserId}
                    canModerate={canModerate}
                    onNavigate={onNavigate}
                    onHashtagClick={(tag) => {
                      setQuery(`#${tag}`);
                      void runSearch(`#${tag}`);
                    }}
                    onUpdated={(u) => setPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                    onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
                  />
                ))
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
