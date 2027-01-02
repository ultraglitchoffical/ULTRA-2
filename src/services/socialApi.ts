// ULTRA+ Social — Typed Client API Service (Community 2.0)
// Sends verified Supabase session Bearer token when authenticated.
// Never falls back to fake/mock social data; surfaces honest server error codes.

import { supabase } from '../lib/supabase';
import { COMMUNITY_BRAND } from '../config/communityBrand';
import {
  SocialAuditLog,
  SocialBetaTester,
  SocialCallSession,
  SocialCallSignal,
  SocialCallType,
  SocialCollection,
  SocialComment,
  SocialCommunity,
  SocialCommunityInvite,
  SocialCommunityMember,
  SocialCommunityRole,
  SocialConversation,
  SocialCreatorAnalytics,
  SocialEffectiveStatus,
  SocialEvent,
  SocialEventRsvpStatus,
  SocialFeedbackSummary,
  SocialFeedbackVote,
  SocialFeedFeedbackType,
  SocialMessage,
  SocialModerationAction,
  SocialModerationAppeal,
  SocialNotification,
  SocialPost,
  SocialProfile,
  SocialProfileSummary,
  SocialReactionAggregate,
  SocialReleaseConfig,
  SocialReport,
  SocialReportStatus,
  SocialStory,
  SocialStoryHighlight,
  SocialStoryReaction,
  SocialTrendingTopic
} from '../types/social';

export type SocialUploadBucket =
  | 'social-avatars'
  | 'social-post-media'
  | 'social-story-media'
  | 'social-community-media';

export interface SocialCustomEmojiItem {
  id: string;
  packId: string;
  shortcode: string;
  name: string;
  assetUrl: string;
  mimeType: string;
  isAnimated: boolean;
}

export interface SocialEmojiPack {
  id: string;
  ownerId: string;
  ownerName?: string;
  name: string;
  description: string;
  thumbnailUrl: string | null;
  visibility: 'public' | 'private';
  status: string;
  packType: 'emoji' | 'sticker';
  installsCount: number;
  favoritesCount: number;
  isInstalled: boolean;
  isFavorited: boolean;
  emojis: SocialCustomEmojiItem[];
}

export interface SocialEmojiLibrary {
  available: boolean;
  myPacks: SocialEmojiPack[];
  installedPacks: SocialEmojiPack[];
  publicPacks: SocialEmojiPack[];
}

export interface SocialDiscoverResult {
  people: (SocialProfileSummary & {
    bio: string;
    interests?: string[];
    isCreator?: boolean;
    creatorTagline?: string;
    viewerIsFollowing: boolean;
  })[];
  posts: SocialPost[];
  communities?: SocialCommunity[];
  collections?: SocialCollection[];
  events?: SocialEvent[];
  trendingTopics?: SocialTrendingTopic[];
}

