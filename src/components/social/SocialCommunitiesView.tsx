// ULTRA+ Community 2.0 — Topic Communities, Fandom Hubs, RBAC Console & Invites

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Lock,
  Plus,
  Search,
  Shield,
  UserPlus,
  Users,
  X
} from 'lucide-react';
import {
  SOCIAL_COMMUNITY_CATEGORIES,
  SocialCommunity,
  SocialCommunityCategory,
  SocialCommunityInvite,
  SocialCommunityMember,
  SocialCommunityRole,
  SocialEvent,
  SocialPost
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';
import { SocialPostComposer } from './SocialPostComposer';
import { SocialPostCard } from './SocialPostCard';

interface SocialCommunitiesViewProps {
  currentUserId: string;
  canModerate?: boolean;
  onNavigate: (path: string) => void;
  initialCommunityId?: string | null;
}

export const SocialCommunitiesView: React.FC<SocialCommunitiesViewProps> = ({
  currentUserId,
  canModerate,
  onNavigate,
  initialCommunityId
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [communities, setCommunities] = useState<SocialCommunity[]>([]);
  const [invites, setInvites] = useState<SocialCommunityInvite[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [joinedOnly, setJoinedOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<SocialCommunityCategory>('movies');
  const [privacy, setPrivacy] = useState<'public' | 'private'>('public');
  const [rulesText, setRulesText] = useState('');
  const [saving, setSaving] = useState(false);

  // Detail state
  const [selected, setSelected] = useState<SocialCommunity | null>(null);
  const [detailTab, setDetailTab] = useState<'feed' | 'members' | 'events'>('feed');
  const [communityPosts, setCommunityPosts] = useState<SocialPost[]>([]);
  const [communityEvents, setCommunityEvents] = useState<SocialEvent[]>([]);
  const [members, setMembers] = useState<SocialCommunityMember[]>([]);
  const [pendingMembers, setPendingMembers] = useState<SocialCommunityMember[]>([]);
  const [bannedMembers, setBannedMembers] = useState<SocialCommunityMember[]>([]);
  const [inviteHandle, setInviteHandle] = useState('');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const [list, myInvites] = await Promise.all([
        socialApi.getCommunities({
          category: selectedCategory || undefined,
          q: search.trim() || undefined,
          joined: joinedOnly || undefined
        }),
        socialApi.getCommunityInvites().catch(() => [])
      ]);
      setCommunities(list);
      setInvites(myInvites);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load communities.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, search, joinedOnly]);

  const loadDetail = useCallback(async (idOrSlug: string) => {
    try {
      const comm = await socialApi.getCommunity(idOrSlug);
      setSelected(comm);
      const isStaff = comm.viewerRole === 'owner' || comm.viewerRole === 'admin' || comm.viewerRole === 'moderator';
      const [feedRes, eventsRes, activeM, pendingM, bannedM] = await Promise.all([
        socialApi.getFeed({ communityId: comm.id }),
        socialApi.getEvents({ communityId: comm.id }).catch(() => []),
        socialApi.getCommunityMembers(comm.id, 'active').catch(() => []),
        isStaff ? socialApi.getCommunityMembers(comm.id, 'pending').catch(() => []) : Promise.resolve([]),
        isStaff ? socialApi.getCommunityMembers(comm.id, 'banned').catch(() => []) : Promise.resolve([])
      ]);
      setCommunityPosts(feedRes.items);
      setCommunityEvents(eventsRes);
      setMembers(activeM);
      setPendingMembers(pendingM);
      setBannedMembers(bannedM);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to open community.');
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (initialCommunityId) {
      void loadDetail(initialCommunityId);
    }
  }, [initialCommunityId, loadDetail]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const rules = rulesText
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);
      const created = await socialApi.createCommunity({
        name: name.trim(),
        description: description.trim(),
        category,
        privacy,
        rules
      });
      setCreateOpen(false);
      setName('');
      setDescription('');
      setRulesText('');
      await loadList();
      await loadDetail(created.id);
    } catch (err: any) {
      setError(err?.message || 'Unable to create community.');
    } finally {
      setSaving(false);
    }
  };

  const handleJoinToggle = async (comm: SocialCommunity) => {
    try {
      if (comm.viewerStatus === 'active' || comm.viewerStatus === 'pending') {
        await socialApi.leaveCommunity(comm.id);
        setNotice(comm.viewerStatus === 'pending' ? 'Join request withdrawn.' : 'Left community.');
      } else {
        const res = await socialApi.joinCommunity(comm.id);
        setNotice(res.status === 'pending' ? 'Join request submitted for review.' : 'Joined community.');
      }
      await loadList();
      if (selected?.id === comm.id) await loadDetail(comm.id);
    } catch (err: any) {
      setError(err?.message || 'Unable to update community membership.');
    }
  };

  const handleRespondInvite = async (inviteId: string, decision: 'accept' | 'decline') => {
    try {
      await socialApi.respondCommunityInvite(inviteId, decision);
      setNotice(decision === 'accept' ? 'Joined community.' : 'Invite declined.');
      await loadList();
    } catch (err: any) {
      setError(err?.message || 'Unable to respond to invite.');
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !inviteHandle.trim()) return;
    try {
      const profile = await socialApi.getProfile(inviteHandle.replace(/^@/, '').trim());
      await socialApi.inviteToCommunity(selected.id, profile.userId);
      setInviteHandle('');
      setNotice(`Invited @${profile.handle}.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to send community invite.');
    }
  };

  const handleManageMember = async (
    targetUserId: string,
    action: { type: 'approve' | 'reject' | 'set_role' | 'ban' | 'unban'; role?: SocialCommunityRole; reason?: string }
  ) => {
    if (!selected) return;
    try {
      await socialApi.manageCommunityMember(selected.id, targetUserId, action);
      setNotice('Member status updated.');
      await loadDetail(selected.id);
    } catch (err: any) {
      setError(err?.message || 'Unable to update member.');
    }
  };

  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const inputCls = isLight
    ? 'rounded-xl px-3 py-2 text-xs border bg-neutral-50 border-black/15 text-black'
    : 'rounded-xl px-3 py-2 text-xs border bg-[#131824] border-white/15 text-white';
  const primaryBtnCls = isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200';

  if (selected) {
    const isStaff =
      selected.viewerRole === 'owner' ||
      selected.viewerRole === 'admin' ||
      selected.viewerRole === 'moderator';
    const isActiveMember = selected.viewerStatus === 'active';

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${mutedCls} hover:opacity-100`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to all communities</span>
        </button>

        <section className={`rounded-2xl overflow-hidden ${cardCls}`}>
          {selected.coverUrl && (
            <div className="h-36 w-full bg-zinc-900 overflow-hidden">
              <img src={selected.coverUrl} alt={selected.name} className="w-full h-full object-cover" />
            </div>
          )}
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {selected.privacy === 'private' && <Lock className="w-4 h-4 opacity-75" />}
                  <h2 className="text-xl font-bold tracking-tight">{selected.name}</h2>
                </div>
                <p className={`text-xs mt-1 tabular-nums ${mutedCls}`}>
                  {selected.category.replace(/_/g, ' ')} · {selected.privacy} · {selected.memberCount} members
                  {selected.viewerRole ? ` · Role: ${selected.viewerRole}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {selected.viewerRole !== 'owner' && (
                  <button
                    type="button"
                    onClick={() => void handleJoinToggle(selected)}
                    className={`px-4 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${
                      isActiveMember || selected.viewerStatus === 'pending'
                        ? isLight
                          ? 'border border-black/15 hover:bg-black/5'
                          : 'border border-white/15 hover:bg-white/10'
                        : primaryBtnCls
                    }`}
                  >
                    {selected.viewerStatus === 'active'
                      ? 'Leave'
                      : selected.viewerStatus === 'pending'
                      ? 'Requested'
                      : selected.privacy === 'private'
                      ? 'Request to Join'
                      : 'Join Community'}
                  </button>
                )}
              </div>
            </div>

            {selected.description && <p className="text-sm leading-relaxed">{selected.description}</p>}

            {selected.rules.length > 0 && (
              <div className={`rounded-xl p-3.5 border text-xs space-y-1 ${isLight ? 'border-black/10 bg-neutral-50' : 'border-white/10 bg-white/[0.02]'}`}>
                <p className="font-semibold uppercase tracking-wider text-[11px]">Community guidelines</p>
                <ol className={`list-decimal pl-4 space-y-0.5 ${mutedCls}`}>
                  {selected.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ol>
              </div>
            )}

            <div className={`flex items-center gap-5 border-t pt-3 text-xs ${isLight ? 'border-black/10' : 'border-white/10'}`}>
              {(['feed', 'members', 'events'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setDetailTab(t)}
                  className={`capitalize pb-1 border-b-2 cursor-pointer ${
                    detailTab === t
                      ? isLight
                        ? 'border-black font-semibold text-black'
                        : 'border-white font-semibold text-white'
                      : `border-transparent ${mutedCls}`
                  }`}
                >
                  {t}
                  {t === 'members' ? ` (${members.length})` : t === 'events' ? ` (${communityEvents.length})` : ''}
                </button>
              ))}
            </div>
          </div>
        </section>

        {error && <p className="text-xs text-rose-400">{error}</p>}
        {notice && <p className="text-xs text-emerald-400">{notice}</p>}

        {detailTab === 'feed' && (
          <div className="space-y-4">
            {isActiveMember && (
              <SocialPostComposer
                communities={[selected]}
                defaultCommunityId={selected.id}
                canPinCommunityPost={isStaff}
                onCreated={(p) => setCommunityPosts((prev) => [p, ...prev])}
              />
            )}
            {communityPosts.length === 0 ? (
              <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
                {selected.privacy === 'private' && !isActiveMember
                  ? 'Join this private community to see its discussions.'
                  : 'No posts inside this community yet.'}
              </div>
            ) : (
              communityPosts.map((post) => (
                <SocialPostCard
                  key={post.id}
                  post={post}
                  currentUserId={currentUserId}
                  canModerate={canModerate || isStaff}
                  onNavigate={onNavigate}
                  onUpdated={(u) => setCommunityPosts((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
                  onDeleted={(id) => setCommunityPosts((prev) => prev.filter((x) => x.id !== id))}
                />
              ))
            )}
          </div>
        )}

        {detailTab === 'members' && (
          <div className="space-y-4">
            {isActiveMember && (
              <form onSubmit={handleSendInvite} className={`rounded-2xl p-4 flex flex-wrap gap-2 ${cardCls}`}>
                <input
                  value={inviteHandle}
                  onChange={(e) => setInviteHandle(e.target.value)}
                  placeholder="Invite member by @handle..."
                  className={`flex-1 min-w-[200px] ${inputCls}`}
                />
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>Send Invite</span>
                </button>
              </form>
            )}

            {isStaff && pendingMembers.length > 0 && (
              <section className={`rounded-2xl p-5 space-y-3 ${cardCls}`}>
                <h3 className="text-xs font-semibold uppercase tracking-wider">Pending Join Requests ({pendingMembers.length})</h3>
                {pendingMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2 text-xs">
                    <span>
                      {m.profile.displayName} <span className={mutedCls}>@{m.profile.handle}</span>
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleManageMember(m.userId, { type: 'approve' })}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleManageMember(m.userId, { type: 'reject' })}
                        className="px-3 py-1.5 rounded-lg border border-white/15 cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            <section className={`rounded-2xl p-5 space-y-3 ${cardCls}`}>
              <h3 className="text-xs font-semibold uppercase tracking-wider">Active Members ({members.length})</h3>
              <div className="divide-y divide-white/10">
                {members.map((m) => (
                  <div key={m.userId} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/social/profile/${m.profile.handle}`)}
                      className="text-left cursor-pointer"
                    >
                      <span className="font-semibold">{m.profile.displayName}</span>{' '}
                      <span className={mutedCls}>@{m.profile.handle} · {m.role}</span>
                    </button>
                    {isStaff && m.userId !== currentUserId && m.role !== 'owner' && (
                      <div className="flex items-center gap-2">
                        {(selected.viewerRole === 'owner' || selected.viewerRole === 'admin') && (
                          <select
                            value={m.role}
                            onChange={(e) =>
                              void handleManageMember(m.userId, {
                                type: 'set_role',
                                role: e.target.value as SocialCommunityRole
                              })
                            }
                            aria-label="Member role"
                            className={inputCls}
                          >
                            <option value="member">member</option>
                            <option value="moderator">moderator</option>
                            <option value="admin">admin</option>
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleManageMember(m.userId, { type: 'ban', reason: 'Community moderation' })}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-500/40 text-rose-400 cursor-pointer"
                        >
                          Ban
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>

            {isStaff && bannedMembers.length > 0 && (
              <section className={`rounded-2xl p-5 space-y-2 ${cardCls}`}>
                <h3 className="text-xs font-semibold uppercase tracking-wider">Banned ({bannedMembers.length})</h3>
                {bannedMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between text-xs">
                    <span>@{m.profile.handle}</span>
                    <button
                      type="button"
                      onClick={() => void handleManageMember(m.userId, { type: 'unban' })}
                      className="underline cursor-pointer"
                    >
                      Unban
                    </button>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {detailTab === 'events' && (
          <div className="space-y-3">
            {communityEvents.length === 0 ? (
              <div className={`rounded-2xl p-6 text-center text-xs ${cardCls} ${mutedCls}`}>
                No events scheduled for this community yet. Visit Events to schedule a watch session or discussion.
              </div>
            ) : (
              communityEvents.map((ev) => (
                <div key={ev.id} className={`rounded-2xl p-4 space-y-2 ${cardCls}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">{ev.title}</p>
                    <span className={`text-[11px] tabular-nums ${mutedCls}`}>
                      {new Date(ev.startsAt).toLocaleString()}
                    </span>
                  </div>
                  {ev.description && <p className={`text-xs ${mutedCls}`}>{ev.description}</p>}
                  {ev.watchPartyRoomCode && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/watch-party/${encodeURIComponent(ev.watchPartyRoomCode!)}`)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
                    >
                      Join Watch Party Room
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header + Create Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Users className="w-4 h-4" />
            <span>Communities & Fandom Hubs</span>
          </h2>
          <p className={`text-xs mt-0.5 ${mutedCls}`}>
            Join curated genre discussions, anime clubs, and creator communities.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
        >
          <Plus className="w-4 h-4" />
          <span>Create Community</span>
        </button>
      </div>

      {/* Pending Invites */}
      {invites.length > 0 && (
        <section className={`rounded-2xl p-4 space-y-2.5 ${cardCls}`}>
          <p className="text-xs font-semibold uppercase tracking-wider">Community Invitations ({invites.length})</p>
          {invites.map((inv) => (
            <div key={inv.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                <strong>{inv.community.name}</strong> · invited by @{inv.inviter.handle}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleRespondInvite(inv.id, 'accept')}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${primaryBtnCls}`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleRespondInvite(inv.id, 'decline')}
                  className="px-3 py-1.5 rounded-lg border border-white/15 cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Search & Category Filters */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${mutedCls}`} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search communities..."
              className={`w-full pl-9 pr-3 min-h-[40px] ${inputCls}`}
            />
          </div>
          <button
            type="button"
            onClick={() => setJoinedOnly((v) => !v)}
            className={`px-3.5 min-h-[40px] rounded-xl text-xs font-medium border cursor-pointer ${
              joinedOnly
                ? primaryBtnCls
                : isLight
                ? 'border-black/15 hover:bg-black/5'
                : 'border-white/15 hover:bg-white/10'
            }`}
          >
            Joined only
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('')}
            className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap border cursor-pointer ${
              !selectedCategory
                ? primaryBtnCls
                : isLight
                ? 'border-black/10 hover:bg-black/5'
                : 'border-white/10 hover:bg-white/10'
            }`}
          >
            All Categories
          </button>
          {SOCIAL_COMMUNITY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-lg text-xs whitespace-nowrap border cursor-pointer ${
                selectedCategory === cat.id
                  ? primaryBtnCls
                  : isLight
                  ? 'border-black/10 hover:bg-black/5'
                  : 'border-white/10 hover:bg-white/10'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}
      {notice && <p className="text-xs text-emerald-400">{notice}</p>}

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={`h-32 rounded-2xl animate-pulse ${cardCls}`} />
          ))}
        </div>
      ) : communities.length === 0 ? (
        <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
          No communities match your filters yet. Create the first one to start a club.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3.5">
          {communities.map((comm) => (
            <div key={comm.id} className={`rounded-2xl p-4 flex flex-col justify-between gap-3 ${cardCls}`}>
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void loadDetail(comm.id)}
                    className="text-left text-sm font-bold hover:underline cursor-pointer"
                  >
                    {comm.name}
                  </button>
                  {comm.privacy === 'private' && <Shield className="w-3.5 h-3.5 opacity-60 shrink-0" />}
                </div>
                <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                  {comm.category.replace(/_/g, ' ')} · {comm.memberCount} members · {comm.privacy}
                </p>
                {comm.description && (
                  <p className={`text-xs line-clamp-2 ${mutedCls}`}>{comm.description}</p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => void loadDetail(comm.id)}
                  className="text-xs font-medium underline cursor-pointer"
                >
                  Open Hub
                </button>
                {comm.viewerRole !== 'owner' && (
                  <button
                    type="button"
                    onClick={() => void handleJoinToggle(comm)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      comm.viewerStatus === 'active' || comm.viewerStatus === 'pending'
                        ? 'border border-white/15'
                        : primaryBtnCls
                    }`}
                  >
                    {comm.viewerStatus === 'active'
                      ? 'Joined'
                      : comm.viewerStatus === 'pending'
                      ? 'Requested'
                      : 'Join'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Community Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create community"
        >
          <form
            onSubmit={handleCreate}
            className={`w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-4 ${cardCls}`}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Create Community</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={80}
                placeholder="Community name (e.g., Late Night Sci-Fi Club)"
                className={`w-full ${inputCls}`}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SocialCommunityCategory)}
                  aria-label="Category"
                  className={inputCls}
                >
                  {SOCIAL_COMMUNITY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  value={privacy}
                  onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')}
                  aria-label="Privacy"
                  className={inputCls}
                >
                  <option value="public">Public (anyone can join)</option>
                  <option value="private">Private (approval required)</option>
                </select>
              </div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="What is this community focused on?"
                className={`w-full ${inputCls}`}
              />
              <textarea
                value={rulesText}
                onChange={(e) => setRulesText(e.target.value)}
                rows={3}
                placeholder="Community rules (one rule per line)"
                className={`w-full ${inputCls}`}
              />
            </div>

            <button
              type="submit"
              disabled={saving || !name.trim()}
              className={`w-full min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
            >
              {saving ? 'Creating...' : 'Create Community'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
