// ULTRA+ Community 2.0 — Messaging 2.0 (1:1 DMs, Group Chats, Typing, Replies, Attachments, Reactions, Search)
// Enforces backend membership checks, message requests, declined guards, read receipts, and blocks.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellOff,
  Check,
  ImagePlus,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Reply,
  Search,
  Send,
  SmilePlus,
  Trash2,
  Users,
  Video,
  X
} from 'lucide-react';
import {
  SocialConversation,
  SocialMessage,
  SocialMessageAttachment
} from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { subscribeConversationTyping } from '../../lib/socialRealtime';
import { useSocial } from '../../context/SocialContext';
import { useTheme } from '../../context/ThemeContext';
import { SocialEmojiPicker } from './SocialEmojiPicker';
import { SocialRichText } from './SocialRichText';

interface SocialMessagesViewProps {
  currentUserId: string;
  initialTargetUserId?: string | null;
  onStartCall?: (userId: string, callType: 'voice' | 'video') => void;
  onNavigate?: (path: string) => void;
}

export const SocialMessagesView: React.FC<SocialMessagesViewProps> = ({
  currentUserId,
  initialTargetUserId,
  onStartCall,
  onNavigate
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';
  const { profile, realtimeVersion, refreshUnreadCounts } = useSocial();

  const [conversations, setConversations] = useState<SocialConversation[]>([]);
  const [filterTab, setFilterTab] = useState<'all' | 'requests' | 'groups'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SocialMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<SocialMessage | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<SocialMessageAttachment[]>([]);
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [reactTargetId, setReactTargetId] = useState<string | null>(null);
  const [composerEmojiOpen, setComposerEmojiOpen] = useState(false);
  const [typingHandles, setTypingHandles] = useState<Record<string, string>>({});
  const [groupDrawerOpen, setGroupDrawerOpen] = useState(false);
  const [addMemberHandle, setAddMemberHandle] = useState('');

  // Global/thread search
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SocialMessage[]>([]);

  // Create group modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupHandles, setGroupHandles] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const typingRef = useRef<{ sendTyping: (handle: string, isTyping: boolean) => void } | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const list = await socialApi.getConversations();
      setConversations(list);
      setSelectedId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
      setError(null);
      void refreshUnreadCounts();
    } catch (err: any) {
      setError(err?.message || 'Unable to load conversations.');
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCounts]);

  useEffect(() => {
    void (async () => {
      if (initialTargetUserId && initialTargetUserId !== currentUserId) {
        try {
          const conv = await socialApi.startConversation(initialTargetUserId);
          setSelectedId(conv.id);
        } catch (err: any) {
          setError(err?.message || 'Unable to start conversation.');
        }
      }
      await loadConversations();
    })();
  }, [initialTargetUserId, currentUserId, loadConversations]);

  // Reload conversations & active messages on realtime updates
  useEffect(() => {
    if (realtimeVersion === 0) return;
    void loadConversations();
    if (selectedId) {
      void socialApi.getMessages(selectedId).then(setMessages).catch(() => {});
    }
  }, [realtimeVersion, selectedId, loadConversations]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    let active = true;
    const fetchMsgs = async () => {
      try {
        const list = await socialApi.getMessages(selectedId);
        if (active) setMessages(list);
      } catch (err: any) {
        if (active) setError(err?.message || 'Unable to load messages.');
      }
    };
    void fetchMsgs();
    const timer = setInterval(fetchMsgs, 8000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedId]);

  // Live typing indicator channel per conversation
  useEffect(() => {
    if (!selectedId) return;
    setTypingHandles({});
    const sub = subscribeConversationTyping(selectedId, currentUserId, ({ userId, handle, isTyping }) => {
      setTypingHandles((prev) => {
        const next = { ...prev };
        if (isTyping) {
          next[userId] = handle;
        } else {
          delete next[userId];
        }
        return next;
      });
    });
    typingRef.current = sub;
    return () => {
      sub.unsubscribe();
      typingRef.current = null;
    };
  }, [selectedId, currentUserId]);

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (profile?.handle && typingRef.current) {
      typingRef.current.sendTyping(profile.handle, value.trim().length > 0);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        typingRef.current?.sendTyping(profile.handle, false);
      }, 2200);
    }
  };

  const handleAttachmentUpload = async (file: File | null) => {
    if (!file) return;
    setUploadingAttachment(true);
    setError(null);
    try {
      const res = await socialApi.uploadFile('social-post-media', file);
      setPendingAttachments((prev) => [
        ...prev,
        {
          storagePath: res.storagePath,
          url: res.signedUrl,
          mimeType: res.mimeType,
          byteSize: res.byteSize
        }
      ]);
    } catch (err: any) {
      setError(err?.message || 'Attachment upload failed.');
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || (!draft.trim() && pendingAttachments.length === 0)) return;
    try {
      if (profile?.handle) typingRef.current?.sendTyping(profile.handle, false);
      const sent = await socialApi.sendMessage(selectedId, draft.trim(), {
        replyToMessageId: replyTo?.id ?? null,
        attachments: pendingAttachments
      });
      setMessages((prev) => [...prev, sent]);
      setDraft('');
      setReplyTo(null);
      setPendingAttachments([]);
      setComposerEmojiOpen(false);
      void loadConversations();
    } catch (err: any) {
      setError(err?.message || 'Unable to send message.');
    }
  };

  const handleRequestDecision = async (convId: string, decision: 'accept' | 'decline') => {
    try {
      await socialApi.respondMessageRequest(convId, decision);
      if (decision === 'decline' && selectedId === convId) setSelectedId(null);
      await loadConversations();
    } catch (err: any) {
      setError(err?.message || 'Unable to update message request.');
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitle.trim()) return;
    setCreatingGroup(true);
    setError(null);
    try {
      const handles = groupHandles
        .split(',')
        .map((h) => h.replace(/^@/, '').trim())
        .filter(Boolean);
      const memberIds: string[] = [];
      for (const h of handles) {
        const prof = await socialApi.getProfile(h);
        if (prof.userId !== currentUserId) memberIds.push(prof.userId);
      }
      const created = await socialApi.createGroupConversation({
        title: groupTitle.trim(),
        description: groupDescription.trim(),
        memberIds
      });
      setGroupModalOpen(false);
      setGroupTitle('');
      setGroupDescription('');
      setGroupHandles('');
      setSelectedId(created.id);
      await loadConversations();
    } catch (err: any) {
      setError(err?.message || 'Unable to create group chat.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleEditSave = async (messageId: string) => {
    if (!selectedId || !editBody.trim()) return;
    try {
      const updated = await socialApi.editMessage(selectedId, messageId, editBody.trim());
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
      setEditingId(null);
      setEditBody('');
    } catch (err: any) {
      setError(err?.message || 'Unable to edit message.');
    }
  };

  const handleDeleteMsg = async (messageId: string) => {
    if (!selectedId) return;
    try {
      await socialApi.deleteMessage(selectedId, messageId);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, moderationStatus: 'removed', body: '[Deleted]' } : m))
      );
    } catch (err: any) {
      setError(err?.message || 'Unable to delete message.');
    }
  };

  const handleReactMessage = async (
    messageId: string,
    reactionKey: string,
    isCustom = false,
    customEmojiUrl?: string | null
  ) => {
    if (!selectedId) return;
    try {
      const res = await socialApi.toggleMessageReaction(selectedId, messageId, {
        reactionKey,
        isCustom,
        customEmojiUrl
      });
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions } : m)));
      setReactTargetId(null);
    } catch (err: any) {
      setError(err?.message || 'Reaction failed.');
    }
  };

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    try {
      const res = await socialApi.searchMessages(searchQuery.trim(), selectedId || undefined);
      setSearchResults(res);
    } catch (err: any) {
      setError(err?.message || 'Message search failed.');
    }
  };

  const handleAddGroupMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !addMemberHandle.trim()) return;
    try {
      const prof = await socialApi.getProfile(addMemberHandle.replace(/^@/, '').trim());
      const updated = await socialApi.updateGroupConversation(selectedId, { addMemberId: prof.userId });
      setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setAddMemberHandle('');
    } catch (err: any) {
      setError(err?.message || 'Unable to add member.');
    }
  };

  const filteredConversations = useMemo(() => {
    if (filterTab === 'requests') return conversations.filter((c) => c.membershipStatus === 'request');
    if (filterTab === 'groups') return conversations.filter((c) => c.isGroup);
    return conversations;
  }, [conversations, filterTab]);

  const selected = conversations.find((c) => c.id === selectedId) || null;
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const inputCls = isLight
    ? 'rounded-xl px-3 py-2 text-xs border bg-neutral-50 border-black/15 text-black'
    : 'rounded-xl px-3 py-2 text-xs border bg-[#131824] border-white/15 text-white';
  const primaryBtnCls = isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200';
  const activeTyping = Object.values(typingHandles);

  return (
    <div className={`rounded-2xl overflow-hidden grid md:grid-cols-[300px_1fr] min-h-[560px] ${cardCls}`}>
      {/* Sidebar */}
      <aside className={`border-b md:border-b-0 md:border-r p-3 flex flex-col gap-2 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider">Messages</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setSearchOpen((s) => !s);
                setSearchResults([]);
              }}
              aria-label="Search messages"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              aria-label="New group chat"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 text-[11px]">
          {(['all', 'requests', 'groups'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterTab(t)}
              className={`py-1.5 rounded-lg capitalize font-medium cursor-pointer ${
                filterTab === t
                  ? primaryBtnCls
                  : isLight
                  ? 'hover:bg-black/5 text-black/70'
                  : 'hover:bg-white/10 text-zinc-400'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1">
          {loading ? (
            <p className={`text-xs px-2 py-2 ${mutedCls}`}>Loading conversations...</p>
          ) : filteredConversations.length === 0 ? (
            <p className={`text-xs px-2 py-2 ${mutedCls}`}>
              {filterTab === 'requests'
                ? 'No message requests.'
                : filterTab === 'groups'
                ? 'No group chats yet.'
                : 'No conversations yet. Visit a member profile or create a group chat.'}
            </p>
          ) : (
            filteredConversations.map((c) => {
              const title = c.isGroup ? c.title || 'Group chat' : c.peer.displayName;
              const sub = c.isGroup ? `${c.members?.length || 0} members` : `@${c.peer.handle}`;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setGroupDrawerOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                    selectedId === c.id
                      ? isLight
                        ? 'bg-black/10 font-semibold'
                        : 'bg-white/15 font-semibold'
                      : isLight
                      ? 'hover:bg-black/5'
                      : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs truncate flex items-center gap-1.5">
                      {c.isGroup && <Users className="w-3 h-3 opacity-70 shrink-0" />}
                      <span className="truncate">{title}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.muted && <BellOff className="w-3 h-3 opacity-60" />}
                      {c.unreadCount > 0 && (
                        <span className="text-[10px] font-bold tabular-nums">{c.unreadCount}</span>
                      )}
                    </div>
                  </div>
                  <p className={`text-[11px] truncate mt-0.5 ${mutedCls}`}>
                    {c.membershipStatus === 'request'
                      ? `Message request · ${sub}`
                      : c.lastMessagePreview || sub}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Conversation Pane */}
      <div className="flex flex-col min-w-0">
        {searchOpen && (
          <div className={`p-3 border-b space-y-2 ${isLight ? 'border-black/10 bg-neutral-50' : 'border-white/10 bg-white/[0.02]'}`}>
            <form onSubmit={handleRunSearch} className="flex gap-2">
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search message history..."
                className={`flex-1 ${inputCls}`}
              />
              <button type="submit" className={`px-3 rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}>
                Find
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </form>
            {searchResults.length > 0 && (
              <div className="max-h-36 overflow-y-auto space-y-1 text-xs">
                {searchResults.map((r) => (
                  <div key={r.id} className="p-2 rounded-lg bg-black/20 flex justify-between gap-2">
                    <span className="truncate">{r.body}</span>
                    <span className={`tabular-nums shrink-0 ${mutedCls}`}>
                      {new Date(r.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {!selected ? (
          <div className={`flex-1 flex items-center justify-center p-6 text-xs ${mutedCls}`}>
            Select a conversation or create a group chat to start messaging.
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <div className={`px-4 py-3 border-b flex flex-wrap items-center justify-between gap-2 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (!selected.isGroup && selected.peer?.handle && onNavigate) {
                      onNavigate(`/social/profile/${selected.peer.handle}`);
                    } else if (selected.isGroup) {
                      setGroupDrawerOpen((o) => !o);
                    }
                  }}
                  className="text-left cursor-pointer"
                >
                  <p className="text-sm font-semibold truncate">
                    {selected.isGroup ? selected.title : selected.peer.displayName}
                  </p>
                  <p className={`text-[11px] ${mutedCls}`}>
                    {selected.isGroup
                      ? `${selected.members?.length || 0} participants${selected.description ? ` · ${selected.description}` : ''}`
                      : `@${selected.peer.handle}`}
                  </p>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {selected.membershipStatus === 'request' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRequestDecision(selected.id, 'accept')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRequestDecision(selected.id, 'decline')}
                      className="px-3 py-1.5 rounded-lg text-xs border border-white/15 cursor-pointer"
                    >
                      Decline
                    </button>
                  </>
                ) : (
                  <>
                    {!selected.isGroup && onStartCall && (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartCall(selected.peer.userId, 'voice')}
                          aria-label="Start voice call"
                          className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(selected.peer.userId, 'video')}
                          aria-label="Start video call"
                          className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void socialApi
                          .muteConversation(selected.id, !selected.muted)
                          .then(() => loadConversations())
                      }
                      aria-label={selected.muted ? 'Unmute conversation' : 'Mute conversation'}
                      className={`p-2 rounded-lg hover:bg-white/10 cursor-pointer ${selected.muted ? 'text-amber-400' : ''}`}
                    >
                      <BellOff className="w-4 h-4" />
                    </button>
                    {selected.isGroup && (
                      <button
                        type="button"
                        onClick={() => setGroupDrawerOpen((o) => !o)}
                        aria-label="Group info"
                        className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Group Info / Manage Members Drawer */}
            {selected.isGroup && groupDrawerOpen && (
              <div className={`p-4 border-b space-y-3 text-xs ${isLight ? 'border-black/10 bg-neutral-50' : 'border-white/10 bg-white/[0.02]'}`}>
                <div className="flex items-center justify-between">
                  <p className="font-semibold uppercase tracking-wider">Group Participants ({selected.members?.length || 0})</p>
                  <button type="button" onClick={() => setGroupDrawerOpen(false)} className="underline cursor-pointer">
                    Close
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(selected.members || []).map((m) => (
                    <span key={m.userId} className="px-2.5 py-1 rounded-lg border border-white/15">
                      @{m.profile.handle} · {m.role}
                    </span>
                  ))}
                </div>
                {(selected.myRole === 'owner' || selected.myRole === 'admin') && (
                  <form onSubmit={handleAddGroupMember} className="flex gap-2">
                    <input
                      value={addMemberHandle}
                      onChange={(e) => setAddMemberHandle(e.target.value)}
                      placeholder="Add member by @handle"
                      className={`flex-1 ${inputCls}`}
                    />
                    <button type="submit" className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${primaryBtnCls}`}>
                      Add
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* Messages Timeline */}
            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[440px]">
              {messages.map((m) => {
                const mine = m.senderId === currentUserId;
                const removed = m.moderationStatus === 'removed';
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    {!mine && selected.isGroup && m.sender && (
                      <span className={`text-[10px] mb-0.5 px-1 ${mutedCls}`}>@{m.sender.handle}</span>
                    )}

                    <div className="group relative max-w-[85%] sm:max-w-[78%]">
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs space-y-1.5 ${
                          removed
                            ? 'border border-white/10 opacity-60 italic'
                            : mine
                            ? isLight
                              ? 'bg-black text-white'
                              : 'bg-white text-black'
                            : isLight
                            ? 'bg-black/[0.06] text-black'
                            : 'bg-white/[0.08] text-white'
                        }`}
                      >
                        {m.replyPreview && !removed && (
                          <div className={`px-2.5 py-1 rounded-lg text-[11px] border-l-2 ${mine ? 'bg-black/10 border-current' : 'bg-white/10 border-current'}`}>
                            <p className="font-semibold">@{m.replyPreview.senderHandle}</p>
                            <p className="truncate opacity-80">{m.replyPreview.body}</p>
                          </div>
                        )}

                        {m.attachments && m.attachments.length > 0 && !removed && (
                          <div className="space-y-1.5">
                            {m.attachments.map((att, idx) =>
                              att.mimeType.startsWith('video/') ? (
                                <video key={idx} src={att.url} controls className="max-h-56 rounded-xl w-full" />
                              ) : (
                                <img
                                  key={idx}
                                  src={att.url}
                                  alt={att.altText || 'Attachment'}
                                  className="max-h-56 rounded-xl object-contain"
                                />
                              )
                            )}
                          </div>
                        )}

                        {editingId === m.id ? (
                          <div className="flex gap-1.5">
                            <input
                              value={editBody}
                              onChange={(e) => setEditBody(e.target.value)}
                              className="flex-1 rounded-lg px-2 py-1 text-xs bg-zinc-900 text-white border border-white/20"
                            />
                            <button
                              type="button"
                              onClick={() => void handleEditSave(m.id)}
                              className="p-1.5 rounded-lg bg-emerald-600 text-white cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded-lg bg-zinc-700 text-white cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          m.body && (
                            <SocialRichText
                              text={m.body}
                              onNavigate={onNavigate}
                              className="text-xs leading-relaxed"
                            />
                          )
                        )}

                        <p className="text-[10px] opacity-65 tabular-nums">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          {m.isEdited ? ' · Edited' : ''}
                          {mine && !selected.isGroup ? (m.readAt ? ' · Read' : ' · Sent') : ''}
                        </p>
                      </div>

                      {/* Message Reactions Row */}
                      {m.reactions && m.reactions.length > 0 && !removed && (
                        <div className={`flex flex-wrap gap-1 mt-1 ${mine ? 'justify-end' : 'justify-start'}`}>
                          {m.reactions.map((rx) => (
                            <button
                              key={rx.reactionKey}
                              type="button"
                              onClick={() =>
                                void handleReactMessage(m.id, rx.reactionKey, rx.isCustom, rx.customEmojiUrl)
                              }
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] border cursor-pointer ${
                                rx.viewerReacted
                                  ? primaryBtnCls
                                  : isLight
                                  ? 'border-black/15'
                                  : 'border-white/15 bg-white/[0.04]'
                              }`}
                            >
                              {rx.isCustom && rx.customEmojiUrl ? (
                                <img src={rx.customEmojiUrl} alt={rx.reactionKey} className="w-3.5 h-3.5 object-contain" />
                              ) : (
                                <span>{rx.reactionKey}</span>
                              )}
                              <span className="tabular-nums">{rx.count}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Hover Quick Actions */}
                      {!removed && (
                        <div className={`flex items-center gap-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity ${mine ? 'justify-end' : 'justify-start'}`}>
                          <button
                            type="button"
                            onClick={() => setReplyTo(m)}
                            aria-label="Reply to message"
                            className="p-1 rounded hover:bg-white/10 cursor-pointer"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReactTargetId(reactTargetId === m.id ? null : m.id)}
                            aria-label="React to message"
                            className="p-1 rounded hover:bg-white/10 cursor-pointer"
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>
                          {mine && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(m.id);
                                  setEditBody(m.body);
                                }}
                                aria-label="Edit message"
                                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteMsg(m.id)}
                                aria-label="Delete message"
                                className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {reactTargetId === m.id && (
                        <div className="relative z-30 mt-1">
                          <SocialEmojiPicker
                            mode="reaction"
                            onSelect={(picked) =>
                              void handleReactMessage(m.id, picked.key, picked.isCustom, picked.customEmojiUrl)
                            }
                            onClose={() => setReactTargetId(null)}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {activeTyping.length > 0 && (
                <p className={`text-[11px] italic ${mutedCls}`}>
                  {activeTyping.map((h) => `@${h}`).join(', ')} typing...
                </p>
              )}
            </div>

            {selected.membershipStatus === 'request' && (
              <div className={`px-4 py-2 border-t text-[11px] ${mutedCls} ${isLight ? 'border-black/10' : 'border-white/10'}`}>
                Accept this message request to continue the conversation.
              </div>
            )}

            {/* Reply / Pending Attachment Bars */}
            {(replyTo || pendingAttachments.length > 0) && (
              <div className={`px-3 pt-2 border-t space-y-1.5 text-xs ${isLight ? 'border-black/10' : 'border-white/10'}`}>
                {replyTo && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04]">
                    <p className="truncate">
                      Replying to <strong>@{replyTo.sender?.handle || 'member'}</strong>: {replyTo.body}
                    </p>
                    <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {pendingAttachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {pendingAttachments.map((a, i) => (
                      <div key={i} className="relative">
                        <img src={a.url} alt="Attachment" className="w-12 h-12 rounded-lg object-cover border border-white/15" />
                        <button
                          type="button"
                          onClick={() => setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-black text-white flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Composer */}
            <form onSubmit={handleSend} className={`p-3 border-t space-y-2 ${isLight ? 'border-black/10' : 'border-white/10'}`}>
              {composerEmojiOpen && (
                <SocialEmojiPicker
                  mode="insert"
                  onSelect={(picked) => handleDraftChange(`${draft}${picked.insertText}`)}
                  onClose={() => setComposerEmojiOpen(false)}
                />
              )}
              <div className="flex items-center gap-2">
                <label className="p-2 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer shrink-0">
                  <ImagePlus className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                    className="sr-only"
                    onChange={(e) => void handleAttachmentUpload(e.target.files?.[0] || null)}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => setComposerEmojiOpen((o) => !o)}
                  aria-label="Insert emoji"
                  className="p-2 rounded-xl border border-white/15 hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <SmilePlus className="w-4 h-4" />
                </button>
                <input
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  maxLength={2000}
                  disabled={
                    selected.membershipStatus === 'declined' ||
                    selected.membershipStatus === 'left' ||
                    selected.membershipStatus === 'request'
                  }
                  placeholder={
                    uploadingAttachment
                      ? 'Uploading attachment...'
                      : selected.membershipStatus === 'request'
                      ? 'Accept request before replying...'
                      : selected.membershipStatus === 'declined' || selected.membershipStatus === 'left'
                      ? 'This conversation is closed.'
                      : 'Write a message...'
                  }
                  className={`flex-1 rounded-xl px-3.5 py-2 text-xs border disabled:opacity-50 ${
                    isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.03] border-white/15'
                  }`}
                />
                <button
                  type="submit"
                  disabled={
                    uploadingAttachment ||
                    selected.membershipStatus === 'declined' ||
                    selected.membershipStatus === 'left' ||
                    selected.membershipStatus === 'request'
                  }
                  aria-label="Send message"
                  className={`px-4 min-h-[40px] rounded-xl cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </form>
          </>
        )}
        {error && <p className="px-4 pb-3 text-xs text-rose-400">{error}</p>}
      </div>

      {/* Create Group Chat Modal */}
      {groupModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create group chat"
        >
          <form onSubmit={handleCreateGroup} className={`w-full max-w-md rounded-2xl p-5 space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">New Group Conversation</h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              required
              maxLength={80}
              placeholder="Group name (e.g., Sunday Movie Night)"
              className={`w-full ${inputCls}`}
            />
            <input
              value={groupDescription}
              onChange={(e) => setGroupDescription(e.target.value)}
              maxLength={240}
              placeholder="Short group topic (optional)"
              className={`w-full ${inputCls}`}
            />
            <input
              value={groupHandles}
              onChange={(e) => setGroupHandles(e.target.value)}
              placeholder="Member handles separated by comma (e.g., alex, sam)"
              className={`w-full ${inputCls}`}
            />
            <button
              type="submit"
              disabled={creatingGroup || !groupTitle.trim()}
              className={`w-full min-h-[42px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
            >
              {creatingGroup ? 'Creating...' : 'Create Group Chat'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
