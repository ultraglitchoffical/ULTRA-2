// ULTRA+ Social — Account-Scoped React Context (Community 2.0)
// Deliberately isolated from ULTRA+ private viewing history and tasting engines.

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { SOCIAL_DEFAULT_LAUNCH_UTC, SocialEffectiveStatus, SocialProfile } from '../types/social';
import { SocialApiError, SocialEmojiLibrary, socialApi } from '../services/socialApi';
import { subscribeUserSocialRealtime } from '../lib/socialRealtime';
import { useAuth } from './AuthContext';

const ANNOUNCEMENT_DISMISS_KEY = 'ultra_social_live_announcement_dismissed_v1';

export interface SocialRealtimeToast {
  id: string;
  title: string;
  type: string;
  createdAt: number;
}

interface SocialContextValue {
  status: SocialEffectiveStatus | null;
  profile: SocialProfile | null;
  loading: boolean;
  setupError: { code: string; message: string } | null;
  unreadNotifications: number;
  unreadMessages: number;
  realtimeVersion: number;
  toasts: SocialRealtimeToast[];
  dismissToast: (id: string) => void;
  emojiLibrary: SocialEmojiLibrary | null;
  refreshEmojiLibrary: () => Promise<void>;
  announcementDismissed: boolean;
  dismissAnnouncement: () => void;
  refreshStatus: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshUnreadCounts: () => Promise<void>;
  setProfile: (profile: SocialProfile | null) => void;
  plannedLaunchUtc: string;
}

const SocialContext = createContext<SocialContextValue | null>(null);

export const SocialProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [status, setStatus] = useState<SocialEffectiveStatus | null>(null);
  const [profile, setProfile] = useState<SocialProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupError, setSetupError] = useState<{ code: string; message: string } | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [realtimeVersion, setRealtimeVersion] = useState(0);
  const [toasts, setToasts] = useState<SocialRealtimeToast[]>([]);
  const [emojiLibrary, setEmojiLibrary] = useState<SocialEmojiLibrary | null>(null);
  const [announcementDismissed, setAnnouncementDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ANNOUNCEMENT_DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const dismissAnnouncement = useCallback(() => {
    setAnnouncementDismissed(true);
    try {
      localStorage.setItem(ANNOUNCEMENT_DISMISS_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((title: string, type = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, title, type, createdAt: Date.now() }, ...prev].slice(0, 3));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const refreshEmojiLibrary = useCallback(async () => {
    try {
      const lib = await socialApi.getCustomEmojiLibrary();
      setEmojiLibrary(lib);
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshUnreadCounts = useCallback(async () => {
    if (!user) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }
    try {
      const [notifs, convs] = await Promise.all([
        socialApi.getNotifications().catch(() => []),
        socialApi.getConversations().catch(() => [])
      ]);
      setUnreadNotifications(notifs.filter((n) => !n.readAt).length);
      let unreadMsgs = 0;
      for (const c of convs) unreadMsgs += c.unreadCount || 0;
      setUnreadMessages(unreadMsgs);
    } catch {
      // Non-blocking
    }
  }, [user]);

  const refreshStatus = useCallback(async () => {
    try {
      const next = await socialApi.getStatus();
      setStatus(next);
      setSetupError(null);
    } catch (err) {
      if (err instanceof SocialApiError && err.statusCode === 503) {
        setSetupError({ code: err.code, message: err.message });
      }
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) {
      setProfile(null);
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return;
    }
    try {
      const me = await socialApi.getMe();
      setStatus(me.status);
      setProfile(me.profile);
      setSetupError(null);
      if (me.status.canAccessFullSocial && me.profile) {
        await refreshUnreadCounts();
      }
    } catch (err) {
      if (err instanceof SocialApiError && err.statusCode === 503) {
        setSetupError({ code: err.code, message: err.message });
      }
      setProfile(null);
    }
  }, [user, refreshUnreadCounts]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await refreshStatus();
      if (user) {
        await refreshProfile();
      } else {
        setProfile(null);
        setUnreadNotifications(0);
        setUnreadMessages(0);
      }
      await refreshEmojiLibrary();
    })();
    return () => {
      active = false;
    };
  }, [user, refreshStatus, refreshProfile, refreshEmojiLibrary]);

  // Realtime live counters + notifications + DM updates
  useEffect(() => {
    if (!user?.id || !profile || !status?.canAccessFullSocial) return;
    const unsubscribe = subscribeUserSocialRealtime({
      userId: user.id,
      onNotification: (row) => {
        setUnreadNotifications((c) => c + 1);
        setRealtimeVersion((v) => v + 1);
        if (row?.summary) {
          pushToast(String(row.summary), String(row.type || 'notification'));
        }
      },
      onMessage: () => {
        setRealtimeVersion((v) => v + 1);
        refreshUnreadCounts();
      },
      onCallChange: () => {
        setRealtimeVersion((v) => v + 1);
      },
      onPostReaction: () => {
        setRealtimeVersion((v) => v + 1);
      },
      onMessageReaction: () => {
        setRealtimeVersion((v) => v + 1);
      }
    });
    return unsubscribe;
  }, [user?.id, profile, status?.canAccessFullSocial, pushToast, refreshUnreadCounts]);

  return (
    <SocialContext.Provider
      value={{
        status,
        profile,
        loading,
        setupError,
        unreadNotifications,
        unreadMessages,
        realtimeVersion,
        toasts,
        dismissToast,
        emojiLibrary,
        refreshEmojiLibrary,
        announcementDismissed,
        dismissAnnouncement,
        refreshStatus,
        refreshProfile,
        refreshUnreadCounts,
        setProfile,
        plannedLaunchUtc: status?.scheduledLaunchAt || SOCIAL_DEFAULT_LAUNCH_UTC
      }}
    >
      {children}
    </SocialContext.Provider>
  );
};

export function useSocial() {
  const ctx = useContext(SocialContext);
  if (!ctx) {
    throw new Error('useSocial must be used within SocialProvider.');
  }
  return ctx;
}