export class SocialApiError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function getAuthHeader(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (token) {
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // Proceed unauthenticated for public endpoints
  }
  return {};
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const authHeader = await getAuthHeader();
  const res = await fetch(`${COMMUNITY_BRAND.apiBaseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeader,
      ...(options.headers || {})
    }
  });

  let payload: any = null;
  try {
    payload = await res.json();
  } catch {
    throw new SocialApiError(res.status, 'INVALID_RESPONSE', 'Unexpected server response.');
  }

  if (!res.ok || !payload?.success) {
    throw new SocialApiError(
      res.status,
      payload?.error?.code || 'REQUEST_FAILED',
      payload?.error?.message || `Request failed (${res.status}).`
    );
  }

  return payload.data as T;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed reading file.'));
    reader.readAsDataURL(file);
  });
}

export const socialApi = {
  getHealth: () =>
    request<{ serviceRoleConfigured: boolean; schemaReady: boolean; supabaseUrl: string | null; detail: string }>('/health'),

  getStatus: () => request<SocialEffectiveStatus>('/status'),

  getFeedback: () => request<SocialFeedbackSummary>('/feedback'),
  submitFeedback: (vote: SocialFeedbackVote, comment?: string) =>
    request<SocialFeedbackSummary>('/feedback', {
      method: 'POST',
      body: JSON.stringify({ vote, comment })
    }),

  getMe: () => request<{ status: SocialEffectiveStatus; profile: SocialProfile | null }>('/me'),
  saveMe: (input: Partial<SocialProfile>) =>
    request<SocialProfile>('/me', { method: 'PUT', body: JSON.stringify(input) }),

  getProfile: (handle: string) => request<SocialProfile>(`/profiles/${encodeURIComponent(handle)}`),
  getProfileConnections: (handle: string, kind: 'followers' | 'following') =>
    request<(SocialProfileSummary & { bio: string; viewerIsFollowing: boolean })[]>(
      `/profiles/${encodeURIComponent(handle)}/connections?kind=${kind}`
    ),
  getCreatorAnalytics: () => request<SocialCreatorAnalytics>('/creator/analytics'),

  uploadMedia: (bucket: SocialUploadBucket, dataBase64: string, fileName: string) =>
    request<{ storagePath: string; mimeType: string; byteSize: number; signedUrl: string }>('/media/upload', {
      method: 'POST',
      body: JSON.stringify({ bucket, dataBase64, fileName })
    }),

  signUpload: (bucket: SocialUploadBucket, mimeType: string, byteSize: number, fileName: string) =>
    request<{ signedUrl: string; token?: string; path?: string; bucket: SocialUploadBucket; storagePath: string }>(
      '/media/sign-upload',
      {
        method: 'POST',
        body: JSON.stringify({ bucket, mimeType, byteSize, fileName })
      }
    ),

  uploadFile: async (bucket: SocialUploadBucket, file: File) => {
    const dataUrl = await readFileAsDataUrl(file);
    return socialApi.uploadMedia(bucket, dataUrl, file.name);
  },

  follow: (targetUserId: string) =>
    request<{ state: 'following' | 'requested' }>(`/follows/${encodeURIComponent(targetUserId)}`, { method: 'POST' }),
  unfollow: (targetUserId: string) =>
    request<{ unfollowed: boolean }>(`/follows/${encodeURIComponent(targetUserId)}`, { method: 'DELETE' }),
  removeFollower: (followerUserId: string) =>
    request<{ removed: boolean }>(`/followers/${encodeURIComponent(followerUserId)}`, { method: 'DELETE' }),

  getFollowRequests: () =>
    request<{ id: string; requester: SocialProfileSummary; createdAt: string }[]>('/follow-requests'),
  respondFollowRequest: (requestId: string, decision: 'accept' | 'reject') =>
    request<{ decision: string }>(`/follow-requests/${encodeURIComponent(requestId)}`, {
      method: 'POST',
      body: JSON.stringify({ decision })
    }),

  getBlocks: () => request<SocialProfileSummary[]>('/blocks'),
  blockUser: (targetUserId: string) =>
    request<{ blocked: boolean }>(`/blocks/${encodeURIComponent(targetUserId)}`, { method: 'POST' }),
  unblockUser: (targetUserId: string) =>
    request<{ blocked: boolean }>(`/blocks/${encodeURIComponent(targetUserId)}`, { method: 'DELETE' }),

  getMutes: () => request<SocialProfileSummary[]>('/mutes'),
  muteUser: (targetUserId: string) =>
    request<{ muted: boolean }>(`/mutes/${encodeURIComponent(targetUserId)}`, { method: 'POST' }),
  unmuteUser: (targetUserId: string) =>
    request<{ muted: boolean }>(`/mutes/${encodeURIComponent(targetUserId)}`, { method: 'DELETE' }),

  getFeed: (
    params: {
      tab?: string;
      handle?: string;
      communityId?: string;
      hashtag?: string;
      profileTab?: string;
      limit?: number;
      before?: string;
    } = {}
  ) => {
    const qs = new URLSearchParams();
    if (params.tab) qs.set('tab', params.tab);
    if (params.handle) qs.set('handle', params.handle);
    if (params.communityId) qs.set('communityId', params.communityId);
    if (params.hashtag) qs.set('hashtag', params.hashtag);
    if (params.profileTab) qs.set('profileTab', params.profileTab);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.before) qs.set('before', params.before);
    return request<{ items: SocialPost[]; nextCursor: string | null }>(`/feed?${qs.toString()}`);
  },
  submitFeedFeedback: (input: { postId?: string | null; topic?: string | null; feedbackType: SocialFeedFeedbackType }) =>
    request<{ recorded: boolean; feedbackType: SocialFeedFeedbackType; topic: string | null }>('/feed/feedback', {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  getTrendingTopics: () => request<SocialTrendingTopic[]>('/trending-topics'),

  getPost: (postId: string) => request<SocialPost>(`/posts/${encodeURIComponent(postId)}`),
  createPost: (input: Record<string, unknown>) =>
    request<SocialPost>('/posts', { method: 'POST', body: JSON.stringify(input) }),
  editPost: (postId: string, input: Record<string, unknown>) =>
    request<SocialPost>(`/posts/${encodeURIComponent(postId)}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deletePost: (postId: string) =>
    request<{ deleted: boolean }>(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' }),
  togglePostLike: (postId: string, liked: boolean) =>
    request<{ likeCount: number; viewerHasLiked: boolean }>(`/posts/${encodeURIComponent(postId)}/like`, {
      method: 'POST',
      body: JSON.stringify({ liked })
    }),
  togglePostReaction: (
    postId: string,
    input: { reactionKey: string; isCustom?: boolean; customEmojiUrl?: string | null }
  ) =>
    request<{ reactions: SocialReactionAggregate[]; active: boolean }>(
      `/posts/${encodeURIComponent(postId)}/react`,
      {
        method: 'POST',
        body: JSON.stringify(input)
      }
    ),
  togglePostRepost: (postId: string, reposted: boolean) =>
    request<{ repostCount: number; viewerHasReposted: boolean }>(`/posts/${encodeURIComponent(postId)}/repost`, {
      method: 'POST',
      body: JSON.stringify({ reposted })
    }),
  togglePostSave: (postId: string, saved: boolean) =>
    request<{ viewerHasSaved: boolean }>(`/posts/${encodeURIComponent(postId)}/save`, {
      method: 'POST',
      body: JSON.stringify({ saved })
    }),
  hidePost: (postId: string) =>
    request<{ hidden: boolean }>(`/posts/${encodeURIComponent(postId)}/hide`, { method: 'POST' }),
  votePoll: (postId: string, optionId: string) =>
    request<SocialPost>(`/posts/${encodeURIComponent(postId)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ optionId })
    }),

  getComments: (postId: string) => request<SocialComment[]>(`/posts/${encodeURIComponent(postId)}/comments`),
  addComment: (postId: string, body: string, parentCommentId?: string | null) =>
    request<SocialComment>(`/posts/${encodeURIComponent(postId)}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body, parentCommentId: parentCommentId ?? null })
    }),
  editComment: (commentId: string, body: string) =>
    request<SocialComment>(`/comments/${encodeURIComponent(commentId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ body })
    }),
  deleteComment: (commentId: string) =>
    request<{ deleted: boolean }>(`/comments/${encodeURIComponent(commentId)}`, { method: 'DELETE' }),
  toggleCommentLike: (commentId: string, liked: boolean) =>
    request<{ likeCount: number; viewerHasLiked: boolean }>(`/comments/${encodeURIComponent(commentId)}/like`, {
      method: 'POST',
      body: JSON.stringify({ liked })
    }),
  hideComment: (commentId: string) =>
    request<{ hidden: boolean }>(`/comments/${encodeURIComponent(commentId)}/hide`, { method: 'POST' }),

  getStories: (handle?: string) =>
    request<SocialStory[]>(handle ? `/stories?handle=${encodeURIComponent(handle)}` : '/stories'),
  createStory: (input: Record<string, unknown>) =>
    request<SocialStory>('/stories', { method: 'POST', body: JSON.stringify(input) }),
  viewStory: (storyId: string) => request<SocialStory>(`/stories/${encodeURIComponent(storyId)}`),
  getStoryViewers: (storyId: string) =>
    request<SocialProfileSummary[]>(`/stories/${encodeURIComponent(storyId)}/viewers`),
  deleteStory: (storyId: string) =>
    request<{ deleted: boolean }>(`/stories/${encodeURIComponent(storyId)}`, { method: 'DELETE' }),
  reactToStory: (storyId: string, reaction: SocialStoryReaction | null) =>
    request<{ viewerReaction: SocialStoryReaction | null }>(`/stories/${encodeURIComponent(storyId)}/react`, {
      method: 'POST',
      body: JSON.stringify({ reaction })
    }),
  replyToStory: (storyId: string, body: string) =>
    request<{ id: string }>(`/stories/${encodeURIComponent(storyId)}/reply`, {
      method: 'POST',
      body: JSON.stringify({ body })
    }),
  muteStory: (targetUserId: string, muted: boolean) =>
    request<{ muted: boolean }>(`/stories/mute/${encodeURIComponent(targetUserId)}`, {
      method: 'POST',
      body: JSON.stringify({ muted })
    }),

  getHighlights: (handle?: string) =>
    request<SocialStoryHighlight[]>(handle ? `/highlights?handle=${encodeURIComponent(handle)}` : '/highlights'),
  createHighlight: (input: { title: string; coverUrl?: string | null; storyId?: string }) =>
    request<SocialStoryHighlight>('/highlights', { method: 'POST', body: JSON.stringify(input) }),
  addHighlightItem: (highlightId: string, storyId: string) =>
    request<{ id: string }>(`/highlights/${encodeURIComponent(highlightId)}/items`, {
      method: 'POST',
      body: JSON.stringify({ storyId })
    }),
  removeHighlightItem: (highlightId: string, itemId: string) =>
    request<{ deleted: boolean }>(`/highlights/${encodeURIComponent(highlightId)}/items/${encodeURIComponent(itemId)}`, {
      method: 'DELETE'
    }),
  deleteHighlight: (highlightId: string) =>
    request<{ deleted: boolean }>(`/highlights/${encodeURIComponent(highlightId)}`, { method: 'DELETE' }),

  // Communities & Groups
  getCommunities: (params: { category?: string; q?: string; joined?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    if (params.joined) qs.set('joined', 'true');
    const qStr = qs.toString();
    return request<SocialCommunity[]>(qStr ? `/communities?${qStr}` : '/communities');
  },
  getCommunity: (idOrSlug: string) => request<SocialCommunity>(`/communities/${encodeURIComponent(idOrSlug)}`),
  createCommunity: (input: Record<string, unknown>) =>
    request<SocialCommunity>('/communities', { method: 'POST', body: JSON.stringify(input) }),
  updateCommunity: (communityId: string, input: Record<string, unknown>) =>
    request<SocialCommunity>(`/communities/${encodeURIComponent(communityId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),
  joinCommunity: (communityId: string) =>
    request<{ status: 'active' | 'pending'; role: SocialCommunityRole }>(
      `/communities/${encodeURIComponent(communityId)}/join`,
      { method: 'POST' }
    ),
  leaveCommunity: (communityId: string) =>
    request<{ left: boolean }>(`/communities/${encodeURIComponent(communityId)}/leave`, { method: 'POST' }),
  getCommunityMembers: (communityId: string, status: 'active' | 'pending' | 'banned' = 'active') =>
    request<SocialCommunityMember[]>(`/communities/${encodeURIComponent(communityId)}/members?status=${status}`),
  manageCommunityMember: (
    communityId: string,
    userId: string,
    action: { type: 'approve' | 'reject' | 'set_role' | 'ban' | 'unban'; role?: SocialCommunityRole; reason?: string }
  ) =>
    request<{ status?: string; role?: SocialCommunityRole }>(
      `/communities/${encodeURIComponent(communityId)}/members/${encodeURIComponent(userId)}`,
      { method: 'POST', body: JSON.stringify(action) }
    ),
  inviteToCommunity: (communityId: string, inviteeUserId: string) =>
    request<{ id: string }>(`/communities/${encodeURIComponent(communityId)}/invites`, {
      method: 'POST',
      body: JSON.stringify({ inviteeUserId })
    }),
  getCommunityInvites: () => request<SocialCommunityInvite[]>('/communities/invites'),
  respondCommunityInvite: (inviteId: string, decision: 'accept' | 'decline') =>
    request<{ decision: string }>(`/communities/invites/${encodeURIComponent(inviteId)}/respond`, {
      method: 'POST',
      body: JSON.stringify({ decision })
    }),

  // Collections & Collaborative Watchlists
  getCollections: (params: { handle?: string; mine?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.handle) qs.set('handle', params.handle);
    if (params.mine) qs.set('mine', 'true');
    const qStr = qs.toString();
    return request<SocialCollection[]>(qStr ? `/collections?${qStr}` : '/collections');
  },
  getCollection: (collectionId: string) => request<SocialCollection>(`/collections/${encodeURIComponent(collectionId)}`),
  createCollection: (input: Record<string, unknown>) =>
    request<SocialCollection>('/collections', { method: 'POST', body: JSON.stringify(input) }),
  updateCollection: (collectionId: string, input: Record<string, unknown>) =>
    request<SocialCollection>(`/collections/${encodeURIComponent(collectionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),
  deleteCollection: (collectionId: string) =>
    request<{ deleted: boolean }>(`/collections/${encodeURIComponent(collectionId)}`, { method: 'DELETE' }),
  addCollectionItem: (collectionId: string, input: Record<string, unknown>) =>
    request<SocialCollection>(`/collections/${encodeURIComponent(collectionId)}/items`, {
      method: 'POST',
      body: JSON.stringify(input)
    }),
  removeCollectionItem: (collectionId: string, itemId: string) =>
    request<SocialCollection>(
      `/collections/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(itemId)}`,
      { method: 'DELETE' }
    ),
  setCollectionCollaborator: (collectionId: string, userId: string, role: 'editor' | 'viewer' = 'editor') =>
    request<SocialCollection>(`/collections/${encodeURIComponent(collectionId)}/collaborators`, {
      method: 'POST',
      body: JSON.stringify({ userId, role })
    }),
  removeCollectionCollaborator: (collectionId: string, userId: string) =>
    request<SocialCollection>(
      `/collections/${encodeURIComponent(collectionId)}/collaborators/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  discover: (q?: string) =>
    request<SocialDiscoverResult>(q ? `/discover?q=${encodeURIComponent(q)}` : '/discover'),

  // Messaging 2.0
  getConversations: () => request<SocialConversation[]>('/conversations'),
  searchMessages: (q: string, conversationId?: string) => {
    const qs = new URLSearchParams({ q });
    if (conversationId) qs.set('conversationId', conversationId);
    return request<SocialMessage[]>(`/conversations/search?${qs.toString()}`);
  },
  startConversation: (targetUserId: string) =>
    request<SocialConversation>('/conversations', { method: 'POST', body: JSON.stringify({ targetUserId }) }),
  createGroupConversation: (input: { title: string; description?: string; avatarUrl?: string | null; memberIds: string[] }) =>
    request<SocialConversation>('/conversations/group', { method: 'POST', body: JSON.stringify(input) }),
  updateGroupConversation: (
    conversationId: string,
    input: { title?: string; description?: string; avatarUrl?: string | null; addMemberId?: string; removeMemberId?: string }
  ) =>
    request<SocialConversation>(`/conversations/${encodeURIComponent(conversationId)}`, {
      method: 'PATCH',
      body: JSON.stringify(input)
    }),
  muteConversation: (conversationId: string, muted: boolean) =>
    request<{ muted: boolean }>(`/conversations/${encodeURIComponent(conversationId)}/mute`, {
      method: 'POST',
      body: JSON.stringify({ muted })
    }),
  respondMessageRequest: (conversationId: string, decision: 'accept' | 'decline') =>
    request<{ decision: string }>(`/conversations/${encodeURIComponent(conversationId)}/request`, {
      method: 'POST',
      body: JSON.stringify({ decision })
    }),
  getMessages: (conversationId: string) =>
    request<SocialMessage[]>(`/conversations/${encodeURIComponent(conversationId)}/messages`),
  sendMessage: (
    conversationId: string,
    body: string,
    extra?: { replyToMessageId?: string | null; attachments?: unknown[]; linkPreview?: unknown }
  ) =>
    request<SocialMessage>(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body, ...(extra || {}) })
    }),
  editMessage: (conversationId: string, messageId: string, body: string) =>
    request<SocialMessage>(
      `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'PATCH', body: JSON.stringify({ body }) }
    ),
  deleteMessage: (conversationId: string, messageId: string) =>
    request<{ deleted: boolean }>(
      `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
      { method: 'DELETE' }
    ),
  toggleMessageReaction: (
    conversationId: string,
    messageId: string,
    input: { reactionKey: string; isCustom?: boolean; customEmojiUrl?: string | null }
  ) =>
    request<{ reactions: SocialReactionAggregate[] }>(
      `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/react`,
      { method: 'POST', body: JSON.stringify(input) }
    ),

  // Events
  getEvents: (params: { communityId?: string; upcoming?: boolean; mine?: boolean } = {}) => {
    const qs = new URLSearchParams();
    if (params.communityId) qs.set('communityId', params.communityId);
    if (params.upcoming === false) qs.set('upcoming', 'false');
    if (params.mine) qs.set('mine', 'true');
    const qStr = qs.toString();
    return request<SocialEvent[]>(qStr ? `/events?${qStr}` : '/events');
  },
  createEvent: (input: Record<string, unknown>) =>
    request<SocialEvent>('/events', { method: 'POST', body: JSON.stringify(input) }),
  cancelEvent: (eventId: string) =>
    request<{ cancelled: boolean }>(`/events/${encodeURIComponent(eventId)}/cancel`, { method: 'POST' }),
  rsvpEvent: (eventId: string, status: SocialEventRsvpStatus | 'none', reminderEnabled = true) =>
    request<{ viewerRsvpStatus: SocialEventRsvpStatus | null; viewerReminderEnabled: boolean }>(
      `/events/${encodeURIComponent(eventId)}/rsvp`,
      { method: 'POST', body: JSON.stringify({ status, reminderEnabled }) }
    ),

  // Custom Emojis & Stickers Library
  getCustomEmojiLibrary: (q?: string) =>
    request<SocialEmojiLibrary>(q ? `/emojis/library?q=${encodeURIComponent(q)}` : '/emojis/library'),
  createCustomEmojiPack: (input: { name: string; description?: string; visibility?: 'public' | 'private'; packType?: 'emoji' | 'sticker' }) =>
    request<SocialEmojiPack>('/emojis/packs', { method: 'POST', body: JSON.stringify(input) }),
  toggleInstallEmojiPack: (packId: string, install: boolean) =>
    request<{ installed: boolean }>(`/emojis/packs/${encodeURIComponent(packId)}/install`, {
      method: 'POST',
      body: JSON.stringify({ install })
    }),

  // Calls
  getCallingIceConfig: () => request<{ iceServers: RTCIceServer[] }>('/calls/ice-config'),
  getCalls: () => request<SocialCallSession[]>('/calls'),
  startCall: (calleeId: string, callType: SocialCallType) =>
    request<SocialCallSession>('/calls', { method: 'POST', body: JSON.stringify({ calleeId, callType }) }),
  updateCallState: (callId: string, action: 'accept' | 'decline' | 'end' | 'miss') =>
    request<SocialCallSession>(`/calls/${encodeURIComponent(callId)}/state`, {
      method: 'POST',
      body: JSON.stringify({ action })
    }),
  sendCallSignal: (callId: string, signalType: SocialCallSignal['signalType'], payload: Record<string, unknown>) =>
    request<SocialCallSignal>(`/calls/${encodeURIComponent(callId)}/signals`, {
      method: 'POST',
      body: JSON.stringify({ signalType, payload })
    }),
  getCallSignals: (callId: string, since?: string) =>
    request<SocialCallSignal[]>(
      since ? `/calls/${encodeURIComponent(callId)}/signals?since=${encodeURIComponent(since)}` : `/calls/${encodeURIComponent(callId)}/signals`
    ),

  // Notifications
  getNotifications: () => request<SocialNotification[]>('/notifications'),
  markNotificationRead: (id: string) =>
    request<{ read: boolean }>(`/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  markAllNotificationsRead: () =>
    request<{ readAll: boolean }>('/notifications/read-all', { method: 'POST' }),

  // Reports, Moderation & Appeals
  submitReport: (input: { targetType: string; targetId: string; category: string; details: string }) =>
    request<SocialReport>('/reports', { method: 'POST', body: JSON.stringify(input) }),
  getModerationReports: (status?: SocialReportStatus) =>
    request<SocialReport[]>(status ? `/moderation/reports?status=${encodeURIComponent(status)}` : '/moderation/reports'),
  getModerationActions: () => request<SocialModerationAction[]>('/moderation/actions'),
  takeModerationAction: (input: Record<string, unknown>) =>
    request<SocialModerationAction>('/moderation/actions', { method: 'POST', body: JSON.stringify(input) }),

  submitAppeal: (input: { targetType: string; targetId: string; actionId?: string | null; reason: string }) =>
    request<SocialModerationAppeal>('/appeals', { method: 'POST', body: JSON.stringify(input) }),
  getMyAppeals: () => request<SocialModerationAppeal[]>('/appeals/mine'),
  getModerationAppeals: (status?: SocialModerationAppeal['status']) =>
    request<SocialModerationAppeal[]>(
      status ? `/moderation/appeals?status=${encodeURIComponent(status)}` : '/moderation/appeals'
    ),
  resolveModerationAppeal: (appealId: string, decision: 'approved' | 'denied', resolutionNote: string) =>
    request<SocialModerationAppeal>(`/moderation/appeals/${encodeURIComponent(appealId)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ decision, resolutionNote })
    }),

  // Admin Governance
  getAdminOverview: () =>
    request<{
      health: { serviceRoleConfigured: boolean; schemaReady: boolean; supabaseUrl: string | null; detail: string };
      config: SocialReleaseConfig;
      effectiveState: string;
      serverNow: string;
      openReportCount: number;
      testers: SocialBetaTester[];
      feedback: SocialFeedbackSummary;
      auditLogs: SocialAuditLog[];
      callingInfra: SocialEffectiveStatus['callingInfra'];
    }>('/admin/overview'),
  updateAdminConfig: (config: Partial<SocialReleaseConfig>, reason: string) =>
    request<{ config: SocialReleaseConfig; effectiveState: string }>('/admin/config', {
      method: 'PUT',
      body: JSON.stringify({ config, reason })
    }),
  upsertBetaTester: (input: { userId: string; role: 'tester' | 'moderator' | 'admin'; status: 'invited' | 'active' | 'revoked'; notes?: string }) =>
    request<SocialBetaTester>('/admin/testers', { method: 'POST', body: JSON.stringify(input) }),
  runAdminCleanup: () =>
    request<{ deletedStories: number; deletedSignals: number }>('/admin/cleanup', { method: 'POST' }),
  getAuditLogs: () => request<SocialAuditLog[]>('/admin/audit-logs')
};
