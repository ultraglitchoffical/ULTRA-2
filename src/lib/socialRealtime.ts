// ULTRA+ Community 2.0 — Realtime Subscription & Typing Broadcast Layer
// Uses existing Supabase client when configured; degrades cleanly with zero errors otherwise.

import { isSupabaseConfigured, supabase } from './supabase';

export interface SocialRealtimeHandlers {
  userId: string;
  onNotification?: (payload: any) => void;
  onMessage?: (payload: any) => void;
  onCallSignal?: (payload: any) => void;
  onCallChange?: (payload: any) => void;
  onPostReaction?: (payload: any) => void;
  onMessageReaction?: (payload: any) => void;
}

export function subscribeUserSocialRealtime(handlers: SocialRealtimeHandlers): () => void {
  if (!isSupabaseConfigured || typeof (supabase as any)?.channel !== 'function') {
    return () => {};
  }

  const channelName = `social_user_rt:${handlers.userId}`;
  const channel = supabase.channel(channelName);

  if (handlers.onNotification) {
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'social_notifications',
        filter: `recipient_id=eq.${handlers.userId}`
      },
      (payload) => handlers.onNotification?.(payload.new)
    );
  }

  if (handlers.onMessage) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'social_messages'
      },
      (payload) => handlers.onMessage?.(payload)
    );
  }

  if (handlers.onCallSignal) {
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'social_call_signals',
        filter: `recipient_id=eq.${handlers.userId}`
      },
      (payload) => handlers.onCallSignal?.(payload.new)
    );
  }

  if (handlers.onCallChange) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'social_call_sessions'
      },
      (payload) => handlers.onCallChange?.(payload)
    );
  }

  if (handlers.onPostReaction) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'social_post_reactions'
      },
      (payload) => handlers.onPostReaction?.(payload)
    );
  }

  if (handlers.onMessageReaction) {
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'social_message_reactions'
      },
      (payload) => handlers.onMessageReaction?.(payload)
    );
  }

  channel.subscribe();

  return () => {
    try {
      if (typeof (supabase as any)?.removeChannel === 'function') {
        supabase.removeChannel(channel);
      }
    } catch {
      // Ignore cleanup errors on unmount
    }
  };
}

export function subscribeConversationTyping(
  conversationId: string,
  myUserId: string,
  onTyping: (data: { userId: string; handle: string; isTyping: boolean }) => void
): { sendTyping: (handle: string, isTyping: boolean) => void; unsubscribe: () => void } {
  if (!isSupabaseConfigured || typeof (supabase as any)?.channel !== 'function' || !conversationId) {
    return { sendTyping: () => {}, unsubscribe: () => {} };
  }

  const channel = supabase.channel(`social_typing:${conversationId}`, {
    config: { broadcast: { self: false } }
  });

  channel.on('broadcast', { event: 'typing' }, (msg) => {
    const payload = msg?.payload as { userId?: string; handle?: string; isTyping?: boolean } | undefined;
    if (!payload?.userId || payload.userId === myUserId) return;
    onTyping({
      userId: payload.userId,
      handle: payload.handle || 'member',
      isTyping: Boolean(payload.isTyping)
    });
  });

  channel.subscribe();

  return {
    sendTyping: (handle: string, isTyping: boolean) => {
      channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: myUserId, handle, isTyping }
      }).catch(() => {});
    },
    unsubscribe: () => {
      try {
        if (typeof (supabase as any)?.removeChannel === 'function') {
          supabase.removeChannel(channel);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
