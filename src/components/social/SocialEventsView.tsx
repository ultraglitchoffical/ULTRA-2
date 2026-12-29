// ULTRA+ Community 2.0 — Community Events, Watch Session Schedules & RSVPs
// Integrates cleanly with ULTRA+ Watch Party via structured room codes (never duplicates playback UI).

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Calendar, Plus, Radio, Trash2, Users, X } from 'lucide-react';
import {
  SocialCommunity,
  SocialEvent,
  SocialEventRsvpStatus,
  SocialEventType
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { COMMUNITY_BRAND } from '../../config/communityBrand';
import { useTheme } from '../../context/ThemeContext';

interface SocialEventsViewProps {
  currentUserId: string;
  onNavigate: (path: string) => void;
}

export const SocialEventsView: React.FC<SocialEventsViewProps> = ({ currentUserId, onNavigate }) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [events, setEvents] = useState<SocialEvent[]>([]);
  const [communities, setCommunities] = useState<SocialCommunity[]>([]);
  const [mineOnly, setMineOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<SocialEventType>('watch_session');
  const [privacy, setPrivacy] = useState<'public' | 'community' | 'followers'>('public');
  const [communityId, setCommunityId] = useState('');
  const [startsLocal, setStartsLocal] = useState('');
  const [watchPartyRoomCode, setWatchPartyRoomCode] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [evList, commList] = await Promise.all([
        socialApi.getEvents({ upcoming: true, mine: mineOnly || undefined }),
        socialApi.getCommunities({ joined: true }).catch(() => [])
      ]);
      setEvents(evList);
      setCommunities(commList);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load events.');
    } finally {
      setLoading(false);
    }
  }, [mineOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !startsLocal) return;
    setSaving(true);
    setError(null);
    try {
      const startsAt = new Date(startsLocal).toISOString();
      await socialApi.createEvent({
        title: title.trim(),
        description: description.trim(),
        eventType,
        privacy,
        communityId: communityId || null,
        startsAt,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        watchPartyRoomCode: watchPartyRoomCode.trim() || null
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setWatchPartyRoomCode('');
      setStartsLocal('');
      setNotice('Event published.');
      await load();
    } catch (err: any) {
      setError(err?.message || 'Unable to create event.');
    } finally {
      setSaving(false);
    }
  };

  const handleRsvp = async (ev: SocialEvent, status: SocialEventRsvpStatus) => {
    const nextStatus = ev.viewerRsvpStatus === status ? 'none' : status;
    try {
      const res = await socialApi.rsvpEvent(ev.id, nextStatus, ev.viewerReminderEnabled);
      setEvents((prev) =>
        prev.map((x) => {
          if (x.id !== ev.id) return x;
          let going = x.goingCount;
          let interested = x.interestedCount;
          if (x.viewerRsvpStatus === 'going') going = Math.max(0, going - 1);
          if (x.viewerRsvpStatus === 'interested') interested = Math.max(0, interested - 1);
          if (res.viewerRsvpStatus === 'going') going += 1;
          if (res.viewerRsvpStatus === 'interested') interested += 1;
          return {
            ...x,
            viewerRsvpStatus: res.viewerRsvpStatus,
            viewerReminderEnabled: res.viewerReminderEnabled,
            goingCount: going,
            interestedCount: interested
          };
        })
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to update RSVP.');
    }
  };

  const handleToggleReminder = async (ev: SocialEvent) => {
    if (!ev.viewerRsvpStatus) return;
    try {
      const res = await socialApi.rsvpEvent(ev.id, ev.viewerRsvpStatus, !ev.viewerReminderEnabled);
      setEvents((prev) =>
        prev.map((x) => (x.id === ev.id ? { ...x, viewerReminderEnabled: res.viewerReminderEnabled } : x))
      );
    } catch {
      // Non-blocking
    }
  };

  const handleCancel = async (eventId: string) => {
    try {
      await socialApi.cancelEvent(eventId);
      setEvents((prev) => prev.filter((x) => x.id !== eventId));
    } catch (err: any) {
      setError(err?.message || 'Unable to cancel event.');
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Calendar className="w-4 h-4" />
            <span>Community Events & Viewing Sessions</span>
          </h2>
          <p className={`text-xs mt-0.5 ${mutedCls}`}>
            Coordinate group Watch Party nights, Q&As, and episode premiere discussions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
        >
          <Plus className="w-4 h-4" />
          <span>Schedule Event</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMineOnly(false)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
            !mineOnly ? primaryBtnCls : isLight ? 'border-black/15' : 'border-white/15'
          }`}
        >
          All Upcoming
        </button>
        <button
          type="button"
          onClick={() => setMineOnly(true)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
            mineOnly ? primaryBtnCls : isLight ? 'border-black/15' : 'border-white/15'
          }`}
        >
          My Events & RSVPs
        </button>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}
      {notice && <p className="text-xs text-emerald-400">{notice}</p>}

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className={`h-32 rounded-2xl animate-pulse ${cardCls}`} />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
          No upcoming events scheduled yet. Host a viewing session or live episode chat to get started.
        </div>
      ) : (
        <div className="space-y-3.5">
          {events.map((ev) => (
            <article key={ev.id} className={`rounded-2xl p-4 sm:p-5 space-y-3 ${cardCls}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-[11px] font-semibold uppercase tracking-wider ${mutedCls}`}>
                    {ev.eventType.replace(/_/g, ' ')} · {ev.privacy}
                    {ev.community ? ` · ${ev.community.name}` : ''}
                  </p>
                  <h3 className="text-base font-bold mt-0.5">{ev.title}</h3>
                  <p className={`text-xs mt-1 tabular-nums ${mutedCls}`}>
                    {new Date(ev.startsAt).toLocaleString()} ({ev.timezone}) · Hosted by @{ev.host.handle}
                  </p>
                </div>

                {ev.hostId === currentUserId && (
                  <button
                    type="button"
                    onClick={() => void handleCancel(ev.id)}
                    aria-label="Cancel event"
                    className="p-2 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {ev.description && <p className="text-xs sm:text-sm leading-relaxed">{ev.description}</p>}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleRsvp(ev, 'going')}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      ev.viewerRsvpStatus === 'going'
                        ? primaryBtnCls
                        : isLight
                        ? 'border border-black/15'
                        : 'border border-white/15'
                    }`}
                  >
                    Going · <span className="tabular-nums">{ev.goingCount}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRsvp(ev, 'interested')}
                    className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                      ev.viewerRsvpStatus === 'interested'
                        ? primaryBtnCls
                        : isLight
                        ? 'border border-black/15'
                        : 'border-white/15'
                    }`}
                  >
                    Interested · <span className="tabular-nums">{ev.interestedCount}</span>
                  </button>
                  {ev.viewerRsvpStatus && (
                    <button
                      type="button"
                      onClick={() => void handleToggleReminder(ev)}
                      aria-label="Toggle event reminder"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                        ev.viewerReminderEnabled ? 'border-emerald-500/40 text-emerald-400' : 'border-white/15'
                      }`}
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>{ev.viewerReminderEnabled ? 'Reminder on' : 'Remind me'}</span>
                    </button>
                  )}
                </div>

                {ev.watchPartyRoomCode && (
                  <button
                    type="button"
                    onClick={() => {
                      if (COMMUNITY_BRAND.streamingAppUrl) {
                        window.location.href = `${COMMUNITY_BRAND.streamingAppUrl}/watch-party/${encodeURIComponent(ev.watchPartyRoomCode!)}`;
                      } else {
                        onNavigate(`/watch-party/${encodeURIComponent(ev.watchPartyRoomCode!)}`);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>Join Watch Party</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Schedule event"
        >
          <form onSubmit={handleCreate} className={`w-full max-w-lg rounded-2xl p-5 sm:p-6 space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Schedule Community Event</h3>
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
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                maxLength={120}
                placeholder="Event title (e.g., Season Finale Watch Party)"
                className={`w-full ${inputCls}`}
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as SocialEventType)}
                  aria-label="Event type"
                  className={inputCls}
                >
                  <option value="watch_session">Watch Session</option>
                  <option value="discussion">Discussion</option>
                  <option value="qa">Q&A</option>
                  <option value="community_meetup">Community Meetup</option>
                </select>
                <select
                  value={privacy}
                  onChange={(e) => setPrivacy(e.target.value as 'public' | 'community' | 'followers')}
                  aria-label="Event privacy"
                  className={inputCls}
                >
                  <option value="public">Public</option>
                  <option value="followers">Followers</option>
                  <option value="community">Community members</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="datetime-local"
                  required
                  value={startsLocal}
                  onChange={(e) => setStartsLocal(e.target.value)}
                  aria-label="Start date and time"
                  className={inputCls}
                />
                <select
                  value={communityId}
                  onChange={(e) => setCommunityId(e.target.value)}
                  aria-label="Optional community"
                  className={inputCls}
                >
                  <option value="">No specific community</option>
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                value={watchPartyRoomCode}
                onChange={(e) => setWatchPartyRoomCode(e.target.value.toUpperCase())}
                maxLength={24}
                placeholder="Optional Watch Party Room Code (links directly to ULTRA+ Watch Party)"
                className={`w-full font-mono ${inputCls}`}
              />
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={800}
                placeholder="Agenda, spoiler guidelines, or discussion topics..."
                className={`w-full ${inputCls}`}
              />
            </div>

            <button
              type="submit"
              disabled={saving || !title.trim() || !startsLocal}
              className={`w-full min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
            >
              {saving ? 'Scheduling...' : 'Publish Event'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
