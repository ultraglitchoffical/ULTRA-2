// ULTRA+ Community 2.0 — Privacy Center, Granular Notification Controls, Feed Preferences & Human Appeals

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Scale, Shield, SlidersHorizontal, X } from 'lucide-react';
import {
  SOCIAL_DEFAULT_NOTIFICATION_PREFS,
  SocialAudienceOption,
  SocialFeedPreferences,
  SocialFollowOption,
  SocialModerationAppeal,
  SocialNotificationPrefs,
  SocialProfile,
  SocialProfileSummary,
  SocialVisibility
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { useTheme } from '../../context/ThemeContext';

interface SocialPrivacyCenterProps {
  profile: SocialProfile;
  onUpdated: (profile: SocialProfile) => void;
}

export const SocialPrivacyCenter: React.FC<SocialPrivacyCenterProps> = ({ profile, onUpdated }) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [subTab, setSubTab] = useState<'privacy' | 'notifications' | 'feed' | 'safety' | 'appeals'>('privacy');

  const [isPrivate, setIsPrivate] = useState(profile.isPrivate);
  const [whoCanFollow, setWhoCanFollow] = useState<SocialFollowOption>(profile.whoCanFollow);
  const [whoCanMessage, setWhoCanMessage] = useState<SocialAudienceOption>(profile.whoCanMessage);
  const [whoCanCall, setWhoCanCall] = useState<SocialAudienceOption>(profile.whoCanCall);
  const [whoCanSeePosts, setWhoCanSeePosts] = useState<SocialVisibility>(profile.whoCanSeePosts);
  const [whoCanSeeStories, setWhoCanSeeStories] = useState<SocialVisibility>(profile.whoCanSeeStories);
  const [whoCanMention, setWhoCanMention] = useState<SocialAudienceOption>(profile.whoCanMention);
  const [whoCanFind, setWhoCanFind] = useState<SocialAudienceOption>(profile.whoCanFind);
  const [discoverable, setDiscoverable] = useState(profile.discoverable);
  const [hideActivityStatus, setHideActivityStatus] = useState(profile.hideActivityStatus);

  const [notifPrefs, setNotifPrefs] = useState<SocialNotificationPrefs>({
    ...SOCIAL_DEFAULT_NOTIFICATION_PREFS,
    ...(profile.notificationPrefs || {})
  });
  const [feedPrefs, setFeedPrefs] = useState<SocialFeedPreferences>({
    hideSpoilers: profile.feedPreferences?.hideSpoilers ?? false,
    defaultTab: profile.feedPreferences?.defaultTab || 'for_you',
    mutedTopics: profile.feedPreferences?.mutedTopics || []
  });

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [requests, setRequests] = useState<{ id: string; requester: SocialProfileSummary; createdAt: string }[]>([]);
  const [blocked, setBlocked] = useState<SocialProfileSummary[]>([]);
  const [muted, setMuted] = useState<SocialProfileSummary[]>([]);
  const [appeals, setAppeals] = useState<SocialModerationAppeal[]>([]);

  const [appealTargetType, setAppealTargetType] = useState<SocialModerationAppeal['targetType']>('account');
  const [appealTargetId, setAppealTargetId] = useState(profile.userId);
  const [appealReason, setAppealReason] = useState('');

  const loadLists = useCallback(async () => {
    try {
      const [reqs, blks, mts, myAppeals] = await Promise.all([
        socialApi.getFollowRequests(),
        socialApi.getBlocks(),
        socialApi.getMutes(),
        socialApi.getMyAppeals().catch(() => [])
      ]);
      setRequests(reqs);
      setBlocked(blks);
      setMuted(mts);
      setAppeals(myAppeals);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const updated = await socialApi.saveMe({
        isPrivate,
        whoCanFollow,
        whoCanMessage,
        whoCanCall,
        whoCanSeePosts,
        whoCanSeeStories,
        whoCanMention,
        whoCanFind,
        discoverable,
        hideActivityStatus,
        notificationPrefs: notifPrefs,
        feedPreferences: feedPrefs
      });
      onUpdated(updated);
      setSavedMsg('Settings saved.');
    } catch (err: any) {
      setError(err?.message || 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealReason.trim()) return;
    setError(null);
    setSavedMsg(null);
    try {
      await socialApi.submitAppeal({
        targetType: appealTargetType,
        targetId: appealTargetId.trim() || profile.userId,
        reason: appealReason.trim()
      });
      setAppealReason('');
      setSavedMsg('Appeal submitted for human moderation review.');
      await loadLists();
    } catch (err: any) {
      setError(err?.message || 'Unable to submit appeal.');
    }
  };

  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const selectCls = isLight
    ? 'rounded-xl px-3 py-2 text-xs border bg-neutral-50 border-black/15 text-black'
    : 'rounded-xl px-3 py-2 text-xs border bg-[#131824] border-white/15 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const primaryBtnCls = isLight ? 'bg-black text-white' : 'bg-white text-black';

  return (
    <div className="space-y-5">
      {/* Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'privacy', label: 'Privacy', icon: Shield },
            { id: 'notifications', label: 'Notification Rules', icon: Bell },
            { id: 'feed', label: 'Feed Tuning', icon: SlidersHorizontal },
            { id: 'safety', label: 'Requests & Blocks', icon: Shield },
            { id: 'appeals', label: `My Appeals (${appeals.length})`, icon: Scale }
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 min-h-[38px] rounded-xl text-xs whitespace-nowrap border cursor-pointer ${
                subTab === t.id
                  ? primaryBtnCls
                  : isLight
                  ? 'border-black/10 hover:bg-black/5'
                  : 'border-white/10 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {savedMsg && <p className="text-xs text-emerald-400">{savedMsg}</p>}
      {error && <p className="text-xs text-rose-400">{error}</p>}

      {subTab === 'privacy' && (
        <form onSubmit={handleSave} className={`rounded-2xl p-6 space-y-4 ${cardCls}`}>
          <h3 className="text-sm font-semibold">Privacy & Visibility Controls</h3>

          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1.5">
              <span className="font-semibold">Who can follow you</span>
              <select value={whoCanFollow} onChange={(e) => setWhoCanFollow(e.target.value as SocialFollowOption)} className={`w-full ${selectCls}`}>
                <option value="everyone">Everyone</option>
                <option value="approval_required">Approval required</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Who can message you</span>
              <select value={whoCanMessage} onChange={(e) => setWhoCanMessage(e.target.value as SocialAudienceOption)} className={`w-full ${selectCls}`}>
                <option value="everyone">Everyone</option>
                <option value="followers">People you follow</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Who can call you</span>
              <select value={whoCanCall} onChange={(e) => setWhoCanCall(e.target.value as SocialAudienceOption)} className={`w-full ${selectCls}`}>
                <option value="everyone">Everyone</option>
                <option value="followers">People you follow</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Default post visibility</span>
              <select value={whoCanSeePosts} onChange={(e) => setWhoCanSeePosts(e.target.value as SocialVisibility)} className={`w-full ${selectCls}`}>
                <option value="public">Public</option>
                <option value="followers">Followers</option>
                <option value="private">Private</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Default Story visibility</span>
              <select value={whoCanSeeStories} onChange={(e) => setWhoCanSeeStories(e.target.value as SocialVisibility)} className={`w-full ${selectCls}`}>
                <option value="public">Public</option>
                <option value="followers">Followers</option>
                <option value="private">Private</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Who can mention you</span>
              <select value={whoCanMention} onChange={(e) => setWhoCanMention(e.target.value as SocialAudienceOption)} className={`w-full ${selectCls}`}>
                <option value="everyone">Everyone</option>
                <option value="followers">People you follow</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>

            <label className="space-y-1.5">
              <span className="font-semibold">Who can find you in search</span>
              <select value={whoCanFind} onChange={(e) => setWhoCanFind(e.target.value as SocialAudienceOption)} className={`w-full ${selectCls}`}>
                <option value="everyone">Everyone</option>
                <option value="followers">People you follow</option>
                <option value="nobody">Nobody</option>
              </select>
            </label>
          </div>

          <div className="space-y-2 pt-2 text-xs">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="w-4 h-4 accent-white" />
              <span>Private account (require approval for new followers)</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" checked={discoverable} onChange={(e) => setDiscoverable(e.target.checked)} className="w-4 h-4 accent-white" />
              <span>Allow my account to appear in Search & Discover</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input type="checkbox" checked={hideActivityStatus} onChange={(e) => setHideActivityStatus(e.target.checked)} className="w-4 h-4 accent-white" />
              <span>Hide my online/activity indicators</span>
            </label>
          </div>

          <button type="submit" disabled={saving} className={`px-5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
            {saving ? 'Saving...' : 'Save Privacy Settings'}
          </button>
        </form>
      )}

      {subTab === 'notifications' && (
        <form onSubmit={handleSave} className={`rounded-2xl p-6 space-y-4 ${cardCls}`}>
          <h3 className="text-sm font-semibold">Granular Notification Preferences</h3>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            {(
              [
                ['likes', 'Post likes & reactions'],
                ['comments', 'Comments on my posts'],
                ['replies', 'Comment replies'],
                ['mentions', '@Mentions'],
                ['follows', 'New followers'],
                ['follow_requests', 'Follow requests'],
                ['story_reactions', 'Story reactions'],
                ['story_replies', 'Story replies'],
                ['messages', 'Direct & group messages'],
                ['calls', 'Incoming & missed calls'],
                ['communities', 'Community invites & join requests'],
                ['events', 'Event reminders & updates'],
                ['moderation', 'Human moderation & appeals updates']
              ] as [keyof SocialNotificationPrefs, string][]
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(notifPrefs[key])}
                  onChange={(e) => setNotifPrefs((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="w-4 h-4 accent-white"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <button type="submit" disabled={saving} className={`px-5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
            {saving ? 'Saving...' : 'Save Notification Rules'}
          </button>
        </form>
      )}

      {subTab === 'feed' && (
        <form onSubmit={handleSave} className={`rounded-2xl p-6 space-y-4 ${cardCls}`}>
          <h3 className="text-sm font-semibold">Feed Personalization & Spoiler Filters</h3>
          <div className="space-y-3 text-xs">
            <label className="block space-y-1.5">
              <span className="font-semibold">Default Feed Tab</span>
              <select
                value={feedPrefs.defaultTab}
                onChange={(e) => setFeedPrefs((prev) => ({ ...prev, defaultTab: e.target.value as any }))}
                className={`w-full max-w-xs ${selectCls}`}
              >
                <option value="for_you">For You</option>
                <option value="home">Home</option>
                <option value="following">Following</option>
                <option value="latest">Latest</option>
                <option value="trending">Trending</option>
              </select>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={feedPrefs.hideSpoilers}
                onChange={(e) => setFeedPrefs((prev) => ({ ...prev, hideSpoilers: e.target.checked }))}
                className="w-4 h-4 accent-white"
              />
              <span>Hide spoiler-flagged posts from my home feed automatically</span>
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold">Muted Topics / Hashtags ({feedPrefs.mutedTopics.length})</p>
            {feedPrefs.mutedTopics.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>You have no muted hashtags.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {feedPrefs.mutedTopics.map((topic) => (
                  <span key={topic} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-white/15 text-xs">
                    <span>#{topic}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setFeedPrefs((prev) => ({
                          ...prev,
                          mutedTopics: prev.mutedTopics.filter((t) => t !== topic)
                        }))
                      }
                      aria-label={`Unmute ${topic}`}
                      className="text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <button type="submit" disabled={saving} className={`px-5 min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
            {saving ? 'Saving...' : 'Save Feed Preferences'}
          </button>
        </form>
      )}

      {subTab === 'safety' && (
        <div className="grid md:grid-cols-3 gap-4">
          <section className={`rounded-2xl p-4 ${cardCls}`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider mb-3">Follow requests ({requests.length})</h4>
            {requests.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>None pending.</p>
            ) : (
              <div className="space-y-2">
                {requests.map((r) => (
                  <div key={r.id} className="text-xs flex items-center justify-between gap-2">
                    <span className="truncate">@{r.requester.handle}</span>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={async () => { await socialApi.respondFollowRequest(r.id, 'accept'); void loadLists(); }} className="underline cursor-pointer">Accept</button>
                      <button type="button" onClick={async () => { await socialApi.respondFollowRequest(r.id, 'reject'); void loadLists(); }} className={`underline cursor-pointer ${mutedCls}`}>Decline</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`rounded-2xl p-4 ${cardCls}`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider mb-3">Blocked ({blocked.length})</h4>
            {blocked.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>No blocked accounts.</p>
            ) : (
              <div className="space-y-2">
                {blocked.map((b) => (
                  <div key={b.userId} className="text-xs flex items-center justify-between gap-2">
                    <span className="truncate">@{b.handle}</span>
                    <button type="button" onClick={async () => { await socialApi.unblockUser(b.userId); void loadLists(); }} className="underline cursor-pointer">Unblock</button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className={`rounded-2xl p-4 ${cardCls}`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider mb-3">Muted ({muted.length})</h4>
            {muted.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>No muted accounts.</p>
            ) : (
              <div className="space-y-2">
                {muted.map((m) => (
                  <div key={m.userId} className="text-xs flex items-center justify-between gap-2">
                    <span className="truncate">@{m.handle}</span>
                    <button type="button" onClick={async () => { await socialApi.unmuteUser(m.userId); void loadLists(); }} className="underline cursor-pointer">Unmute</button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'appeals' && (
        <div className="space-y-4">
          <form onSubmit={handleSubmitAppeal} className={`rounded-2xl p-5 space-y-3 ${cardCls}`}>
            <h3 className="text-sm font-semibold">Submit Human Moderation Appeal</h3>
            <p className={`text-xs ${mutedCls}`}>
              All appeals are reviewed by human moderators. Explain the context clearly and reference the account, post, or community action.
            </p>
            <div className="grid sm:grid-cols-2 gap-2 text-xs">
              <select
                value={appealTargetType}
                onChange={(e) => setAppealTargetType(e.target.value as SocialModerationAppeal['targetType'])}
                aria-label="Appeal target type"
                className={selectCls}
              >
                <option value="account">Account Status</option>
                <option value="post">Post</option>
                <option value="comment">Comment</option>
                <option value="story">Story</option>
                <option value="community">Community</option>
                <option value="event">Event</option>
              </select>
              <input
                value={appealTargetId}
                onChange={(e) => setAppealTargetId(e.target.value)}
                placeholder="Target ID (defaults to your account)"
                className={selectCls}
              />
            </div>
            <textarea
              value={appealReason}
              onChange={(e) => setAppealReason(e.target.value)}
              rows={3}
              required
              maxLength={1000}
              placeholder="Explain why this moderation decision should be reconsidered..."
              className={`w-full ${selectCls}`}
            />
            <button type="submit" className={`px-5 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
              Submit Appeal
            </button>
          </form>

          <section className={`rounded-2xl p-5 space-y-2.5 ${cardCls}`}>
            <h4 className="text-xs font-semibold uppercase tracking-wider">Appeal History</h4>
            {appeals.length === 0 ? (
              <p className={`text-xs ${mutedCls}`}>No appeals submitted.</p>
            ) : (
              appeals.map((a) => (
                <div key={a.id} className="p-3 rounded-xl border border-white/10 text-xs space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold capitalize">{a.targetType} · {a.status}</span>
                    <span className={mutedCls}>{new Date(a.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p>{a.reason}</p>
                  {a.resolutionNote && <p className="text-emerald-400">Resolution: {a.resolutionNote}</p>}
                </div>
              ))
            )}
          </section>
        </div>
      )}
    </div>
  );
};
