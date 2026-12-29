// ULTRA+ Social — Database Error Class & Production Supabase Adapter (Community 2.0)
// Strictly refuses publishable/anon key fallback or fake in-memory production data.
// Note: Automated verification suites supply their own isolated in-memory test repositories.

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  SOCIAL_DEFAULT_FEATURE_FLAGS,
  SOCIAL_DEFAULT_LAUNCH_UTC,
  SOCIAL_DEFAULT_NOTIFICATION_PREFS,
  SocialAccountStatus,
  SocialAuditLog,
  SocialBetaTester,
  SocialCallSession,
  SocialCallSignal,
  SocialCallStatus,
  SocialCallType,
  SocialCommunity,
  SocialCommunityCategory,
  SocialCommunityMember,
  SocialCommunityMemberStatus,
  SocialCommunityRole,
  SocialContentRef,
  SocialCreatorLink,
  SocialEvent,
  SocialEventRsvpStatus,
  SocialEventType,
  SocialExternalLinkPreview,
  SocialFeedFeedbackType,
  SocialFeedPreferences,
  SocialFeedbackVote,
  SocialModerationAction,
  SocialModerationAppeal,
  SocialModerationStatus,
  SocialNotification,
  SocialNotificationType,
  SocialPostMedia,
  SocialPostType,
  SocialProfile,
  SocialProfileSummary,
  SocialProfileThemeConfig,
  SocialReactionAggregate,
  SocialReleaseConfig,
  SocialReport,
  SocialReportCategory,
  SocialReportStatus,
  SocialReportTargetType,
  SocialStoryHighlight,
  SocialStoryHighlightItem,
  SocialStoryReaction,
  SocialStoryType,
  SocialVisibility,
  SocialWatchPartyInviteRef
} from '../../src/types/social';

export class SocialError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface SocialDbHealth {
  serviceRoleConfigured: boolean;
  schemaReady: boolean;
  v2SchemaReady?: boolean;
  supabaseUrl: string | null;
  detail: string;
}

export type SocialStorageBucket =
  | 'social-avatars'
  | 'social-post-media'
  | 'social-story-media'
  | 'social-community-media';

export interface RawSocialPostRecord {
  id: string;
  authorId: string;
  postType: SocialPostType;
  body: string;
  contentRef: SocialContentRef | null;
  pollQuestion: string | null;
  pollOptions: { id: string; label: string }[] | null;
  pollEndsAt: string | null;
  visibility: SocialVisibility;
  moderationStatus: SocialModerationStatus;
  isEdited: boolean;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Community 2.0 optional fields
  communityId?: string | null;
  rating?: number | null;
  isSpoiler?: boolean;
  spoilerLabel?: string | null;
  hashtags?: string[];
  externalLink?: SocialExternalLinkPreview | null;
  watchPartyInvite?: SocialWatchPartyInviteRef | null;
  quotedPostId?: string | null;
  repostedPostId?: string | null;
  publicationStatus?: 'published' | 'draft' | 'scheduled';
  scheduledFor?: string | null;
  isPinned?: boolean;
  isAnnouncement?: boolean;
  viewCount?: number;
}

export interface RawSocialCommentRecord {
  id: string;
  postId: string;
  authorId: string;
  parentCommentId: string | null;
  body: string;
  moderationStatus: SocialModerationStatus;
  isEdited: boolean;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawSocialStoryRecord {
  id: string;
  authorId: string;
  storyType: SocialStoryType;
  caption: string;
  backgroundStyle: string;
  visibility: SocialVisibility;
  moderationStatus: SocialModerationStatus;
  createdAt: string;
  expiresAt: string;
}

export interface RawConversationRecord {
  id: string;
  directPairKey: string;
  createdAt: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  isGroup?: boolean;
  title?: string | null;
  description?: string;
  avatarUrl?: string | null;
  createdBy?: string | null;
}

export interface RawConversationMemberRecord {
  conversationId: string;
  userId: string;
  membershipStatus: 'active' | 'request' | 'declined' | 'left';
  lastReadAt: string | null;
  muted: boolean;
  joinedAt: string;
  role?: 'owner' | 'admin' | 'member';
}

export interface RawMessageRecord {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  deliveredAt: string;
  readAt: string | null;
  moderationStatus: 'active' | 'removed';
  createdAt: string;
  replyToMessageId?: string | null;
  attachments?: { storagePath: string; mimeType: string; byteSize: number; altText?: string }[];
  linkPreview?: SocialExternalLinkPreview | null;
  isEdited?: boolean;
  editedAt?: string | null;
}

export interface RawCallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  callType: SocialCallType;
  status: SocialCallStatus;
  startedAt: string;
  connectedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  endReason: string | null;
}

export interface RawNotificationRecord {
  id: string;
  recipientId: string;
  actorId: string | null;
  type: SocialNotificationType;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  dedupKey: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface RawStoryReplyRecord {
  id: string;
  storyId: string;
  authorId: string;
  body: string;
  createdAt: string;
}

export interface RawFollowRequestRecord {
  id: string;
  requesterId: string;
  targetId: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  createdAt: string;
  updatedAt: string;
}

export interface RawFeedbackVoteRecord {
  userId: string;
  vote: SocialFeedbackVote;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawReportRecord {
  id: string;
  reporterId: string;
  targetType: SocialReportTargetType;
  targetId: string;
  category: SocialReportCategory;
  details: string;
  status: SocialReportStatus;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawCommunityRecord {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: SocialCommunityCategory;
  privacy: 'public' | 'private';
  rules: string[];
  tags: string[];
  avatarUrl: string | null;
  coverUrl: string | null;
  createdBy: string;
  moderationStatus: SocialModerationStatus;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RawCommunityMemberRecord {
  communityId: string;
  userId: string;
  role: SocialCommunityRole;
  status: SocialCommunityMemberStatus;
  bannedReason: string | null;
  bannedUntil: string | null;
  joinedAt: string;
  updatedAt: string;
}

export interface RawCommunityInviteRecord {
  id: string;
  communityId: string;
  inviterId: string;
  inviteeId: string;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  updatedAt: string;
}

export interface RawHighlightRecord {
  id: string;
  ownerId: string;
  title: string;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawHighlightItemRecord {
  id: string;
  highlightId: string;
  ownerId: string;
  sourceStoryId: string | null;
  storyType: SocialStoryType;
  caption: string;
  backgroundStyle: string;
  mediaStoragePath: string | null;
  mediaMimeType: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface RawCollectionRecord {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  visibility: SocialVisibility;
  isCollaborative: boolean;
  coverUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawCollectionItemRecord {
  id: string;
  collectionId: string;
  addedBy: string;
  postId: string | null;
  contentRef: SocialContentRef | null;
  note: string;
  sortOrder: number;
  createdAt: string;
}

export interface RawCollectionCollaboratorRecord {
  collectionId: string;
  userId: string;
  role: 'editor' | 'viewer';
  addedAt: string;
}

export interface RawEventRecord {
  id: string;
  hostId: string;
  communityId: string | null;
  title: string;
  description: string;
  eventType: SocialEventType;
  privacy: 'public' | 'community' | 'followers';
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  contentRef: SocialContentRef | null;
  watchPartyRoomCode: string | null;
  moderationStatus: 'active' | 'cancelled' | 'removed';
  createdAt: string;
  updatedAt: string;
}

export interface RawEventRsvpRecord {
  eventId: string;
  userId: string;
  status: SocialEventRsvpStatus;
  reminderEnabled: boolean;
  updatedAt: string;
}

export interface RawFeedFeedbackRecord {
  id: string;
  userId: string;
  postId: string | null;
  topic: string | null;
  feedbackType: SocialFeedFeedbackType;
  createdAt: string;
}

export interface RawReactionRecord {
  targetId: string;
  userId: string;
  reactionKey: string;
  isCustom: boolean;
  customEmojiUrl: string | null;
  createdAt: string;
}

export interface RawAppealRecord {
  id: string;
  appellantId: string;
  actionId: string | null;
  targetType: SocialModerationAppeal['targetType'];
  targetId: string;
  reason: string;
  status: SocialModerationAppeal['status'];
  reviewerId: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RawEmojiPackDto {
  id: string;
  ownerId: string;
  ownerName?: string;
  name: string;
  description: string;
  thumbnailUrl: string | null;
  visibility: 'public' | 'private';
  status: 'draft' | 'published' | 'removed';
  packType: 'emoji' | 'sticker';
  installsCount: number;
  favoritesCount: number;
  isInstalled: boolean;
  isFavorited: boolean;
  emojis: {
    id: string;
    packId: string;
    shortcode: string;
    name: string;
    assetUrl: string;
    mimeType: string;
    isAnimated: boolean;
  }[];
}

export interface SocialRepository {
  getHealth(): Promise<SocialDbHealth>;
  getReleaseConfig(): Promise<SocialReleaseConfig>;
  updateReleaseConfig(patch: Partial<SocialReleaseConfig>, updatedBy: string | null): Promise<SocialReleaseConfig>;

  getBetaTester(userId: string): Promise<SocialBetaTester | null>;
  listBetaTesters(): Promise<SocialBetaTester[]>;
  upsertBetaTester(entry: {
    userId: string;
    role: 'tester' | 'moderator' | 'admin';
    status: 'invited' | 'active' | 'revoked';
    notes: string | null;
    grantedBy: string | null;
  }): Promise<SocialBetaTester>;

  getProfile(userId: string): Promise<SocialProfile | null>;
  getProfileByHandle(handle: string): Promise<SocialProfile | null>;
  getProfilesByIds(userIds: string[]): Promise<Map<string, SocialProfile>>;
  listProfiles(search?: string, limit?: number): Promise<SocialProfile[]>;
  upsertProfile(
    profile: Omit<
      SocialProfile,
      | 'followerCount'
      | 'followingCount'
      | 'postCount'
      | 'viewerIsFollowing'
      | 'viewerHasPendingRequest'
      | 'viewerIsMuted'
      | 'viewerHasBlocked'
    >
  ): Promise<SocialProfile>;
  updateProfileStatus(
    userId: string,
    status: SocialAccountStatus,
    suspendedUntil: string | null,
    reason: string | null
  ): Promise<SocialProfile | null>;

  // Relationships
  isFollowing(followerId: string, followingId: string): Promise<boolean>;
  follow(followerId: string, followingId: string): Promise<void>;
  unfollow(followerId: string, followingId: string): Promise<void>;
  getFollowingIds(userId: string): Promise<string[]>;
  getFollowerIds(userId: string): Promise<string[]>;
  getFollowRequest(requesterId: string, targetId: string): Promise<RawFollowRequestRecord | null>;
  getFollowRequestById(id: string): Promise<RawFollowRequestRecord | null>;
  listIncomingFollowRequests(targetId: string): Promise<RawFollowRequestRecord[]>;
  upsertFollowRequest(
    requesterId: string,
    targetId: string,
    status: RawFollowRequestRecord['status']
  ): Promise<RawFollowRequestRecord>;
  updateFollowRequestStatus(
    id: string,
    status: RawFollowRequestRecord['status']
  ): Promise<RawFollowRequestRecord | null>;

  isBlockedEitherWay(uidA: string, uidB: string): Promise<boolean>;
  listBlockedIds(blockerId: string): Promise<string[]>;
  listAllBlockPairsInvolving(userId: string): Promise<Set<string>>;
  block(blockerId: string, blockedId: string): Promise<void>;
  unblock(blockerId: string, blockedId: string): Promise<void>;
  listMutedIds(muterId: string): Promise<string[]>;
  mute(muterId: string, mutedId: string): Promise<void>;
  unmute(muterId: string, mutedId: string): Promise<void>;

  // Posts & Interactions
  createPost(
    post: Omit<RawSocialPostRecord, 'id' | 'isEdited' | 'editedAt' | 'createdAt' | 'updatedAt'>
  ): Promise<RawSocialPostRecord>;
  getPost(postId: string): Promise<RawSocialPostRecord | null>;
  listPosts(options: {
    authorId?: string;
    communityId?: string;
    publicationStatus?: 'published' | 'draft' | 'scheduled';
    limit?: number;
    beforeIso?: string;
    includeModerated?: boolean;
  }): Promise<RawSocialPostRecord[]>;
  updatePost(
    postId: string,
    patch: Partial<
      Pick<
        RawSocialPostRecord,
        | 'body'
        | 'visibility'
        | 'contentRef'
        | 'moderationStatus'
        | 'isEdited'
        | 'editedAt'
        | 'rating'
        | 'isSpoiler'
        | 'spoilerLabel'
        | 'hashtags'
        | 'externalLink'
        | 'publicationStatus'
        | 'scheduledFor'
        | 'isPinned'
        | 'isAnnouncement'
      >
    >
  ): Promise<RawSocialPostRecord | null>;
  deletePost(postId: string): Promise<void>;

  addPostMedia(media: {
    postId: string;
    ownerId: string;
    storagePath: string;
    mimeType: string;
    byteSize: number;
    altText: string;
    mediaKind?: 'image' | 'video';
    sortOrder?: number;
  }): Promise<SocialPostMedia>;
  getPostMedia(postIds: string[]): Promise<Map<string, SocialPostMedia[]>>;
  uploadPrivateMedia(
    bucket: SocialStorageBucket,
    path: string,
    bytes: Buffer,
    mimeType: string
  ): Promise<string>;
  getSignedMediaUrl(bucket: SocialStorageBucket, path: string, expiresInSec?: number): Promise<string>;
  deletePrivateMedia(bucket: SocialStorageBucket, path: string): Promise<void>;
  createSignedUploadUrl?(
    bucket: SocialStorageBucket,
    path: string
  ): Promise<{ signedUrl: string; token: string; path: string }>;

  getPollVotes(postId: string): Promise<{ userId: string; optionId: string }[]>;
  castPollVote(postId: string, userId: string, optionId: string): Promise<void>;

  getPostLikeCount(postId: string): Promise<number>;
  hasLikedPost(postId: string, userId: string): Promise<boolean>;
  setPostLike(postId: string, userId: string, liked: boolean): Promise<void>;
  hasSavedPost(postId: string, userId: string): Promise<boolean>;
  setPostSave(postId: string, userId: string, saved: boolean): Promise<void>;
  getSavedPostIds(userId: string): Promise<string[]>;
  getHiddenPostIds(userId: string): Promise<Set<string>>;
  hidePost(postId: string, userId: string): Promise<void>;

  // Comments (strictly separate from content_comments)
  createComment(
    comment: Omit<RawSocialCommentRecord, 'id' | 'isEdited' | 'editedAt' | 'createdAt' | 'updatedAt'>
  ): Promise<RawSocialCommentRecord>;
  getComment(commentId: string): Promise<RawSocialCommentRecord | null>;
  listCommentsByPost(postId: string): Promise<RawSocialCommentRecord[]>;
  getCommentCount(postId: string): Promise<number>;
  updateComment(
    commentId: string,
    patch: Partial<Pick<RawSocialCommentRecord, 'body' | 'moderationStatus' | 'isEdited' | 'editedAt'>>
  ): Promise<RawSocialCommentRecord | null>;
  deleteComment(commentId: string): Promise<void>;
  getCommentLikeCount(commentId: string): Promise<number>;
  hasLikedComment(commentId: string, userId: string): Promise<boolean>;
  setCommentLike(commentId: string, userId: string, liked: boolean): Promise<void>;
  hideComment(commentId: string, userId: string): Promise<void>;
  getHiddenCommentIds(userId: string): Promise<Set<string>>;

  // Stories (strict 24-hour expiration)
  createStory(
    story: Omit<RawSocialStoryRecord, 'id' | 'createdAt' | 'expiresAt'>,
    nowIso: string
  ): Promise<RawSocialStoryRecord>;
  getStory(storyId: string): Promise<RawSocialStoryRecord | null>;
  listActiveStories(nowIso: string, authorId?: string): Promise<RawSocialStoryRecord[]>;
  deleteStory(storyId: string): Promise<void>;
  addStoryMedia(media: {
    storyId: string;
    ownerId: string;
    storagePath: string;
    mimeType: string;
    byteSize: number;
    durationSeconds?: number | null;
  }): Promise<void>;
  getStoryMedia(storyId: string): Promise<{ storagePath: string; mimeType: string } | null>;
  recordStoryView(storyId: string, viewerId: string): Promise<void>;
  getStoryViewCount(storyId: string): Promise<number>;
  hasViewedStory(storyId: string, viewerId: string): Promise<boolean>;
  setStoryReaction(storyId: string, userId: string, reaction: SocialStoryReaction | null): Promise<void>;
  getStoryReaction(storyId: string, userId: string): Promise<SocialStoryReaction | null>;
  addStoryReply(storyId: string, authorId: string, body: string): Promise<RawStoryReplyRecord>;
  getStoryReplies(storyId: string): Promise<RawStoryReplyRecord[]>;
  listStoryMutedIds(muterId: string): Promise<string[]>;
  setStoryMute(muterId: string, mutedId: string, muted: boolean): Promise<void>;
  cleanupExpiredStoriesAndSignals(nowIso: string): Promise<{ deletedStories: number; deletedSignals: number }>;

  // Messaging
  getOrCreateDirectConversation(
    uidA: string,
    uidB: string,
    recipientStatus: 'active' | 'request'
  ): Promise<RawConversationRecord>;
  getConversation(conversationId: string): Promise<RawConversationRecord | null>;
  getConversationMember(conversationId: string, userId: string): Promise<RawConversationMemberRecord | null>;
  getConversationMembers(conversationId: string): Promise<RawConversationMemberRecord[]>;
  listConversationsForUser(userId: string): Promise<RawConversationMemberRecord[]>;
  updateConversationMember(
    conversationId: string,
    userId: string,
    patch: Partial<Pick<RawConversationMemberRecord, 'membershipStatus' | 'lastReadAt' | 'muted' | 'role'>>
  ): Promise<void>;
  createMessage(
    conversationId: string,
    senderId: string,
    body: string,
    extra?: {
      replyToMessageId?: string | null;
      attachments?: { storagePath: string; mimeType: string; byteSize: number; altText?: string }[];
      linkPreview?: SocialExternalLinkPreview | null;
    }
  ): Promise<RawMessageRecord>;
  listMessages(conversationId: string, limit?: number): Promise<RawMessageRecord[]>;
  markConversationRead(conversationId: string, readerId: string, readAtIso: string): Promise<void>;
  getUnreadMessageCount(conversationId: string, userId: string): Promise<number>;

  // Notifications
  createNotification(
    entry: Omit<RawNotificationRecord, 'id' | 'readAt' | 'createdAt'>
  ): Promise<RawNotificationRecord | null>;
  listNotifications(recipientId: string, limit?: number): Promise<RawNotificationRecord[]>;
  markNotificationRead(notificationId: string, recipientId: string): Promise<void>;
  markAllNotificationsRead(recipientId: string): Promise<void>;

  // Calls & Signaling
  createCall(callerId: string, calleeId: string, callType: SocialCallType): Promise<RawCallRecord>;
  getCall(callId: string): Promise<RawCallRecord | null>;
  listCallsForUser(userId: string, limit?: number): Promise<RawCallRecord[]>;
  updateCall(
    callId: string,
    patch: Partial<Pick<RawCallRecord, 'status' | 'connectedAt' | 'endedAt' | 'durationSeconds' | 'endReason'>>
  ): Promise<RawCallRecord | null>;
  addCallSignal(signal: Omit<SocialCallSignal, 'id' | 'createdAt'>): Promise<SocialCallSignal>;
  listCallSignals(callId: string, sinceIso?: string): Promise<SocialCallSignal[]>;

  // Reports, Moderation, Feedback, Audit & Security
  createReport(
    report: Omit<RawReportRecord, 'id' | 'status' | 'resolutionNote' | 'createdAt' | 'updatedAt'>
  ): Promise<RawReportRecord>;
  getReport(reportId: string): Promise<RawReportRecord | null>;
  listReports(status?: SocialReportStatus): Promise<RawReportRecord[]>;
  updateReport(
    reportId: string,
    patch: Partial<Pick<RawReportRecord, 'status' | 'resolutionNote'>>
  ): Promise<RawReportRecord | null>;
  addModerationAction(action: Omit<SocialModerationAction, 'id' | 'createdAt'>): Promise<SocialModerationAction>;
  listModerationActions(limit?: number): Promise<SocialModerationAction[]>;

  getFeedbackVote(userId: string): Promise<RawFeedbackVoteRecord | null>;
  upsertFeedbackVote(userId: string, vote: SocialFeedbackVote, comment: string | null): Promise<RawFeedbackVoteRecord>;
  getFeedbackTotals(): Promise<{
    likeCount: number;
    notLikeCount: number;
    totalCount: number;
    likePercent: number;
    notLikePercent: number;
  }>;

  addAuditLog(entry: Omit<SocialAuditLog, 'id' | 'createdAt'>): Promise<SocialAuditLog>;
  listAuditLogs(limit?: number): Promise<SocialAuditLog[]>;
  addSecurityEvent(entry: {
    eventType: string;
    severity: 'info' | 'warning' | 'high';
    userId?: string | null;
    ipHash?: string | null;
    route?: string | null;
    detail?: string | null;
  }): Promise<void>;

  // ---------------------------------------------------------------------------
  // COMMUNITY 2.0 OPTIONAL CAPABILITIES (Implemented on SupabaseSocialRepository & V2 Test Repos)
  // ---------------------------------------------------------------------------

  // Post Reactions, Reposts, Views & Feed Feedback
  listPostReactions?(postId: string): Promise<RawReactionRecord[]>;
  togglePostReaction?(
    postId: string,
    userId: string,
    reactionKey: string,
    isCustom: boolean,
    customEmojiUrl: string | null
  ): Promise<boolean>;
  getPostRepostCount?(postId: string): Promise<number>;
  hasRepostedPost?(postId: string, userId: string): Promise<boolean>;
  setPostRepost?(postId: string, userId: string, reposted: boolean): Promise<void>;
  incrementPostView?(postId: string): Promise<void>;
  addFeedFeedback?(
    entry: Omit<RawFeedFeedbackRecord, 'id' | 'createdAt'>
  ): Promise<RawFeedFeedbackRecord>;
  listFeedFeedback?(userId: string, limit?: number): Promise<RawFeedFeedbackRecord[]>;
  listLikedPostIds?(userId: string): Promise<string[]>;
  listCommentsByAuthor?(authorId: string, limit?: number): Promise<RawSocialCommentRecord[]>;

  // Story Viewers & Highlights
  listStoryViewerIds?(storyId: string): Promise<string[]>;
  listHighlights?(ownerId: string): Promise<RawHighlightRecord[]>;
  getHighlight?(highlightId: string): Promise<RawHighlightRecord | null>;
  createHighlight?(ownerId: string, title: string, coverUrl: string | null): Promise<RawHighlightRecord>;
  deleteHighlight?(highlightId: string): Promise<void>;
  listHighlightItems?(highlightId: string): Promise<RawHighlightItemRecord[]>;
  addHighlightItem?(item: Omit<RawHighlightItemRecord, 'id' | 'createdAt'>): Promise<RawHighlightItemRecord>;
  removeHighlightItem?(highlightId: string, itemId: string): Promise<void>;

  // Communities & Groups
  listCommunities?(options?: { category?: SocialCommunityCategory; q?: string }): Promise<RawCommunityRecord[]>;
  getCommunity?(idOrSlug: string): Promise<RawCommunityRecord | null>;
  createCommunity?(
    entry: Omit<RawCommunityRecord, 'id' | 'memberCount' | 'createdAt' | 'updatedAt'>
  ): Promise<RawCommunityRecord>;
  updateCommunity?(
    communityId: string,
    patch: Partial<
      Pick<
        RawCommunityRecord,
        'name' | 'description' | 'category' | 'privacy' | 'rules' | 'tags' | 'avatarUrl' | 'coverUrl' | 'moderationStatus'
      >
    >
  ): Promise<RawCommunityRecord | null>;
  getCommunityMember?(communityId: string, userId: string): Promise<RawCommunityMemberRecord | null>;
  listCommunityMembers?(communityId: string, status?: SocialCommunityMemberStatus): Promise<RawCommunityMemberRecord[]>;
  listUserCommunityMemberships?(userId: string): Promise<RawCommunityMemberRecord[]>;
  upsertCommunityMember?(entry: {
    communityId: string;
    userId: string;
    role: SocialCommunityRole;
    status: SocialCommunityMemberStatus;
    bannedReason?: string | null;
    bannedUntil?: string | null;
  }): Promise<RawCommunityMemberRecord>;
  createCommunityInvite?(communityId: string, inviterId: string, inviteeId: string): Promise<RawCommunityInviteRecord>;
  listCommunityInvitesForUser?(userId: string): Promise<RawCommunityInviteRecord[]>;
  updateCommunityInviteStatus?(
    inviteId: string,
    status: 'accepted' | 'declined'
  ): Promise<RawCommunityInviteRecord | null>;

  // Collections & Collaborative Watchlists
  listCollections?(options: { ownerId?: string; collaboratorUserId?: string }): Promise<RawCollectionRecord[]>;
  getCollection?(collectionId: string): Promise<RawCollectionRecord | null>;
  createCollection?(
    entry: Omit<RawCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<RawCollectionRecord>;
  updateCollection?(
    collectionId: string,
    patch: Partial<Pick<RawCollectionRecord, 'title' | 'description' | 'visibility' | 'isCollaborative' | 'coverUrl'>>
  ): Promise<RawCollectionRecord | null>;
  deleteCollection?(collectionId: string): Promise<void>;
  listCollectionItems?(collectionId: string): Promise<RawCollectionItemRecord[]>;
  addCollectionItem?(
    entry: Omit<RawCollectionItemRecord, 'id' | 'createdAt'>
  ): Promise<RawCollectionItemRecord>;
  removeCollectionItem?(collectionId: string, itemId: string): Promise<void>;
  listCollectionCollaborators?(collectionId: string): Promise<RawCollectionCollaboratorRecord[]>;
  upsertCollectionCollaborator?(collectionId: string, userId: string, role: 'editor' | 'viewer'): Promise<void>;
  removeCollectionCollaborator?(collectionId: string, userId: string): Promise<void>;

  // Messaging 2.0 (Group chats, edits, deletes, reactions, search)
  createGroupConversation?(input: {
    createdBy: string;
    title: string;
    description: string;
    avatarUrl: string | null;
    memberIds: string[];
  }): Promise<RawConversationRecord>;
  updateGroupConversation?(
    conversationId: string,
    patch: Partial<Pick<RawConversationRecord, 'title' | 'description' | 'avatarUrl'>>
  ): Promise<RawConversationRecord | null>;
  addConversationMember?(
    conversationId: string,
    userId: string,
    role: 'owner' | 'admin' | 'member',
    status: 'active' | 'request'
  ): Promise<void>;
  getMessage?(messageId: string): Promise<RawMessageRecord | null>;
  updateMessage?(
    messageId: string,
    patch: Partial<Pick<RawMessageRecord, 'body' | 'moderationStatus' | 'isEdited' | 'editedAt'>>
  ): Promise<RawMessageRecord | null>;
  listMessageReactions?(messageIds: string[]): Promise<RawReactionRecord[]>;
  toggleMessageReaction?(
    messageId: string,
    userId: string,
    reactionKey: string,
    isCustom: boolean,
    customEmojiUrl: string | null
  ): Promise<boolean>;
  searchMessagesInConversations?(conversationIds: string[], query: string, limit?: number): Promise<RawMessageRecord[]>;

  // Events & RSVPs
  listEvents?(options?: { communityId?: string; hostId?: string; afterIso?: string }): Promise<RawEventRecord[]>;
  getEvent?(eventId: string): Promise<RawEventRecord | null>;
  createEvent?(entry: Omit<RawEventRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<RawEventRecord>;
  updateEvent?(
    eventId: string,
    patch: Partial<
      Pick<
        RawEventRecord,
        | 'title'
        | 'description'
        | 'eventType'
        | 'privacy'
        | 'startsAt'
        | 'endsAt'
        | 'timezone'
        | 'contentRef'
        | 'watchPartyRoomCode'
        | 'moderationStatus'
      >
    >
  ): Promise<RawEventRecord | null>;
  listEventRsvps?(eventId: string): Promise<RawEventRsvpRecord[]>;
  listUserEventRsvps?(userId: string): Promise<RawEventRsvpRecord[]>;
  upsertEventRsvp?(
    eventId: string,
    userId: string,
    status: SocialEventRsvpStatus,
    reminderEnabled: boolean
  ): Promise<RawEventRsvpRecord>;
  deleteEventRsvp?(eventId: string, userId: string): Promise<void>;

  // Moderation Appeals
  createAppeal?(
    entry: Omit<RawAppealRecord, 'id' | 'status' | 'reviewerId' | 'resolutionNote' | 'createdAt' | 'updatedAt'>
  ): Promise<RawAppealRecord>;
  getAppeal?(appealId: string): Promise<RawAppealRecord | null>;
  listAppeals?(options: { appellantId?: string; status?: SocialModerationAppeal['status'] }): Promise<RawAppealRecord[]>;
  updateAppeal?(
    appealId: string,
    patch: Partial<Pick<RawAppealRecord, 'status' | 'reviewerId' | 'resolutionNote'>>
  ): Promise<RawAppealRecord | null>;

  // Custom Emojis & Stickers Library (graceful when emoji tables are absent)
  listCustomEmojiLibrary?(userId: string | null, search?: string): Promise<{
    available: boolean;
    myPacks: RawEmojiPackDto[];
    installedPacks: RawEmojiPackDto[];
    publicPacks: RawEmojiPackDto[];
  }>;
  createCustomEmojiPack?(input: {
    ownerId: string;
    ownerName: string;
    name: string;
    description: string;
    visibility: 'public' | 'private';
    packType: 'emoji' | 'sticker';
  }): Promise<RawEmojiPackDto>;
  toggleInstallEmojiPack?(userId: string, packId: string, install: boolean): Promise<boolean>;
}

// =============================================================================
// ROW MAPPERS
// =============================================================================

function mapReleaseConfig(row: any): SocialReleaseConfig {
  return {
    releaseState: row.release_state,
    socialEnabled: Boolean(row.social_enabled),
    betaEnabled: Boolean(row.beta_enabled),
    maintenanceMode: Boolean(row.maintenance_mode),
    launchApproved: Boolean(row.launch_approved),
    scheduledLaunchAt: row.scheduled_launch_at || SOCIAL_DEFAULT_LAUNCH_UTC,
    launchTimezone: row.launch_timezone || 'UTC',
    rolloutPercent: Number(row.rollout_percent ?? 100),
    liveAnnouncementEnabled: Boolean(row.live_announcement_enabled),
    liveAnnouncementText:
      row.live_announcement_text ||
      'ULTRA+ Social is now live! Discover, connect and share with the ULTRA+ community.',
    featureFlags: { ...SOCIAL_DEFAULT_FEATURE_FLAGS, ...(row.feature_flags || {}) },
    feedbackOpen: Boolean(row.feedback_open),
    feedbackPublicResults: Boolean(row.feedback_public_results),
    feedbackMinVotes: Number(row.feedback_min_votes ?? 25),
    feedbackPositiveThreshold: Number(row.feedback_positive_threshold ?? 60),
    feedbackNegativeThreshold: Number(row.feedback_negative_threshold ?? 50),
    decisionNote: row.decision_note ?? null,
    delayReason: row.delay_reason ?? null,
    updatedAt: row.updated_at || new Date().toISOString()
  };
}

function mapProfile(row: any): SocialProfile {
  return {
    userId: row.user_id,
    handle: row.handle,
    displayName: row.display_name,
    bio: row.bio || '',
    avatarUrl: row.avatar_url ?? null,
    coverUrl: row.cover_url ?? null,
    isPrivate: Boolean(row.is_private),
    whoCanFollow: row.who_can_follow || 'everyone',
    whoCanMessage: row.who_can_message || 'followers',
    whoCanCall: row.who_can_call || 'followers',
    whoCanSeePosts: row.who_can_see_posts || 'public',
    whoCanSeeStories: row.who_can_see_stories || 'followers',
    whoCanMention: row.who_can_mention || 'followers',
    whoCanFind: row.who_can_find || 'everyone',
    discoverable: Boolean(row.discoverable),
    hideActivityStatus: Boolean(row.hide_activity_status),
    notificationPrefs: { ...SOCIAL_DEFAULT_NOTIFICATION_PREFS, ...(row.notification_prefs || {}) },
    status: row.status || 'active',
    suspendedUntil: row.suspended_until ?? null,
    restrictionReason: row.restriction_reason ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    interests: Array.isArray(row.interests) ? row.interests : [],
    favoriteGenres: Array.isArray(row.favorite_genres) ? row.favorite_genres : [],
    favoriteTitles: Array.isArray(row.favorite_titles) ? row.favorite_titles : [],
    themeConfig: (row.theme_config as SocialProfileThemeConfig) || { accent: 'slate', layout: 'standard', headerStyle: 'minimal' },
    isCreator: Boolean(row.is_creator),
    creatorTagline: row.creator_tagline || '',
    creatorLinks: Array.isArray(row.creator_links) ? (row.creator_links as SocialCreatorLink[]) : [],
    featuredPostIds: Array.isArray(row.featured_post_ids) ? row.featured_post_ids : [],
    feedPreferences: (row.feed_preferences as SocialFeedPreferences) || {
      hideSpoilers: true,
      defaultTab: 'for_you',
      mutedTopics: []
    }
  };
}

function mapPost(row: any): RawSocialPostRecord {
  return {
    id: row.id,
    authorId: row.author_id,
    postType: row.post_type,
    body: row.body || '',
    contentRef: row.content_ref ?? null,
    pollQuestion: row.poll_question ?? null,
    pollOptions: row.poll_options ?? null,
    pollEndsAt: row.poll_ends_at ?? null,
    visibility: row.visibility,
    moderationStatus: row.moderation_status,
    isEdited: Boolean(row.is_edited),
    editedAt: row.edited_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    communityId: row.community_id ?? null,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    isSpoiler: Boolean(row.is_spoiler),
    spoilerLabel: row.spoiler_label ?? null,
    hashtags: Array.isArray(row.hashtags) ? row.hashtags : [],
    externalLink: row.external_link ?? null,
    watchPartyInvite: row.watch_party_invite ?? null,
    quotedPostId: row.quoted_post_id ?? null,
    repostedPostId: row.reposted_post_id ?? null,
    publicationStatus: row.publication_status || 'published',
    scheduledFor: row.scheduled_for ?? null,
    isPinned: Boolean(row.is_pinned),
    isAnnouncement: Boolean(row.is_announcement),
    viewCount: Number(row.view_count || 0)
  };
}

function mapComment(row: any): RawSocialCommentRecord {
  return {
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    parentCommentId: row.parent_comment_id ?? null,
    body: row.body,
    moderationStatus: row.moderation_status,
    isEdited: Boolean(row.is_edited),
    editedAt: row.edited_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapStory(row: any): RawSocialStoryRecord {
  return {
    id: row.id,
    authorId: row.author_id,
    storyType: row.story_type,
    caption: row.caption || '',
    backgroundStyle: row.background_style || 'obsidian',
    visibility: row.visibility,
    moderationStatus: row.moderation_status,
    createdAt: row.created_at,
    expiresAt: row.expires_at
  };
}

function mapConversation(row: any): RawConversationRecord {
  return {
    id: row.id,
    directPairKey: row.direct_pair_key,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
    lastMessagePreview: row.last_message_preview || '',
    isGroup: Boolean(row.is_group),
    title: row.title ?? null,
    description: row.description || '',
    avatarUrl: row.avatar_url ?? null,
    createdBy: row.created_by ?? null
  };
}

function mapConversationMember(d: any): RawConversationMemberRecord {
  return {
    conversationId: d.conversation_id,
    userId: d.user_id,
    membershipStatus: d.membership_status,
    lastReadAt: d.last_read_at ?? null,
    muted: Boolean(d.muted),
    joinedAt: d.joined_at,
    role: d.role || 'member'
  };
}

function mapMessage(d: any): RawMessageRecord {
  return {
    id: d.id,
    conversationId: d.conversation_id,
    senderId: d.sender_id,
    body: d.body,
    deliveredAt: d.delivered_at,
    readAt: d.read_at ?? null,
    moderationStatus: d.moderation_status,
    createdAt: d.created_at,
    replyToMessageId: d.reply_to_message_id ?? null,
    attachments: Array.isArray(d.attachments) ? d.attachments : [],
    linkPreview: d.link_preview ?? null,
    isEdited: Boolean(d.is_edited),
    editedAt: d.edited_at ?? null
  };
}

function mapCommunity(r: any): RawCommunityRecord {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description || '',
    category: r.category || 'general',
    privacy: r.privacy === 'private' ? 'private' : 'public',
    rules: Array.isArray(r.rules) ? r.rules : [],
    tags: Array.isArray(r.tags) ? r.tags : [],
    avatarUrl: r.avatar_url ?? null,
    coverUrl: r.cover_url ?? null,
    createdBy: r.created_by,
    moderationStatus: r.moderation_status || 'active',
    memberCount: Number(r.member_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapCommunityMember(r: any): RawCommunityMemberRecord {
  return {
    communityId: r.community_id,
    userId: r.user_id,
    role: r.role || 'member',
    status: r.status || 'active',
    bannedReason: r.banned_reason ?? null,
    bannedUntil: r.banned_until ?? null,
    joinedAt: r.joined_at,
    updatedAt: r.updated_at
  };
}

function mapCollection(r: any): RawCollectionRecord {
  return {
    id: r.id,
    ownerId: r.owner_id,
    title: r.title,
    description: r.description || '',
    visibility: r.visibility || 'public',
    isCollaborative: Boolean(r.is_collaborative),
    coverUrl: r.cover_url ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapEvent(r: any): RawEventRecord {
  return {
    id: r.id,
    hostId: r.host_id,
    communityId: r.community_id ?? null,
    title: r.title,
    description: r.description || '',
    eventType: r.event_type || 'discussion',
    privacy: r.privacy || 'public',
    startsAt: r.starts_at,
    endsAt: r.ends_at ?? null,
    timezone: r.timezone || 'UTC',
    contentRef: r.content_ref ?? null,
    watchPartyRoomCode: r.watch_party_room_code ?? null,
    moderationStatus: r.moderation_status || 'active',
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

// =============================================================================
// SUPABASE PRODUCTION REPOSITORY
// =============================================================================

export class SupabaseSocialRepository implements SocialRepository {
  private url: string | null;
  private serviceKey: string | null;
  private client: SupabaseClient | null = null;

  constructor() {
    const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const rawKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    const looksLikePublishable =
      rawKey.startsWith('sb_publishable_') || rawKey.includes('mock') || rawKey.length < 20;
    this.url = rawUrl ? rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '') : null;
    this.serviceKey = rawKey && !looksLikePublishable ? rawKey : null;
    if (this.url && this.serviceKey) {
      this.client = createClient(this.url, this.serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false }
      });
    }
  }

  private db(): SupabaseClient {
    if (!this.client) {
      throw new SocialError(
        503,
        'SOCIAL_DB_NOT_CONFIGURED',
        'ULTRA+ Social requires a server-side SUPABASE_SERVICE_ROLE_KEY before live data can be stored or loaded.'
      );
    }
    return this.client;
  }

  private isMissingSchemaErr(err: any): boolean {
    const code = String(err?.code || '');
    const msg = String(err?.message || '');
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      code === 'PGRST204' ||
      code === '42703' ||
      msg.includes('Could not find the table')
    );
  }

  private handleError(err: any, context: string): never {
    const code = String(err?.code || '');
    const msg = String(err?.message || 'Database request failed');
    if (this.isMissingSchemaErr(err)) {
      throw new SocialError(
        503,
        'SOCIAL_SCHEMA_NOT_APPLIED',
        'ULTRA+ Social database schema migration is not fully applied yet. Run the SQL migrations in Supabase first.'
      );
    }
    if (code === '23505') {
      throw new SocialError(409, 'SOCIAL_CONFLICT', 'A record with that unique value already exists.');
    }
    throw new SocialError(500, 'SOCIAL_DB_ERROR', `${context}: ${msg}`);
  }

  async getHealth(): Promise<SocialDbHealth> {
    if (!this.client) {
      return {
        serviceRoleConfigured: false,
        schemaReady: false,
        v2SchemaReady: false,
        supabaseUrl: this.url,
        detail: 'Missing server-side SUPABASE_SERVICE_ROLE_KEY environment variable.'
      };
    }
    const { error } = await this.client.from('social_release_config').select('id').eq('id', 1).maybeSingle();
    if (error) {
      return {
        serviceRoleConfigured: true,
        schemaReady: false,
        v2SchemaReady: false,
        supabaseUrl: this.url,
        detail: error.message || 'Social tables not found in Supabase.'
      };
    }
    const { error: v2Err } = await this.client.from('social_communities').select('id').limit(1);
    return {
      serviceRoleConfigured: true,
      schemaReady: true,
      v2SchemaReady: !v2Err,
      supabaseUrl: this.url,
      detail: !v2Err
        ? 'Supabase Social 2.0 schema connected.'
        : 'Base Social schema connected (run 2026_ultra_community_2_0.sql for full Community 2.0 features).'
    };
  }

  async getReleaseConfig(): Promise<SocialReleaseConfig> {
    const { data, error } = await this.db().from('social_release_config').select('*').eq('id', 1).single();
    if (error) this.handleError(error, 'Failed loading release config');
    return mapReleaseConfig(data);
  }

  async updateReleaseConfig(
    patch: Partial<SocialReleaseConfig>,
    updatedBy: string | null
  ): Promise<SocialReleaseConfig> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString(), updated_by: updatedBy };
    if (patch.releaseState !== undefined) dbPatch.release_state = patch.releaseState;
    if (patch.socialEnabled !== undefined) dbPatch.social_enabled = patch.socialEnabled;
    if (patch.betaEnabled !== undefined) dbPatch.beta_enabled = patch.betaEnabled;
    if (patch.maintenanceMode !== undefined) dbPatch.maintenance_mode = patch.maintenanceMode;
    if (patch.launchApproved !== undefined) dbPatch.launch_approved = patch.launchApproved;
    if (patch.scheduledLaunchAt !== undefined) dbPatch.scheduled_launch_at = patch.scheduledLaunchAt;
    if (patch.launchTimezone !== undefined) dbPatch.launch_timezone = patch.launchTimezone;
    if (patch.rolloutPercent !== undefined) dbPatch.rollout_percent = patch.rolloutPercent;
    if (patch.liveAnnouncementEnabled !== undefined) dbPatch.live_announcement_enabled = patch.liveAnnouncementEnabled;
    if (patch.liveAnnouncementText !== undefined) dbPatch.live_announcement_text = patch.liveAnnouncementText;
    if (patch.featureFlags !== undefined) dbPatch.feature_flags = patch.featureFlags;
    if (patch.feedbackOpen !== undefined) dbPatch.feedback_open = patch.feedbackOpen;
    if (patch.feedbackPublicResults !== undefined) dbPatch.feedback_public_results = patch.feedbackPublicResults;
    if (patch.feedbackMinVotes !== undefined) dbPatch.feedback_min_votes = patch.feedbackMinVotes;
    if (patch.feedbackPositiveThreshold !== undefined)
      dbPatch.feedback_positive_threshold = patch.feedbackPositiveThreshold;
    if (patch.feedbackNegativeThreshold !== undefined)
      dbPatch.feedback_negative_threshold = patch.feedbackNegativeThreshold;
    if (patch.decisionNote !== undefined) dbPatch.decision_note = patch.decisionNote;
    if (patch.delayReason !== undefined) dbPatch.delay_reason = patch.delayReason;

    const { data, error } = await this.db().from('social_release_config').update(dbPatch).eq('id', 1).select('*').single();
    if (error) this.handleError(error, 'Failed updating release config');
    return mapReleaseConfig(data);
  }

  async getBetaTester(userId: string): Promise<SocialBetaTester | null> {
    const { data, error } = await this.db().from('social_beta_testers').select('*').eq('user_id', userId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading beta tester');
    if (!data) return null;
    return {
      userId: data.user_id,
      role: data.role,
      status: data.status,
      notes: data.notes ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async listBetaTesters(): Promise<SocialBetaTester[]> {
    const { data, error } = await this.db().from('social_beta_testers').select('*').order('created_at', { ascending: false });
    if (error) this.handleError(error, 'Failed listing beta testers');
    return (data || []).map((r: any) => ({
      userId: r.user_id,
      role: r.role,
      status: r.status,
      notes: r.notes ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
  }

  async upsertBetaTester(entry: {
    userId: string;
    role: 'tester' | 'moderator' | 'admin';
    status: 'invited' | 'active' | 'revoked';
    notes: string | null;
    grantedBy: string | null;
  }): Promise<SocialBetaTester> {
    const { data, error } = await this.db()
      .from('social_beta_testers')
      .upsert({
        user_id: entry.userId,
        role: entry.role,
        status: entry.status,
        notes: entry.notes,
        granted_by: entry.grantedBy,
        updated_at: new Date().toISOString()
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed saving beta tester');
    return {
      userId: data.user_id,
      role: data.role,
      status: data.status,
      notes: data.notes ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async getProfile(userId: string): Promise<SocialProfile | null> {
    const { data, error } = await this.db().from('social_profiles').select('*').eq('user_id', userId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading profile');
    return data ? mapProfile(data) : null;
  }

  async getProfileByHandle(handle: string): Promise<SocialProfile | null> {
    const { data, error } = await this.db().from('social_profiles').select('*').ilike('handle', handle).maybeSingle();
    if (error) this.handleError(error, 'Failed loading profile by handle');
    return data ? mapProfile(data) : null;
  }

  async getProfilesByIds(userIds: string[]): Promise<Map<string, SocialProfile>> {
    const map = new Map<string, SocialProfile>();
    if (userIds.length === 0) return map;
    const unique = Array.from(new Set(userIds));
    const { data, error } = await this.db().from('social_profiles').select('*').in('user_id', unique);
    if (error) this.handleError(error, 'Failed loading profiles');
    for (const row of data || []) map.set(row.user_id, mapProfile(row));
    return map;
  }

  async listProfiles(search?: string, limit = 25): Promise<SocialProfile[]> {
    let q = this.db().from('social_profiles').select('*').eq('status', 'active').limit(limit);
    if (search && search.trim()) {
      const safe = search.trim().replace(/[%,()]/g, '');
      q = q.or(`handle.ilike.%${safe}%,display_name.ilike.%${safe}%,bio.ilike.%${safe}%`);
    }
    const { data, error } = await q;
    if (error) this.handleError(error, 'Failed searching profiles');
    return (data || []).map(mapProfile);
  }

  async upsertProfile(
    profile: Omit<
      SocialProfile,
      | 'followerCount'
      | 'followingCount'
      | 'postCount'
      | 'viewerIsFollowing'
      | 'viewerHasPendingRequest'
      | 'viewerIsMuted'
      | 'viewerHasBlocked'
    >
  ): Promise<SocialProfile> {
    const payload: Record<string, unknown> = {
      user_id: profile.userId,
      handle: profile.handle,
      display_name: profile.displayName,
      bio: profile.bio,
      avatar_url: profile.avatarUrl,
      cover_url: profile.coverUrl,
      is_private: profile.isPrivate,
      who_can_follow: profile.whoCanFollow,
      who_can_message: profile.whoCanMessage,
      who_can_call: profile.whoCanCall,
      who_can_see_posts: profile.whoCanSeePosts,
      who_can_see_stories: profile.whoCanSeeStories,
      who_can_mention: profile.whoCanMention,
      who_can_find: profile.whoCanFind,
      discoverable: profile.discoverable,
      hide_activity_status: profile.hideActivityStatus,
      notification_prefs: profile.notificationPrefs,
      status: profile.status,
      suspended_until: profile.suspendedUntil,
      restriction_reason: profile.restrictionReason,
      updated_at: new Date().toISOString()
    };
    if (profile.interests !== undefined) payload.interests = profile.interests;
    if (profile.favoriteGenres !== undefined) payload.favorite_genres = profile.favoriteGenres;
    if (profile.favoriteTitles !== undefined) payload.favorite_titles = profile.favoriteTitles;
    if (profile.themeConfig !== undefined) payload.theme_config = profile.themeConfig;
    if (profile.isCreator !== undefined) payload.is_creator = profile.isCreator;
    if (profile.creatorTagline !== undefined) payload.creator_tagline = profile.creatorTagline;
    if (profile.creatorLinks !== undefined) payload.creator_links = profile.creatorLinks;
    if (profile.featuredPostIds !== undefined) payload.featured_post_ids = profile.featuredPostIds;
    if (profile.feedPreferences !== undefined) payload.feed_preferences = profile.feedPreferences;

    let res = await this.db().from('social_profiles').upsert(payload).select('*').single();
    // Graceful fallback if Community 2.0 columns aren't migrated yet
    if (res.error && this.isMissingSchemaErr(res.error)) {
      delete payload.interests;
      delete payload.favorite_genres;
      delete payload.favorite_titles;
      delete payload.theme_config;
      delete payload.is_creator;
      delete payload.creator_tagline;
      delete payload.creator_links;
      delete payload.featured_post_ids;
      delete payload.feed_preferences;
      res = await this.db().from('social_profiles').upsert(payload).select('*').single();
    }
    if (res.error) this.handleError(res.error, 'Failed saving profile');
    return mapProfile(res.data);
  }

  async updateProfileStatus(
    userId: string,
    status: SocialAccountStatus,
    suspendedUntil: string | null,
    reason: string | null
  ): Promise<SocialProfile | null> {
    const { data, error } = await this.db()
      .from('social_profiles')
      .update({
        status,
        suspended_until: suspendedUntil,
        restriction_reason: reason,
        updated_at: new Date().toISOString()
      })
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating profile status');
    return data ? mapProfile(data) : null;
  }

  async isFollowing(followerId: string, followingId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_follows')
      .select('follower_id')
      .eq('follower_id', followerId)
      .eq('following_id', followingId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed checking follow');
    return Boolean(data);
  }

  async follow(followerId: string, followingId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_follows')
      .upsert({ follower_id: followerId, following_id: followingId });
    if (error) this.handleError(error, 'Failed creating follow');
  }

  async unfollow(followerId: string, followingId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', followingId);
    if (error) this.handleError(error, 'Failed removing follow');
  }

  async getFollowingIds(userId: string): Promise<string[]> {
    const { data, error } = await this.db().from('social_follows').select('following_id').eq('follower_id', userId);
    if (error) this.handleError(error, 'Failed loading following');
    return (data || []).map((r: any) => r.following_id);
  }

  async getFollowerIds(userId: string): Promise<string[]> {
    const { data, error } = await this.db().from('social_follows').select('follower_id').eq('following_id', userId);
    if (error) this.handleError(error, 'Failed loading followers');
    return (data || []).map((r: any) => r.follower_id);
  }

  async getFollowRequest(requesterId: string, targetId: string): Promise<RawFollowRequestRecord | null> {
    const { data, error } = await this.db()
      .from('social_follow_requests')
      .select('*')
      .eq('requester_id', requesterId)
      .eq('target_id', targetId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed loading follow request');
    return data
      ? {
          id: data.id,
          requesterId: data.requester_id,
          targetId: data.target_id,
          status: data.status,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async getFollowRequestById(id: string): Promise<RawFollowRequestRecord | null> {
    const { data, error } = await this.db().from('social_follow_requests').select('*').eq('id', id).maybeSingle();
    if (error) this.handleError(error, 'Failed loading follow request');
    return data
      ? {
          id: data.id,
          requesterId: data.requester_id,
          targetId: data.target_id,
          status: data.status,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async listIncomingFollowRequests(targetId: string): Promise<RawFollowRequestRecord[]> {
    const { data, error } = await this.db()
      .from('social_follow_requests')
      .select('*')
      .eq('target_id', targetId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) this.handleError(error, 'Failed loading follow requests');
    return (data || []).map((d: any) => ({
      id: d.id,
      requesterId: d.requester_id,
      targetId: d.target_id,
      status: d.status,
      createdAt: d.created_at,
      updatedAt: d.updated_at
    }));
  }

  async upsertFollowRequest(
    requesterId: string,
    targetId: string,
    status: RawFollowRequestRecord['status']
  ): Promise<RawFollowRequestRecord> {
    const { data, error } = await this.db()
      .from('social_follow_requests')
      .upsert(
        {
          requester_id: requesterId,
          target_id: targetId,
          status,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'requester_id,target_id' }
      )
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed saving follow request');
    return {
      id: data.id,
      requesterId: data.requester_id,
      targetId: data.target_id,
      status: data.status,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async updateFollowRequestStatus(
    id: string,
    status: RawFollowRequestRecord['status']
  ): Promise<RawFollowRequestRecord | null> {
    const { data, error } = await this.db()
      .from('social_follow_requests')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating follow request');
    return data
      ? {
          id: data.id,
          requesterId: data.requester_id,
          targetId: data.target_id,
          status: data.status,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async isBlockedEitherWay(uidA: string, uidB: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_blocks')
      .select('blocker_id')
      .or(`and(blocker_id.eq.${uidA},blocked_id.eq.${uidB}),and(blocker_id.eq.${uidB},blocked_id.eq.${uidA})`)
      .limit(1);
    if (error) this.handleError(error, 'Failed checking block');
    return Boolean(data && data.length > 0);
  }

  async listBlockedIds(blockerId: string): Promise<string[]> {
    const { data, error } = await this.db().from('social_blocks').select('blocked_id').eq('blocker_id', blockerId);
    if (error) this.handleError(error, 'Failed loading blocked users');
    return (data || []).map((r: any) => r.blocked_id);
  }

  async listAllBlockPairsInvolving(userId: string): Promise<Set<string>> {
    const { data, error } = await this.db()
      .from('social_blocks')
      .select('blocker_id,blocked_id')
      .or(`blocker_id.eq.${userId},blocked_id.eq.${userId}`);
    if (error) this.handleError(error, 'Failed loading blocks');
    const set = new Set<string>();
    for (const r of data || []) {
      set.add(r.blocker_id === userId ? r.blocked_id : r.blocker_id);
    }
    return set;
  }

  async block(blockerId: string, blockedId: string): Promise<void> {
    const { error } = await this.db().from('social_blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId });
    if (error) this.handleError(error, 'Failed blocking user');
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_blocks')
      .delete()
      .eq('blocker_id', blockerId)
      .eq('blocked_id', blockedId);
    if (error) this.handleError(error, 'Failed unblocking user');
  }

  async listMutedIds(muterId: string): Promise<string[]> {
    const { data, error } = await this.db().from('social_mutes').select('muted_id').eq('muter_id', muterId);
    if (error) this.handleError(error, 'Failed loading muted users');
    return (data || []).map((r: any) => r.muted_id);
  }

  async mute(muterId: string, mutedId: string): Promise<void> {
    const { error } = await this.db().from('social_mutes').upsert({ muter_id: muterId, muted_id: mutedId });
    if (error) this.handleError(error, 'Failed muting user');
  }

  async unmute(muterId: string, mutedId: string): Promise<void> {
    const { error } = await this.db().from('social_mutes').delete().eq('muter_id', muterId).eq('muted_id', mutedId);
    if (error) this.handleError(error, 'Failed unmuting user');
  }

  async createPost(
    post: Omit<RawSocialPostRecord, 'id' | 'isEdited' | 'editedAt' | 'createdAt' | 'updatedAt'>
  ): Promise<RawSocialPostRecord> {
    const row: Record<string, unknown> = {
      author_id: post.authorId,
      post_type: post.postType,
      body: post.body,
      content_ref: post.contentRef,
      poll_question: post.pollQuestion,
      poll_options: post.pollOptions,
      poll_ends_at: post.pollEndsAt,
      visibility: post.visibility,
      moderation_status: post.moderationStatus
    };
    if (post.communityId !== undefined) row.community_id = post.communityId;
    if (post.rating !== undefined) row.rating = post.rating;
    if (post.isSpoiler !== undefined) row.is_spoiler = post.isSpoiler;
    if (post.spoilerLabel !== undefined) row.spoiler_label = post.spoilerLabel;
    if (post.hashtags !== undefined) row.hashtags = post.hashtags;
    if (post.externalLink !== undefined) row.external_link = post.externalLink;
    if (post.watchPartyInvite !== undefined) row.watch_party_invite = post.watchPartyInvite;
    if (post.quotedPostId !== undefined) row.quoted_post_id = post.quotedPostId;
    if (post.repostedPostId !== undefined) row.reposted_post_id = post.repostedPostId;
    if (post.publicationStatus !== undefined) row.publication_status = post.publicationStatus;
    if (post.scheduledFor !== undefined) row.scheduled_for = post.scheduledFor;
    if (post.isPinned !== undefined) row.is_pinned = post.isPinned;
    if (post.isAnnouncement !== undefined) row.is_announcement = post.isAnnouncement;

    const { data, error } = await this.db().from('social_posts').insert(row).select('*').single();
    if (error) this.handleError(error, 'Failed creating post');
    return mapPost(data);
  }

  async getPost(postId: string): Promise<RawSocialPostRecord | null> {
    const { data, error } = await this.db().from('social_posts').select('*').eq('id', postId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading post');
    return data ? mapPost(data) : null;
  }

  async listPosts(options: {
    authorId?: string;
    communityId?: string;
    publicationStatus?: 'published' | 'draft' | 'scheduled';
    limit?: number;
    beforeIso?: string;
    includeModerated?: boolean;
  }): Promise<RawSocialPostRecord[]> {
    let q = this.db()
      .from('social_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(options.limit || 25);
    if (options.authorId) q = q.eq('author_id', options.authorId);
    if (options.communityId) q = q.eq('community_id', options.communityId);
    if (options.publicationStatus) q = q.eq('publication_status', options.publicationStatus);
    if (!options.includeModerated) q = q.eq('moderation_status', 'active');
    if (options.beforeIso) q = q.lt('created_at', options.beforeIso);
    let res = await q;
    if (res.error && options.publicationStatus && this.isMissingSchemaErr(res.error)) {
      let fallback = this.db()
        .from('social_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(options.limit || 25);
      if (options.authorId) fallback = fallback.eq('author_id', options.authorId);
      if (!options.includeModerated) fallback = fallback.eq('moderation_status', 'active');
      if (options.beforeIso) fallback = fallback.lt('created_at', options.beforeIso);
      res = await fallback;
    }
    if (res.error) this.handleError(res.error, 'Failed listing posts');
    return (res.data || []).map(mapPost);
  }

  async updatePost(
    postId: string,
    patch: Partial<
      Pick<
        RawSocialPostRecord,
        | 'body'
        | 'visibility'
        | 'contentRef'
        | 'moderationStatus'
        | 'isEdited'
        | 'editedAt'
        | 'rating'
        | 'isSpoiler'
        | 'spoilerLabel'
        | 'hashtags'
        | 'externalLink'
        | 'publicationStatus'
        | 'scheduledFor'
        | 'isPinned'
        | 'isAnnouncement'
      >
    >
  ): Promise<RawSocialPostRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.body !== undefined) dbPatch.body = patch.body;
    if (patch.visibility !== undefined) dbPatch.visibility = patch.visibility;
    if (patch.contentRef !== undefined) dbPatch.content_ref = patch.contentRef;
    if (patch.moderationStatus !== undefined) dbPatch.moderation_status = patch.moderationStatus;
    if (patch.isEdited !== undefined) dbPatch.is_edited = patch.isEdited;
    if (patch.editedAt !== undefined) dbPatch.edited_at = patch.editedAt;
    if (patch.rating !== undefined) dbPatch.rating = patch.rating;
    if (patch.isSpoiler !== undefined) dbPatch.is_spoiler = patch.isSpoiler;
    if (patch.spoilerLabel !== undefined) dbPatch.spoiler_label = patch.spoilerLabel;
    if (patch.hashtags !== undefined) dbPatch.hashtags = patch.hashtags;
    if (patch.externalLink !== undefined) dbPatch.external_link = patch.externalLink;
    if (patch.publicationStatus !== undefined) dbPatch.publication_status = patch.publicationStatus;
    if (patch.scheduledFor !== undefined) dbPatch.scheduled_for = patch.scheduledFor;
    if (patch.isPinned !== undefined) dbPatch.is_pinned = patch.isPinned;
    if (patch.isAnnouncement !== undefined) dbPatch.is_announcement = patch.isAnnouncement;

    const { data, error } = await this.db().from('social_posts').update(dbPatch).eq('id', postId).select('*').maybeSingle();
    if (error) this.handleError(error, 'Failed updating post');
    return data ? mapPost(data) : null;
  }

  async deletePost(postId: string): Promise<void> {
    const { error } = await this.db().from('social_posts').delete().eq('id', postId);
    if (error) this.handleError(error, 'Failed deleting post');
  }

  async addPostMedia(media: {
    postId: string;
    ownerId: string;
    storagePath: string;
    mimeType: string;
    byteSize: number;
    altText: string;
    mediaKind?: 'image' | 'video';
    sortOrder?: number;
  }): Promise<SocialPostMedia> {
    const payload: Record<string, unknown> = {
      post_id: media.postId,
      owner_id: media.ownerId,
      storage_path: media.storagePath,
      mime_type: media.mimeType,
      byte_size: media.byteSize,
      alt_text: media.altText,
      media_kind: media.mediaKind || (media.mimeType.startsWith('video/') ? 'video' : 'image'),
      sort_order: media.sortOrder ?? 0
    };
    let res = await this.db().from('social_post_media').insert(payload).select('*').single();
    if (res.error && this.isMissingSchemaErr(res.error)) {
      delete payload.media_kind;
      delete payload.sort_order;
      res = await this.db().from('social_post_media').insert(payload).select('*').single();
    }
    if (res.error) this.handleError(res.error, 'Failed attaching post media');
    const url = await this.getSignedMediaUrl('social-post-media', res.data.storage_path);
    return {
      id: res.data.id,
      url,
      mimeType: res.data.mime_type,
      byteSize: res.data.byte_size,
      altText: res.data.alt_text || '',
      mediaKind: res.data.media_kind || (String(res.data.mime_type).startsWith('video/') ? 'video' : 'image'),
      sortOrder: Number(res.data.sort_order || 0)
    };
  }

  async getPostMedia(postIds: string[]): Promise<Map<string, SocialPostMedia[]>> {
    const map = new Map<string, SocialPostMedia[]>();
    if (postIds.length === 0) return map;
    const { data, error } = await this.db()
      .from('social_post_media')
      .select('*')
      .in('post_id', postIds)
      .order('sort_order', { ascending: true });
    if (error) this.handleError(error, 'Failed loading post media');
    for (const row of data || []) {
      const url = await this.getSignedMediaUrl('social-post-media', row.storage_path);
      const list = map.get(row.post_id) || [];
      list.push({
        id: row.id,
        url,
        mimeType: row.mime_type,
        byteSize: row.byte_size,
        altText: row.alt_text || '',
        mediaKind: row.media_kind || (String(row.mime_type).startsWith('video/') ? 'video' : 'image'),
        sortOrder: Number(row.sort_order || 0)
      });
      map.set(row.post_id, list);
    }
    return map;
  }

  async uploadPrivateMedia(
    bucket: SocialStorageBucket,
    path: string,
    bytes: Buffer,
    mimeType: string
  ): Promise<string> {
    const { error } = await this.db().storage.from(bucket).upload(path, bytes, { contentType: mimeType, upsert: false });
    if (error) this.handleError(error, 'Failed uploading media');
    return path;
  }

  async getSignedMediaUrl(bucket: SocialStorageBucket, path: string, expiresInSec = 3600): Promise<string> {
    const { data, error } = await this.db().storage.from(bucket).createSignedUrl(path, expiresInSec);
    if (error || !data?.signedUrl) this.handleError(error || new Error('Missing signed URL'), 'Failed signing media URL');
    return data.signedUrl;
  }

  async deletePrivateMedia(bucket: SocialStorageBucket, path: string): Promise<void> {
    await this.db().storage.from(bucket).remove([path]);
  }

  async createSignedUploadUrl(
    bucket: SocialStorageBucket,
    path: string
  ): Promise<{ signedUrl: string; token: string; path: string }> {
    const { data, error } = await this.db().storage.from(bucket).createSignedUploadUrl(path);
    if (error || !data) this.handleError(error || new Error('Failed generating signed upload URL'), 'Failed signing upload URL');
    return { signedUrl: data.signedUrl, token: data.token, path: data.path };
  }

  async getPollVotes(postId: string): Promise<{ userId: string; optionId: string }[]> {
    const { data, error } = await this.db().from('social_poll_votes').select('user_id,option_id').eq('post_id', postId);
    if (error) this.handleError(error, 'Failed loading poll votes');
    return (data || []).map((r: any) => ({ userId: r.user_id, optionId: r.option_id }));
  }

  async castPollVote(postId: string, userId: string, optionId: string): Promise<void> {
    const { error } = await this.db().from('social_poll_votes').upsert({ post_id: postId, user_id: userId, option_id: optionId });
    if (error) this.handleError(error, 'Failed recording poll vote');
  }

  async getPostLikeCount(postId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_post_likes')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    if (error) this.handleError(error, 'Failed counting likes');
    return count || 0;
  }

  async hasLikedPost(postId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_post_likes')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed checking like');
    return Boolean(data);
  }

  async setPostLike(postId: string, userId: string, liked: boolean): Promise<void> {
    if (liked) {
      const { error } = await this.db().from('social_post_likes').upsert({ post_id: postId, user_id: userId });
      if (error) this.handleError(error, 'Failed liking post');
    } else {
      const { error } = await this.db().from('social_post_likes').delete().eq('post_id', postId).eq('user_id', userId);
      if (error) this.handleError(error, 'Failed unliking post');
    }
  }

  async hasSavedPost(postId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_post_saves')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed checking save');
    return Boolean(data);
  }

  async setPostSave(postId: string, userId: string, saved: boolean): Promise<void> {
    if (saved) {
      const { error } = await this.db().from('social_post_saves').upsert({ post_id: postId, user_id: userId });
      if (error) this.handleError(error, 'Failed saving post');
    } else {
      const { error } = await this.db().from('social_post_saves').delete().eq('post_id', postId).eq('user_id', userId);
      if (error) this.handleError(error, 'Failed unsaving post');
    }
  }

  async getSavedPostIds(userId: string): Promise<string[]> {
    const { data, error } = await this.db()
      .from('social_post_saves')
      .select('post_id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) this.handleError(error, 'Failed loading saved posts');
    return (data || []).map((r: any) => r.post_id);
  }

  async getHiddenPostIds(userId: string): Promise<Set<string>> {
    const { data, error } = await this.db().from('social_hidden_posts').select('post_id').eq('user_id', userId);
    if (error) this.handleError(error, 'Failed loading hidden posts');
    return new Set((data || []).map((r: any) => r.post_id));
  }

  async hidePost(postId: string, userId: string): Promise<void> {
    const { error } = await this.db().from('social_hidden_posts').upsert({ post_id: postId, user_id: userId });
    if (error) this.handleError(error, 'Failed hiding post');
  }

  async createComment(
    comment: Omit<RawSocialCommentRecord, 'id' | 'isEdited' | 'editedAt' | 'createdAt' | 'updatedAt'>
  ): Promise<RawSocialCommentRecord> {
    const { data, error } = await this.db()
      .from('social_comments')
      .insert({
        post_id: comment.postId,
        author_id: comment.authorId,
        parent_comment_id: comment.parentCommentId,
        body: comment.body,
        moderation_status: comment.moderationStatus
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating comment');
    return mapComment(data);
  }

  async getComment(commentId: string): Promise<RawSocialCommentRecord | null> {
    const { data, error } = await this.db().from('social_comments').select('*').eq('id', commentId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading comment');
    return data ? mapComment(data) : null;
  }

  async listCommentsByPost(postId: string): Promise<RawSocialCommentRecord[]> {
    const { data, error } = await this.db()
      .from('social_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true });
    if (error) this.handleError(error, 'Failed listing comments');
    return (data || []).map(mapComment);
  }

  async getCommentCount(postId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_comments')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId)
      .eq('moderation_status', 'active');
    if (error) this.handleError(error, 'Failed counting comments');
    return count || 0;
  }

  async updateComment(
    commentId: string,
    patch: Partial<Pick<RawSocialCommentRecord, 'body' | 'moderationStatus' | 'isEdited' | 'editedAt'>>
  ): Promise<RawSocialCommentRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.body !== undefined) dbPatch.body = patch.body;
    if (patch.moderationStatus !== undefined) dbPatch.moderation_status = patch.moderationStatus;
    if (patch.isEdited !== undefined) dbPatch.is_edited = patch.isEdited;
    if (patch.editedAt !== undefined) dbPatch.edited_at = patch.editedAt;
    const { data, error } = await this.db().from('social_comments').update(dbPatch).eq('id', commentId).select('*').maybeSingle();
    if (error) this.handleError(error, 'Failed updating comment');
    return data ? mapComment(data) : null;
  }

  async deleteComment(commentId: string): Promise<void> {
    const { error } = await this.db().from('social_comments').delete().eq('id', commentId);
    if (error) this.handleError(error, 'Failed deleting comment');
  }

  async getCommentLikeCount(commentId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_comment_likes')
      .select('*', { count: 'exact', head: true })
      .eq('comment_id', commentId);
    if (error) this.handleError(error, 'Failed counting comment likes');
    return count || 0;
  }

  async hasLikedComment(commentId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_comment_likes')
      .select('comment_id')
      .eq('comment_id', commentId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed checking comment like');
    return Boolean(data);
  }

  async setCommentLike(commentId: string, userId: string, liked: boolean): Promise<void> {
    if (liked) {
      const { error } = await this.db().from('social_comment_likes').upsert({ comment_id: commentId, user_id: userId });
      if (error) this.handleError(error, 'Failed liking comment');
    } else {
      const { error } = await this.db().from('social_comment_likes').delete().eq('comment_id', commentId).eq('user_id', userId);
      if (error) this.handleError(error, 'Failed unliking comment');
    }
  }

  async hideComment(commentId: string, userId: string): Promise<void> {
    const { error } = await this.db().from('social_hidden_comments').upsert({ comment_id: commentId, user_id: userId });
    if (error) this.handleError(error, 'Failed hiding comment');
  }

  async getHiddenCommentIds(userId: string): Promise<Set<string>> {
    const { data, error } = await this.db().from('social_hidden_comments').select('comment_id').eq('user_id', userId);
    if (error) this.handleError(error, 'Failed loading hidden comments');
    return new Set((data || []).map((r: any) => r.comment_id));
  }

  async createStory(
    story: Omit<RawSocialStoryRecord, 'id' | 'createdAt' | 'expiresAt'>,
    nowIso: string
  ): Promise<RawSocialStoryRecord> {
    const expiresAt = new Date(Date.parse(nowIso) + 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await this.db()
      .from('social_stories')
      .insert({
        author_id: story.authorId,
        story_type: story.storyType,
        caption: story.caption,
        background_style: story.backgroundStyle,
        visibility: story.visibility,
        moderation_status: story.moderationStatus,
        created_at: nowIso,
        expires_at: expiresAt
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating story');
    return mapStory(data);
  }

  async getStory(storyId: string): Promise<RawSocialStoryRecord | null> {
    const { data, error } = await this.db().from('social_stories').select('*').eq('id', storyId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading story');
    return data ? mapStory(data) : null;
  }

  async listActiveStories(nowIso: string, authorId?: string): Promise<RawSocialStoryRecord[]> {
    let q = this.db()
      .from('social_stories')
      .select('*')
      .eq('moderation_status', 'active')
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false });
    if (authorId) q = q.eq('author_id', authorId);
    const { data, error } = await q;
    if (error) this.handleError(error, 'Failed listing active stories');
    return (data || []).map(mapStory);
  }

  async deleteStory(storyId: string): Promise<void> {
    const { error } = await this.db().from('social_stories').delete().eq('id', storyId);
    if (error) this.handleError(error, 'Failed deleting story');
  }

  async addStoryMedia(media: {
    storyId: string;
    ownerId: string;
    storagePath: string;
    mimeType: string;
    byteSize: number;
    durationSeconds?: number | null;
  }): Promise<void> {
    const { error } = await this.db().from('social_story_media').insert({
      story_id: media.storyId,
      owner_id: media.ownerId,
      storage_path: media.storagePath,
      mime_type: media.mimeType,
      byte_size: media.byteSize,
      duration_seconds: media.durationSeconds ?? null
    });
    if (error) this.handleError(error, 'Failed saving story media');
  }

  async getStoryMedia(storyId: string): Promise<{ storagePath: string; mimeType: string } | null> {
    const { data, error } = await this.db()
      .from('social_story_media')
      .select('storage_path,mime_type')
      .eq('story_id', storyId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed loading story media');
    return data ? { storagePath: data.storage_path, mimeType: data.mime_type } : null;
  }

  async recordStoryView(storyId: string, viewerId: string): Promise<void> {
    const { error } = await this.db().from('social_story_views').upsert({ story_id: storyId, viewer_id: viewerId });
    if (error) this.handleError(error, 'Failed recording story view');
  }

  async getStoryViewCount(storyId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_story_views')
      .select('*', { count: 'exact', head: true })
      .eq('story_id', storyId);
    if (error) this.handleError(error, 'Failed counting story views');
    return count || 0;
  }

  async hasViewedStory(storyId: string, viewerId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_story_views')
      .select('story_id')
      .eq('story_id', storyId)
      .eq('viewer_id', viewerId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed checking story view');
    return Boolean(data);
  }

  async setStoryReaction(storyId: string, userId: string, reaction: SocialStoryReaction | null): Promise<void> {
    if (!reaction) {
      const { error } = await this.db()
        .from('social_story_reactions')
        .delete()
        .eq('story_id', storyId)
        .eq('user_id', userId);
      if (error) this.handleError(error, 'Failed removing story reaction');
    } else {
      const { error } = await this.db()
        .from('social_story_reactions')
        .upsert({ story_id: storyId, user_id: userId, reaction });
      if (error) this.handleError(error, 'Failed reacting to story');
    }
  }

  async getStoryReaction(storyId: string, userId: string): Promise<SocialStoryReaction | null> {
    const { data, error } = await this.db()
      .from('social_story_reactions')
      .select('reaction')
      .eq('story_id', storyId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed loading story reaction');
    return data?.reaction ?? null;
  }

  async addStoryReply(storyId: string, authorId: string, body: string): Promise<RawStoryReplyRecord> {
    const { data, error } = await this.db()
      .from('social_story_replies')
      .insert({ story_id: storyId, author_id: authorId, body })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed replying to story');
    return { id: data.id, storyId: data.story_id, authorId: data.author_id, body: data.body, createdAt: data.created_at };
  }

  async getStoryReplies(storyId: string): Promise<RawStoryReplyRecord[]> {
    const { data, error } = await this.db()
      .from('social_story_replies')
      .select('*')
      .eq('story_id', storyId)
      .order('created_at', { ascending: true });
    if (error) this.handleError(error, 'Failed loading story replies');
    return (data || []).map((d: any) => ({
      id: d.id,
      storyId: d.story_id,
      authorId: d.author_id,
      body: d.body,
      createdAt: d.created_at
    }));
  }

  async listStoryMutedIds(muterId: string): Promise<string[]> {
    const { data, error } = await this.db().from('social_story_mutes').select('muted_id').eq('muter_id', muterId);
    if (error) this.handleError(error, 'Failed loading story mutes');
    return (data || []).map((r: any) => r.muted_id);
  }

  async setStoryMute(muterId: string, mutedId: string, muted: boolean): Promise<void> {
    if (muted) {
      const { error } = await this.db().from('social_story_mutes').upsert({ muter_id: muterId, muted_id: mutedId });
      if (error) this.handleError(error, 'Failed muting stories');
    } else {
      const { error } = await this.db()
        .from('social_story_mutes')
        .delete()
        .eq('muter_id', muterId)
        .eq('muted_id', mutedId);
      if (error) this.handleError(error, 'Failed unmuting stories');
    }
  }

  async cleanupExpiredStoriesAndSignals(): Promise<{ deletedStories: number; deletedSignals: number }> {
    const { data, error } = await this.db().rpc('social_cleanup_expired_artifacts');
    if (error) this.handleError(error, 'Failed cleaning expired stories');
    const row = Array.isArray(data) ? data[0] : data;
    return { deletedStories: Number(row?.deleted_stories || 0), deletedSignals: Number(row?.deleted_signals || 0) };
  }

  async getOrCreateDirectConversation(
    uidA: string,
    uidB: string,
    recipientStatus: 'active' | 'request'
  ): Promise<RawConversationRecord> {
    const pairKey = [uidA, uidB].sort().join(':');
    const { data: existing, error: findErr } = await this.db()
      .from('social_conversations')
      .select('*')
      .eq('direct_pair_key', pairKey)
      .maybeSingle();
    if (findErr) this.handleError(findErr, 'Failed checking conversation');
    if (existing) {
      return mapConversation(existing);
    }
    const { data: created, error: createErr } = await this.db()
      .from('social_conversations')
      .insert({ direct_pair_key: pairKey })
      .select('*')
      .single();
    if (createErr) this.handleError(createErr, 'Failed creating conversation');
    const { error: memErr } = await this.db().from('social_conversation_members').insert([
      { conversation_id: created.id, user_id: uidA, membership_status: 'active' },
      { conversation_id: created.id, user_id: uidB, membership_status: recipientStatus }
    ]);
    if (memErr) this.handleError(memErr, 'Failed adding conversation members');
    return mapConversation(created);
  }

  async getConversation(conversationId: string): Promise<RawConversationRecord | null> {
    const { data, error } = await this.db()
      .from('social_conversations')
      .select('*')
      .eq('id', conversationId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed loading conversation');
    return data ? mapConversation(data) : null;
  }

  async getConversationMember(conversationId: string, userId: string): Promise<RawConversationMemberRecord | null> {
    const { data, error } = await this.db()
      .from('social_conversation_members')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) this.handleError(error, 'Failed loading conversation member');
    return data ? mapConversationMember(data) : null;
  }

  async getConversationMembers(conversationId: string): Promise<RawConversationMemberRecord[]> {
    const { data, error } = await this.db()
      .from('social_conversation_members')
      .select('*')
      .eq('conversation_id', conversationId);
    if (error) this.handleError(error, 'Failed loading conversation members');
    return (data || []).map(mapConversationMember);
  }

  async listConversationsForUser(userId: string): Promise<RawConversationMemberRecord[]> {
    const { data, error } = await this.db()
      .from('social_conversation_members')
      .select('*')
      .eq('user_id', userId)
      .in('membership_status', ['active', 'request']);
    if (error) this.handleError(error, 'Failed listing conversations');
    return (data || []).map(mapConversationMember);
  }

  async updateConversationMember(
    conversationId: string,
    userId: string,
    patch: Partial<Pick<RawConversationMemberRecord, 'membershipStatus' | 'lastReadAt' | 'muted' | 'role'>>
  ): Promise<void> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.membershipStatus !== undefined) dbPatch.membership_status = patch.membershipStatus;
    if (patch.lastReadAt !== undefined) dbPatch.last_read_at = patch.lastReadAt;
    if (patch.muted !== undefined) dbPatch.muted = patch.muted;
    if (patch.role !== undefined) dbPatch.role = patch.role;
    const { error } = await this.db()
      .from('social_conversation_members')
      .update(dbPatch)
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);
    if (error) this.handleError(error, 'Failed updating conversation member');
  }

  async createMessage(
    conversationId: string,
    senderId: string,
    body: string,
    extra?: {
      replyToMessageId?: string | null;
      attachments?: { storagePath: string; mimeType: string; byteSize: number; altText?: string }[];
      linkPreview?: SocialExternalLinkPreview | null;
    }
  ): Promise<RawMessageRecord> {
    const payload: Record<string, unknown> = { conversation_id: conversationId, sender_id: senderId, body };
    if (extra?.replyToMessageId) payload.reply_to_message_id = extra.replyToMessageId;
    if (extra?.attachments && extra.attachments.length > 0) payload.attachments = extra.attachments;
    if (extra?.linkPreview) payload.link_preview = extra.linkPreview;

    let res = await this.db().from('social_messages').insert(payload).select('*').single();
    if (res.error && this.isMissingSchemaErr(res.error)) {
      delete payload.reply_to_message_id;
      delete payload.attachments;
      delete payload.link_preview;
      res = await this.db().from('social_messages').insert(payload).select('*').single();
    }
    if (res.error) this.handleError(res.error, 'Failed sending message');
    const preview = (body || (extra?.attachments?.length ? 'Sent an attachment' : '')).slice(0, 120);
    await this.db()
      .from('social_conversations')
      .update({ last_message_at: res.data.created_at, last_message_preview: preview })
      .eq('id', conversationId);
    return mapMessage(res.data);
  }

  async listMessages(conversationId: string, limit = 50): Promise<RawMessageRecord[]> {
    const { data, error } = await this.db()
      .from('social_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed loading messages');
    return (data || []).reverse().map(mapMessage);
  }

  async markConversationRead(conversationId: string, readerId: string, readAtIso: string): Promise<void> {
    await this.db()
      .from('social_messages')
      .update({ read_at: readAtIso })
      .eq('conversation_id', conversationId)
      .neq('sender_id', readerId)
      .is('read_at', null);
    await this.db()
      .from('social_conversation_members')
      .update({ last_read_at: readAtIso })
      .eq('conversation_id', conversationId)
      .eq('user_id', readerId);
  }

  async getUnreadMessageCount(conversationId: string, userId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_messages')
      .select('*', { count: 'exact', head: true })
      .eq('conversation_id', conversationId)
      .neq('sender_id', userId)
      .is('read_at', null);
    if (error) this.handleError(error, 'Failed counting unread messages');
    return count || 0;
  }

  async createNotification(
    entry: Omit<RawNotificationRecord, 'id' | 'readAt' | 'createdAt'>
  ): Promise<RawNotificationRecord | null> {
    const { data, error } = await this.db()
      .from('social_notifications')
      .insert({
        recipient_id: entry.recipientId,
        actor_id: entry.actorId,
        type: entry.type,
        target_type: entry.targetType,
        target_id: entry.targetId,
        summary: entry.summary,
        dedup_key: entry.dedupKey
      })
      .select('*')
      .maybeSingle();
    if (error) {
      if (String(error.code) === '23505') return null; // deduplicated
      this.handleError(error, 'Failed creating notification');
    }
    return data
      ? {
          id: data.id,
          recipientId: data.recipient_id,
          actorId: data.actor_id,
          type: data.type,
          targetType: data.target_type,
          targetId: data.target_id,
          summary: data.summary,
          dedupKey: data.dedup_key,
          readAt: data.read_at,
          createdAt: data.created_at
        }
      : null;
  }

  async listNotifications(recipientId: string, limit = 50): Promise<RawNotificationRecord[]> {
    const { data, error } = await this.db()
      .from('social_notifications')
      .select('*')
      .eq('recipient_id', recipientId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed loading notifications');
    return (data || []).map((d: any) => ({
      id: d.id,
      recipientId: d.recipient_id,
      actorId: d.actor_id,
      type: d.type,
      targetType: d.target_type,
      targetId: d.target_id,
      summary: d.summary,
      dedupKey: d.dedup_key,
      readAt: d.read_at,
      createdAt: d.created_at
    }));
  }

  async markNotificationRead(notificationId: string, recipientId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId)
      .eq('recipient_id', recipientId);
    if (error) this.handleError(error, 'Failed marking notification read');
  }

  async markAllNotificationsRead(recipientId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('recipient_id', recipientId)
      .is('read_at', null);
    if (error) this.handleError(error, 'Failed marking notifications read');
  }

  async createCall(callerId: string, calleeId: string, callType: SocialCallType): Promise<RawCallRecord> {
    const { data, error } = await this.db()
      .from('social_call_sessions')
      .insert({ caller_id: callerId, callee_id: calleeId, call_type: callType, status: 'ringing' })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating call');
    await this.db().from('social_call_participants').insert([
      { call_id: data.id, user_id: callerId, role: 'caller', joined_at: new Date().toISOString() },
      { call_id: data.id, user_id: calleeId, role: 'callee' }
    ]);
    return {
      id: data.id,
      callerId: data.caller_id,
      calleeId: data.callee_id,
      callType: data.call_type,
      status: data.status,
      startedAt: data.started_at,
      connectedAt: data.connected_at,
      endedAt: data.ended_at,
      durationSeconds: data.duration_seconds || 0,
      endReason: data.end_reason
    };
  }

  async getCall(callId: string): Promise<RawCallRecord | null> {
    const { data, error } = await this.db().from('social_call_sessions').select('*').eq('id', callId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading call');
    return data
      ? {
          id: data.id,
          callerId: data.caller_id,
          calleeId: data.callee_id,
          callType: data.call_type,
          status: data.status,
          startedAt: data.started_at,
          connectedAt: data.connected_at,
          endedAt: data.ended_at,
          durationSeconds: data.duration_seconds || 0,
          endReason: data.end_reason
        }
      : null;
  }

  async listCallsForUser(userId: string, limit = 30): Promise<RawCallRecord[]> {
    const { data, error } = await this.db()
      .from('social_call_sessions')
      .select('*')
      .or(`caller_id.eq.${userId},callee_id.eq.${userId}`)
      .order('started_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed loading calls');
    return (data || []).map((d: any) => ({
      id: d.id,
      callerId: d.caller_id,
      calleeId: d.callee_id,
      callType: d.call_type,
      status: d.status,
      startedAt: d.started_at,
      connectedAt: d.connected_at,
      endedAt: d.ended_at,
      durationSeconds: d.duration_seconds || 0,
      endReason: d.end_reason
    }));
  }

  async updateCall(
    callId: string,
    patch: Partial<Pick<RawCallRecord, 'status' | 'connectedAt' | 'endedAt' | 'durationSeconds' | 'endReason'>>
  ): Promise<RawCallRecord | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.connectedAt !== undefined) dbPatch.connected_at = patch.connectedAt;
    if (patch.endedAt !== undefined) dbPatch.ended_at = patch.endedAt;
    if (patch.durationSeconds !== undefined) dbPatch.duration_seconds = patch.durationSeconds;
    if (patch.endReason !== undefined) dbPatch.end_reason = patch.endReason;
    const { data, error } = await this.db().from('social_call_sessions').update(dbPatch).eq('id', callId).select('*').maybeSingle();
    if (error) this.handleError(error, 'Failed updating call');
    return data
      ? {
          id: data.id,
          callerId: data.caller_id,
          calleeId: data.callee_id,
          callType: data.call_type,
          status: data.status,
          startedAt: data.started_at,
          connectedAt: data.connected_at,
          endedAt: data.ended_at,
          durationSeconds: data.duration_seconds || 0,
          endReason: data.end_reason
        }
      : null;
  }

  async addCallSignal(signal: Omit<SocialCallSignal, 'id' | 'createdAt'>): Promise<SocialCallSignal> {
    const { data, error } = await this.db()
      .from('social_call_signals')
      .insert({
        call_id: signal.callId,
        sender_id: signal.senderId,
        recipient_id: signal.recipientId,
        signal_type: signal.signalType,
        payload: signal.payload
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed sending call signal');
    return {
      id: data.id,
      callId: data.call_id,
      senderId: data.sender_id,
      recipientId: data.recipient_id,
      signalType: data.signal_type,
      payload: data.payload,
      createdAt: data.created_at
    };
  }

  async listCallSignals(callId: string, sinceIso?: string): Promise<SocialCallSignal[]> {
    let q = this.db().from('social_call_signals').select('*').eq('call_id', callId).order('created_at', { ascending: true });
    if (sinceIso) q = q.gt('created_at', sinceIso);
    const { data, error } = await q;
    if (error) this.handleError(error, 'Failed loading call signals');
    return (data || []).map((d: any) => ({
      id: d.id,
      callId: d.call_id,
      senderId: d.sender_id,
      recipientId: d.recipient_id,
      signalType: d.signal_type,
      payload: d.payload,
      createdAt: d.created_at
    }));
  }

  async createReport(
    report: Omit<RawReportRecord, 'id' | 'status' | 'resolutionNote' | 'createdAt' | 'updatedAt'>
  ): Promise<RawReportRecord> {
    const { data, error } = await this.db()
      .from('social_reports')
      .insert({
        reporter_id: report.reporterId,
        target_type: report.targetType,
        target_id: report.targetId,
        category: report.category,
        details: report.details
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating report');
    return {
      id: data.id,
      reporterId: data.reporter_id,
      targetType: data.target_type,
      targetId: data.target_id,
      category: data.category,
      details: data.details,
      status: data.status,
      resolutionNote: data.resolution_note,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async getReport(reportId: string): Promise<RawReportRecord | null> {
    const { data, error } = await this.db().from('social_reports').select('*').eq('id', reportId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading report');
    return data
      ? {
          id: data.id,
          reporterId: data.reporter_id,
          targetType: data.target_type,
          targetId: data.target_id,
          category: data.category,
          details: data.details,
          status: data.status,
          resolutionNote: data.resolution_note,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async listReports(status?: SocialReportStatus): Promise<RawReportRecord[]> {
    let q = this.db().from('social_reports').select('*').order('created_at', { ascending: false }).limit(100);
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) this.handleError(error, 'Failed listing reports');
    return (data || []).map((d: any) => ({
      id: d.id,
      reporterId: d.reporter_id,
      targetType: d.target_type,
      targetId: d.target_id,
      category: d.category,
      details: d.details,
      status: d.status,
      resolutionNote: d.resolution_note,
      createdAt: d.created_at,
      updatedAt: d.updated_at
    }));
  }

  async updateReport(
    reportId: string,
    patch: Partial<Pick<RawReportRecord, 'status' | 'resolutionNote'>>
  ): Promise<RawReportRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.resolutionNote !== undefined) dbPatch.resolution_note = patch.resolutionNote;
    const { data, error } = await this.db().from('social_reports').update(dbPatch).eq('id', reportId).select('*').maybeSingle();
    if (error) this.handleError(error, 'Failed updating report');
    return data
      ? {
          id: data.id,
          reporterId: data.reporter_id,
          targetType: data.target_type,
          targetId: data.target_id,
          category: data.category,
          details: data.details,
          status: data.status,
          resolutionNote: data.resolution_note,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async addModerationAction(action: Omit<SocialModerationAction, 'id' | 'createdAt'>): Promise<SocialModerationAction> {
    const { data, error } = await this.db()
      .from('social_moderation_actions')
      .insert({
        moderator_id: action.moderatorId,
        report_id: action.reportId,
        target_type: action.targetType,
        target_id: action.targetId,
        action_type: action.actionType,
        reason: action.reason,
        expires_at: action.expiresAt
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed logging moderation action');
    return {
      id: data.id,
      moderatorId: data.moderator_id,
      reportId: data.report_id,
      targetType: data.target_type,
      targetId: data.target_id,
      actionType: data.action_type,
      reason: data.reason,
      expiresAt: data.expires_at,
      createdAt: data.created_at
    };
  }

  async listModerationActions(limit = 50): Promise<SocialModerationAction[]> {
    const { data, error } = await this.db()
      .from('social_moderation_actions')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed listing moderation actions');
    return (data || []).map((d: any) => ({
      id: d.id,
      moderatorId: d.moderator_id,
      reportId: d.report_id,
      targetType: d.target_type,
      targetId: d.target_id,
      actionType: d.action_type,
      reason: d.reason,
      expiresAt: d.expires_at,
      createdAt: d.created_at
    }));
  }

  async getFeedbackVote(userId: string): Promise<RawFeedbackVoteRecord | null> {
    const { data, error } = await this.db().from('social_feedback_votes').select('*').eq('user_id', userId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading feedback vote');
    return data
      ? {
          userId: data.user_id,
          vote: data.vote,
          comment: data.comment ?? null,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async upsertFeedbackVote(
    userId: string,
    vote: SocialFeedbackVote,
    comment: string | null
  ): Promise<RawFeedbackVoteRecord> {
    const { data, error } = await this.db()
      .from('social_feedback_votes')
      .upsert({
        user_id: userId,
        vote,
        comment,
        updated_at: new Date().toISOString()
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed recording feedback vote');
    return {
      userId: data.user_id,
      vote: data.vote,
      comment: data.comment ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async getFeedbackTotals(): Promise<{
    likeCount: number;
    notLikeCount: number;
    totalCount: number;
    likePercent: number;
    notLikePercent: number;
  }> {
    const { data, error } = await this.db().rpc('social_get_feedback_totals');
    if (error) this.handleError(error, 'Failed calculating feedback totals');
    const row = Array.isArray(data) ? data[0] : data;
    return {
      likeCount: Number(row?.like_count || 0),
      notLikeCount: Number(row?.not_like_count || 0),
      totalCount: Number(row?.total_count || 0),
      likePercent: Number(row?.like_percent || 0),
      notLikePercent: Number(row?.not_like_percent || 0)
    };
  }

  async addAuditLog(entry: Omit<SocialAuditLog, 'id' | 'createdAt'>): Promise<SocialAuditLog> {
    const { data, error } = await this.db()
      .from('social_admin_audit_logs')
      .insert({
        actor_id: entry.actorId,
        actor_email: entry.actorEmail,
        action: entry.action,
        target_type: entry.targetType,
        target_id: entry.targetId,
        reason: entry.reason,
        before_state: entry.beforeState,
        after_state: entry.afterState
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed writing audit log');
    return {
      id: data.id,
      actorId: data.actor_id,
      actorEmail: data.actor_email,
      action: data.action,
      targetType: data.target_type,
      targetId: data.target_id,
      reason: data.reason,
      beforeState: data.before_state,
      afterState: data.after_state,
      createdAt: data.created_at
    };
  }

  async listAuditLogs(limit = 50): Promise<SocialAuditLog[]> {
    const { data, error } = await this.db()
      .from('social_admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed listing audit logs');
    return (data || []).map((d: any) => ({
      id: d.id,
      actorId: d.actor_id,
      actorEmail: d.actor_email,
      action: d.action,
      targetType: d.target_type,
      targetId: d.target_id,
      reason: d.reason,
      beforeState: d.before_state,
      afterState: d.after_state,
      createdAt: d.created_at
    }));
  }

  async addSecurityEvent(entry: {
    eventType: string;
    severity: 'info' | 'warning' | 'high';
    userId?: string | null;
    ipHash?: string | null;
    route?: string | null;
    detail?: string | null;
  }): Promise<void> {
    await this.db().from('social_security_events').insert({
      event_type: entry.eventType,
      severity: entry.severity,
      user_id: entry.userId ?? null,
      ip_hash: entry.ipHash ?? null,
      route: entry.route ?? null,
      detail: entry.detail ?? null
    });
  }

  // ===========================================================================
  // COMMUNITY 2.0 REPOSITORY METHODS
  // ===========================================================================

  async listPostReactions(postId: string): Promise<RawReactionRecord[]> {
    const { data, error } = await this.db().from('social_post_reactions').select('*').eq('post_id', postId);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading post reactions');
    }
    return (data || []).map((r: any) => ({
      targetId: r.post_id,
      userId: r.user_id,
      reactionKey: r.reaction_key,
      isCustom: Boolean(r.is_custom),
      customEmojiUrl: r.custom_emoji_url ?? null,
      createdAt: r.created_at
    }));
  }

  async togglePostReaction(
    postId: string,
    userId: string,
    reactionKey: string,
    isCustom: boolean,
    customEmojiUrl: string | null
  ): Promise<boolean> {
    const { data: existing } = await this.db()
      .from('social_post_reactions')
      .select('reaction_key')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .eq('reaction_key', reactionKey)
      .maybeSingle();

    if (existing) {
      const { error } = await this.db()
        .from('social_post_reactions')
        .delete()
        .eq('post_id', postId)
        .eq('user_id', userId)
        .eq('reaction_key', reactionKey);
      if (error) this.handleError(error, 'Failed removing reaction');
      return false;
    }

    const { error } = await this.db().from('social_post_reactions').insert({
      post_id: postId,
      user_id: userId,
      reaction_key: reactionKey,
      is_custom: isCustom,
      custom_emoji_url: customEmojiUrl
    });
    if (error) this.handleError(error, 'Failed adding reaction');
    return true;
  }

  async getPostRepostCount(postId: string): Promise<number> {
    const { count, error } = await this.db()
      .from('social_post_reposts')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    if (error) {
      if (this.isMissingSchemaErr(error)) return 0;
      this.handleError(error, 'Failed counting reposts');
    }
    return count || 0;
  }

  async hasRepostedPost(postId: string, userId: string): Promise<boolean> {
    const { data, error } = await this.db()
      .from('social_post_reposts')
      .select('post_id')
      .eq('post_id', postId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (this.isMissingSchemaErr(error)) return false;
      this.handleError(error, 'Failed checking repost');
    }
    return Boolean(data);
  }

  async setPostRepost(postId: string, userId: string, reposted: boolean): Promise<void> {
    if (reposted) {
      const { error } = await this.db().from('social_post_reposts').upsert({ post_id: postId, user_id: userId });
      if (error) this.handleError(error, 'Failed reposting');
    } else {
      const { error } = await this.db().from('social_post_reposts').delete().eq('post_id', postId).eq('user_id', userId);
      if (error) this.handleError(error, 'Failed unreposting');
    }
  }

  async incrementPostView(postId: string): Promise<void> {
    const { data } = await this.db().from('social_posts').select('view_count').eq('id', postId).maybeSingle();
    if (!data) return;
    await this.db()
      .from('social_posts')
      .update({ view_count: Number(data.view_count || 0) + 1 })
      .eq('id', postId);
  }

  async addFeedFeedback(entry: Omit<RawFeedFeedbackRecord, 'id' | 'createdAt'>): Promise<RawFeedFeedbackRecord> {
    const { data, error } = await this.db()
      .from('social_feed_feedback')
      .insert({
        user_id: entry.userId,
        post_id: entry.postId,
        topic: entry.topic,
        feedback_type: entry.feedbackType
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed saving feed feedback');
    return {
      id: data.id,
      userId: data.user_id,
      postId: data.post_id,
      topic: data.topic,
      feedbackType: data.feedback_type,
      createdAt: data.created_at
    };
  }

  async listFeedFeedback(userId: string, limit = 50): Promise<RawFeedFeedbackRecord[]> {
    const { data, error } = await this.db()
      .from('social_feed_feedback')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading feed feedback');
    }
    return (data || []).map((r: any) => ({
      id: r.id,
      userId: r.user_id,
      postId: r.post_id,
      topic: r.topic,
      feedbackType: r.feedback_type,
      createdAt: r.created_at
    }));
  }

  async listLikedPostIds(userId: string): Promise<string[]> {
    const { data, error } = await this.db()
      .from('social_post_likes')
      .select('post_id')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) this.handleError(error, 'Failed loading liked posts');
    return (data || []).map((r: any) => r.post_id);
  }

  async listCommentsByAuthor(authorId: string, limit = 40): Promise<RawSocialCommentRecord[]> {
    const { data, error } = await this.db()
      .from('social_comments')
      .select('*')
      .eq('author_id', authorId)
      .eq('moderation_status', 'active')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed listing user comments');
    return (data || []).map(mapComment);
  }

  // Stories 2.0 & Highlights
  async listStoryViewerIds(storyId: string): Promise<string[]> {
    const { data, error } = await this.db()
      .from('social_story_views')
      .select('viewer_id')
      .eq('story_id', storyId)
      .order('viewed_at', { ascending: false })
      .limit(100);
    if (error) this.handleError(error, 'Failed loading story viewers');
    return (data || []).map((r: any) => r.viewer_id);
  }

  async listHighlights(ownerId: string): Promise<RawHighlightRecord[]> {
    const { data, error } = await this.db()
      .from('social_story_highlights')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false });
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading highlights');
    }
    return (data || []).map((r: any) => ({
      id: r.id,
      ownerId: r.owner_id,
      title: r.title,
      coverUrl: r.cover_url ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
  }

  async getHighlight(highlightId: string): Promise<RawHighlightRecord | null> {
    const { data, error } = await this.db().from('social_story_highlights').select('*').eq('id', highlightId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading highlight');
    return data
      ? {
          id: data.id,
          ownerId: data.owner_id,
          title: data.title,
          coverUrl: data.cover_url ?? null,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async createHighlight(ownerId: string, title: string, coverUrl: string | null): Promise<RawHighlightRecord> {
    const { data, error } = await this.db()
      .from('social_story_highlights')
      .insert({ owner_id: ownerId, title, cover_url: coverUrl })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating highlight');
    return {
      id: data.id,
      ownerId: data.owner_id,
      title: data.title,
      coverUrl: data.cover_url ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async deleteHighlight(highlightId: string): Promise<void> {
    const { error } = await this.db().from('social_story_highlights').delete().eq('id', highlightId);
    if (error) this.handleError(error, 'Failed deleting highlight');
  }

  async listHighlightItems(highlightId: string): Promise<RawHighlightItemRecord[]> {
    const { data, error } = await this.db()
      .from('social_story_highlight_items')
      .select('*')
      .eq('highlight_id', highlightId)
      .order('sort_order', { ascending: true });
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading highlight items');
    }
    return (data || []).map((r: any) => ({
      id: r.id,
      highlightId: r.highlight_id,
      ownerId: r.owner_id,
      sourceStoryId: r.source_story_id ?? null,
      storyType: r.story_type,
      caption: r.caption || '',
      backgroundStyle: r.background_style || 'obsidian',
      mediaStoragePath: r.media_storage_path ?? null,
      mediaMimeType: r.media_mime_type ?? null,
      sortOrder: Number(r.sort_order || 0),
      createdAt: r.created_at
    }));
  }

  async addHighlightItem(item: Omit<RawHighlightItemRecord, 'id' | 'createdAt'>): Promise<RawHighlightItemRecord> {
    const { data, error } = await this.db()
      .from('social_story_highlight_items')
      .insert({
        highlight_id: item.highlightId,
        owner_id: item.ownerId,
        source_story_id: item.sourceStoryId,
        story_type: item.storyType,
        caption: item.caption,
        background_style: item.backgroundStyle,
        media_storage_path: item.mediaStoragePath,
        media_mime_type: item.mediaMimeType,
        sort_order: item.sortOrder
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed adding story to highlight');
    await this.db()
      .from('social_story_highlights')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', item.highlightId);
    return {
      id: data.id,
      highlightId: data.highlight_id,
      ownerId: data.owner_id,
      sourceStoryId: data.source_story_id ?? null,
      storyType: data.story_type,
      caption: data.caption || '',
      backgroundStyle: data.background_style || 'obsidian',
      mediaStoragePath: data.media_storage_path ?? null,
      mediaMimeType: data.media_mime_type ?? null,
      sortOrder: Number(data.sort_order || 0),
      createdAt: data.created_at
    };
  }

  async removeHighlightItem(highlightId: string, itemId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_story_highlight_items')
      .delete()
      .eq('highlight_id', highlightId)
      .eq('id', itemId);
    if (error) this.handleError(error, 'Failed removing highlight item');
  }

  // Communities & Groups
  async listCommunities(options?: { category?: SocialCommunityCategory; q?: string }): Promise<RawCommunityRecord[]> {
    let q = this.db()
      .from('social_communities')
      .select('*')
      .eq('moderation_status', 'active')
      .order('member_count', { ascending: false })
      .limit(60);
    if (options?.category) q = q.eq('category', options.category);
    if (options?.q && options.q.trim()) {
      const safe = options.q.trim().replace(/[%,()]/g, '');
      q = q.or(`name.ilike.%${safe}%,description.ilike.%${safe}%,slug.ilike.%${safe}%`);
    }
    const { data, error } = await q;
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed listing communities');
    }
    return (data || []).map(mapCommunity);
  }

  async getCommunity(idOrSlug: string): Promise<RawCommunityRecord | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const { data, error } = isUuid
      ? await this.db().from('social_communities').select('*').eq('id', idOrSlug).maybeSingle()
      : await this.db().from('social_communities').select('*').ilike('slug', idOrSlug).maybeSingle();
    if (error) this.handleError(error, 'Failed loading community');
    return data ? mapCommunity(data) : null;
  }

  async createCommunity(
    entry: Omit<RawCommunityRecord, 'id' | 'memberCount' | 'createdAt' | 'updatedAt'>
  ): Promise<RawCommunityRecord> {
    const { data, error } = await this.db()
      .from('social_communities')
      .insert({
        slug: entry.slug,
        name: entry.name,
        description: entry.description,
        category: entry.category,
        privacy: entry.privacy,
        rules: entry.rules,
        tags: entry.tags,
        avatar_url: entry.avatarUrl,
        cover_url: entry.coverUrl,
        created_by: entry.createdBy,
        moderation_status: entry.moderationStatus
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating community');
    await this.db().from('social_community_members').upsert({
      community_id: data.id,
      user_id: entry.createdBy,
      role: 'owner',
      status: 'active'
    });
    return mapCommunity(data);
  }

  async updateCommunity(
    communityId: string,
    patch: Partial<
      Pick<
        RawCommunityRecord,
        'name' | 'description' | 'category' | 'privacy' | 'rules' | 'tags' | 'avatarUrl' | 'coverUrl' | 'moderationStatus'
      >
    >
  ): Promise<RawCommunityRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.category !== undefined) dbPatch.category = patch.category;
    if (patch.privacy !== undefined) dbPatch.privacy = patch.privacy;
    if (patch.rules !== undefined) dbPatch.rules = patch.rules;
    if (patch.tags !== undefined) dbPatch.tags = patch.tags;
    if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
    if (patch.coverUrl !== undefined) dbPatch.cover_url = patch.coverUrl;
    if (patch.moderationStatus !== undefined) dbPatch.moderation_status = patch.moderationStatus;
    const { data, error } = await this.db()
      .from('social_communities')
      .update(dbPatch)
      .eq('id', communityId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating community');
    return data ? mapCommunity(data) : null;
  }

  async getCommunityMember(communityId: string, userId: string): Promise<RawCommunityMemberRecord | null> {
    const { data, error } = await this.db()
      .from('social_community_members')
      .select('*')
      .eq('community_id', communityId)
      .eq('user_id', userId)
      .maybeSingle();
    if (error) {
      if (this.isMissingSchemaErr(error)) return null;
      this.handleError(error, 'Failed loading community membership');
    }
    return data ? mapCommunityMember(data) : null;
  }

  async listCommunityMembers(communityId: string, status?: SocialCommunityMemberStatus): Promise<RawCommunityMemberRecord[]> {
    let q = this.db().from('social_community_members').select('*').eq('community_id', communityId);
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) this.handleError(error, 'Failed listing community members');
    return (data || []).map(mapCommunityMember);
  }

  async listUserCommunityMemberships(userId: string): Promise<RawCommunityMemberRecord[]> {
    const { data, error } = await this.db().from('social_community_members').select('*').eq('user_id', userId);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading user communities');
    }
    return (data || []).map(mapCommunityMember);
  }

  async upsertCommunityMember(entry: {
    communityId: string;
    userId: string;
    role: SocialCommunityRole;
    status: SocialCommunityMemberStatus;
    bannedReason?: string | null;
    bannedUntil?: string | null;
  }): Promise<RawCommunityMemberRecord> {
    const { data, error } = await this.db()
      .from('social_community_members')
      .upsert(
        {
          community_id: entry.communityId,
          user_id: entry.userId,
          role: entry.role,
          status: entry.status,
          banned_reason: entry.bannedReason ?? null,
          banned_until: entry.bannedUntil ?? null,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'community_id,user_id' }
      )
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed saving community member');
    return mapCommunityMember(data);
  }

  async createCommunityInvite(
    communityId: string,
    inviterId: string,
    inviteeId: string
  ): Promise<RawCommunityInviteRecord> {
    const { data, error } = await this.db()
      .from('social_community_invites')
      .upsert(
        { community_id: communityId, inviter_id: inviterId, invitee_id: inviteeId, status: 'pending', updated_at: new Date().toISOString() },
        { onConflict: 'community_id,invitee_id' }
      )
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed inviting member to community');
    return {
      id: data.id,
      communityId: data.community_id,
      inviterId: data.inviter_id,
      inviteeId: data.invitee_id,
      status: data.status,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async listCommunityInvitesForUser(userId: string): Promise<RawCommunityInviteRecord[]> {
    const { data, error } = await this.db()
      .from('social_community_invites')
      .select('*')
      .eq('invitee_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed listing community invites');
    }
    return (data || []).map((d: any) => ({
      id: d.id,
      communityId: d.community_id,
      inviterId: d.inviter_id,
      inviteeId: d.invitee_id,
      status: d.status,
      createdAt: d.created_at,
      updatedAt: d.updated_at
    }));
  }

  async updateCommunityInviteStatus(inviteId: string, status: 'accepted' | 'declined'): Promise<RawCommunityInviteRecord | null> {
    const { data, error } = await this.db()
      .from('social_community_invites')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', inviteId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating community invite');
    return data
      ? {
          id: data.id,
          communityId: data.community_id,
          inviterId: data.inviter_id,
          inviteeId: data.invitee_id,
          status: data.status,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  // Collections
  async listCollections(options: { ownerId?: string; collaboratorUserId?: string }): Promise<RawCollectionRecord[]> {
    if (options.collaboratorUserId) {
      const { data: cols } = await this.db()
        .from('social_collection_collaborators')
        .select('collection_id')
        .eq('user_id', options.collaboratorUserId);
      const ids = (cols || []).map((c: any) => c.collection_id);
      if (ids.length === 0) return [];
      const { data, error } = await this.db()
        .from('social_collections')
        .select('*')
        .in('id', ids)
        .order('updated_at', { ascending: false });
      if (error) this.handleError(error, 'Failed listing collaborative collections');
      return (data || []).map(mapCollection);
    }

    let q = this.db().from('social_collections').select('*').order('updated_at', { ascending: false }).limit(50);
    if (options.ownerId) q = q.eq('owner_id', options.ownerId);
    const { data, error } = await q;
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed listing collections');
    }
    return (data || []).map(mapCollection);
  }

  async getCollection(collectionId: string): Promise<RawCollectionRecord | null> {
    const { data, error } = await this.db().from('social_collections').select('*').eq('id', collectionId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading collection');
    return data ? mapCollection(data) : null;
  }

  async createCollection(entry: Omit<RawCollectionRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<RawCollectionRecord> {
    const { data, error } = await this.db()
      .from('social_collections')
      .insert({
        owner_id: entry.ownerId,
        title: entry.title,
        description: entry.description,
        visibility: entry.visibility,
        is_collaborative: entry.isCollaborative,
        cover_url: entry.coverUrl
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating collection');
    return mapCollection(data);
  }

  async updateCollection(
    collectionId: string,
    patch: Partial<Pick<RawCollectionRecord, 'title' | 'description' | 'visibility' | 'isCollaborative' | 'coverUrl'>>
  ): Promise<RawCollectionRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.visibility !== undefined) dbPatch.visibility = patch.visibility;
    if (patch.isCollaborative !== undefined) dbPatch.is_collaborative = patch.isCollaborative;
    if (patch.coverUrl !== undefined) dbPatch.cover_url = patch.coverUrl;
    const { data, error } = await this.db()
      .from('social_collections')
      .update(dbPatch)
      .eq('id', collectionId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating collection');
    return data ? mapCollection(data) : null;
  }

  async deleteCollection(collectionId: string): Promise<void> {
    const { error } = await this.db().from('social_collections').delete().eq('id', collectionId);
    if (error) this.handleError(error, 'Failed deleting collection');
  }

  async listCollectionItems(collectionId: string): Promise<RawCollectionItemRecord[]> {
    const { data, error } = await this.db()
      .from('social_collection_items')
      .select('*')
      .eq('collection_id', collectionId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });
    if (error) this.handleError(error, 'Failed listing collection items');
    return (data || []).map((r: any) => ({
      id: r.id,
      collectionId: r.collection_id,
      addedBy: r.added_by,
      postId: r.post_id ?? null,
      contentRef: r.content_ref ?? null,
      note: r.note || '',
      sortOrder: Number(r.sort_order || 0),
      createdAt: r.created_at
    }));
  }

  async addCollectionItem(entry: Omit<RawCollectionItemRecord, 'id' | 'createdAt'>): Promise<RawCollectionItemRecord> {
    const { data, error } = await this.db()
      .from('social_collection_items')
      .insert({
        collection_id: entry.collectionId,
        added_by: entry.addedBy,
        post_id: entry.postId,
        content_ref: entry.contentRef,
        note: entry.note,
        sort_order: entry.sortOrder
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed adding item to collection');
    await this.db()
      .from('social_collections')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', entry.collectionId);
    return {
      id: data.id,
      collectionId: data.collection_id,
      addedBy: data.added_by,
      postId: data.post_id ?? null,
      contentRef: data.content_ref ?? null,
      note: data.note || '',
      sortOrder: Number(data.sort_order || 0),
      createdAt: data.created_at
    };
  }

  async removeCollectionItem(collectionId: string, itemId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_collection_items')
      .delete()
      .eq('collection_id', collectionId)
      .eq('id', itemId);
    if (error) this.handleError(error, 'Failed removing collection item');
  }

  async listCollectionCollaborators(collectionId: string): Promise<RawCollectionCollaboratorRecord[]> {
    const { data, error } = await this.db()
      .from('social_collection_collaborators')
      .select('*')
      .eq('collection_id', collectionId);
    if (error) this.handleError(error, 'Failed listing collection collaborators');
    return (data || []).map((r: any) => ({
      collectionId: r.collection_id,
      userId: r.user_id,
      role: r.role || 'editor',
      addedAt: r.added_at
    }));
  }

  async upsertCollectionCollaborator(collectionId: string, userId: string, role: 'editor' | 'viewer'): Promise<void> {
    const { error } = await this.db()
      .from('social_collection_collaborators')
      .upsert({ collection_id: collectionId, user_id: userId, role }, { onConflict: 'collection_id,user_id' });
    if (error) this.handleError(error, 'Failed adding collection collaborator');
  }

  async removeCollectionCollaborator(collectionId: string, userId: string): Promise<void> {
    const { error } = await this.db()
      .from('social_collection_collaborators')
      .delete()
      .eq('collection_id', collectionId)
      .eq('user_id', userId);
    if (error) this.handleError(error, 'Failed removing collection collaborator');
  }

  // Messaging 2.0
  async createGroupConversation(input: {
    createdBy: string;
    title: string;
    description: string;
    avatarUrl: string | null;
    memberIds: string[];
  }): Promise<RawConversationRecord> {
    const pairKey = `group:${crypto.randomUUID()}`;
    const { data: created, error } = await this.db()
      .from('social_conversations')
      .insert({
        direct_pair_key: pairKey,
        is_group: true,
        title: input.title,
        description: input.description,
        avatar_url: input.avatarUrl,
        created_by: input.createdBy
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating group chat');
    const uniqueMembers = Array.from(new Set([input.createdBy, ...input.memberIds]));
    const rows = uniqueMembers.map((uid) => ({
      conversation_id: created.id,
      user_id: uid,
      membership_status: 'active',
      role: uid === input.createdBy ? 'owner' : 'member'
    }));
    const { error: memErr } = await this.db().from('social_conversation_members').insert(rows);
    if (memErr) this.handleError(memErr, 'Failed adding group members');
    return mapConversation(created);
  }

  async updateGroupConversation(
    conversationId: string,
    patch: Partial<Pick<RawConversationRecord, 'title' | 'description' | 'avatarUrl'>>
  ): Promise<RawConversationRecord | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;
    const { data, error } = await this.db()
      .from('social_conversations')
      .update(dbPatch)
      .eq('id', conversationId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating group chat');
    return data ? mapConversation(data) : null;
  }

  async addConversationMember(
    conversationId: string,
    userId: string,
    role: 'owner' | 'admin' | 'member',
    status: 'active' | 'request'
  ): Promise<void> {
    const { error } = await this.db()
      .from('social_conversation_members')
      .upsert(
        { conversation_id: conversationId, user_id: userId, role, membership_status: status },
        { onConflict: 'conversation_id,user_id' }
      );
    if (error) this.handleError(error, 'Failed adding member to conversation');
  }

  async getMessage(messageId: string): Promise<RawMessageRecord | null> {
    const { data, error } = await this.db().from('social_messages').select('*').eq('id', messageId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading message');
    return data ? mapMessage(data) : null;
  }

  async updateMessage(
    messageId: string,
    patch: Partial<Pick<RawMessageRecord, 'body' | 'moderationStatus' | 'isEdited' | 'editedAt'>>
  ): Promise<RawMessageRecord | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.body !== undefined) dbPatch.body = patch.body;
    if (patch.moderationStatus !== undefined) dbPatch.moderation_status = patch.moderationStatus;
    if (patch.isEdited !== undefined) dbPatch.is_edited = patch.isEdited;
    if (patch.editedAt !== undefined) dbPatch.edited_at = patch.editedAt;
    const { data, error } = await this.db()
      .from('social_messages')
      .update(dbPatch)
      .eq('id', messageId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating message');
    return data ? mapMessage(data) : null;
  }

  async listMessageReactions(messageIds: string[]): Promise<RawReactionRecord[]> {
    if (messageIds.length === 0) return [];
    const { data, error } = await this.db().from('social_message_reactions').select('*').in('message_id', messageIds);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading message reactions');
    }
    return (data || []).map((r: any) => ({
      targetId: r.message_id,
      userId: r.user_id,
      reactionKey: r.reaction_key,
      isCustom: Boolean(r.is_custom),
      customEmojiUrl: r.custom_emoji_url ?? null,
      createdAt: r.created_at
    }));
  }

  async toggleMessageReaction(
    messageId: string,
    userId: string,
    reactionKey: string,
    isCustom: boolean,
    customEmojiUrl: string | null
  ): Promise<boolean> {
    const { data: existing } = await this.db()
      .from('social_message_reactions')
      .select('reaction_key')
      .eq('message_id', messageId)
      .eq('user_id', userId)
      .eq('reaction_key', reactionKey)
      .maybeSingle();
    if (existing) {
      const { error } = await this.db()
        .from('social_message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', userId)
        .eq('reaction_key', reactionKey);
      if (error) this.handleError(error, 'Failed removing message reaction');
      return false;
    }
    const { error } = await this.db().from('social_message_reactions').insert({
      message_id: messageId,
      user_id: userId,
      reaction_key: reactionKey,
      is_custom: isCustom,
      custom_emoji_url: customEmojiUrl
    });
    if (error) this.handleError(error, 'Failed adding message reaction');
    return true;
  }

  async searchMessagesInConversations(
    conversationIds: string[],
    query: string,
    limit = 30
  ): Promise<RawMessageRecord[]> {
    if (conversationIds.length === 0) return [];
    const safe = query.trim().replace(/[%,()]/g, '');
    if (!safe) return [];
    const { data, error } = await this.db()
      .from('social_messages')
      .select('*')
      .in('conversation_id', conversationIds)
      .eq('moderation_status', 'active')
      .ilike('body', `%${safe}%`)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) this.handleError(error, 'Failed searching messages');
    return (data || []).map(mapMessage);
  }

  // Events
  async listEvents(options?: { communityId?: string; hostId?: string; afterIso?: string }): Promise<RawEventRecord[]> {
    let q = this.db()
      .from('social_events')
      .select('*')
      .neq('moderation_status', 'removed')
      .order('starts_at', { ascending: true })
      .limit(50);
    if (options?.communityId) q = q.eq('community_id', options.communityId);
    if (options?.hostId) q = q.eq('host_id', options.hostId);
    if (options?.afterIso) q = q.gte('starts_at', options.afterIso);
    const { data, error } = await q;
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed listing events');
    }
    return (data || []).map(mapEvent);
  }

  async getEvent(eventId: string): Promise<RawEventRecord | null> {
    const { data, error } = await this.db().from('social_events').select('*').eq('id', eventId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading event');
    return data ? mapEvent(data) : null;
  }

  async createEvent(entry: Omit<RawEventRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<RawEventRecord> {
    const { data, error } = await this.db()
      .from('social_events')
      .insert({
        host_id: entry.hostId,
        community_id: entry.communityId,
        title: entry.title,
        description: entry.description,
        event_type: entry.eventType,
        privacy: entry.privacy,
        starts_at: entry.startsAt,
        ends_at: entry.endsAt,
        timezone: entry.timezone,
        content_ref: entry.contentRef,
        watch_party_room_code: entry.watchPartyRoomCode,
        moderation_status: entry.moderationStatus
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed creating event');
    return mapEvent(data);
  }

  async updateEvent(
    eventId: string,
    patch: Partial<
      Pick<
        RawEventRecord,
        | 'title'
        | 'description'
        | 'eventType'
        | 'privacy'
        | 'startsAt'
        | 'endsAt'
        | 'timezone'
        | 'contentRef'
        | 'watchPartyRoomCode'
        | 'moderationStatus'
      >
    >
  ): Promise<RawEventRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.eventType !== undefined) dbPatch.event_type = patch.eventType;
    if (patch.privacy !== undefined) dbPatch.privacy = patch.privacy;
    if (patch.startsAt !== undefined) dbPatch.starts_at = patch.startsAt;
    if (patch.endsAt !== undefined) dbPatch.ends_at = patch.endsAt;
    if (patch.timezone !== undefined) dbPatch.timezone = patch.timezone;
    if (patch.contentRef !== undefined) dbPatch.content_ref = patch.contentRef;
    if (patch.watchPartyRoomCode !== undefined) dbPatch.watch_party_room_code = patch.watchPartyRoomCode;
    if (patch.moderationStatus !== undefined) dbPatch.moderation_status = patch.moderationStatus;
    const { data, error } = await this.db().from('social_events').update(dbPatch).eq('id', eventId).select('*').maybeSingle();
    if (error) this.handleError(error, 'Failed updating event');
    return data ? mapEvent(data) : null;
  }

  async listEventRsvps(eventId: string): Promise<RawEventRsvpRecord[]> {
    const { data, error } = await this.db().from('social_event_rsvps').select('*').eq('event_id', eventId);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading event RSVPs');
    }
    return (data || []).map((r: any) => ({
      eventId: r.event_id,
      userId: r.user_id,
      status: r.status,
      reminderEnabled: Boolean(r.reminder_enabled),
      updatedAt: r.updated_at
    }));
  }

  async listUserEventRsvps(userId: string): Promise<RawEventRsvpRecord[]> {
    const { data, error } = await this.db().from('social_event_rsvps').select('*').eq('user_id', userId);
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed loading user event RSVPs');
    }
    return (data || []).map((r: any) => ({
      eventId: r.event_id,
      userId: r.user_id,
      status: r.status,
      reminderEnabled: Boolean(r.reminder_enabled),
      updatedAt: r.updated_at
    }));
  }

  async upsertEventRsvp(
    eventId: string,
    userId: string,
    status: SocialEventRsvpStatus,
    reminderEnabled: boolean
  ): Promise<RawEventRsvpRecord> {
    const { data, error } = await this.db()
      .from('social_event_rsvps')
      .upsert(
        { event_id: eventId, user_id: userId, status, reminder_enabled: reminderEnabled, updated_at: new Date().toISOString() },
        { onConflict: 'event_id,user_id' }
      )
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed saving RSVP');
    return {
      eventId: data.event_id,
      userId: data.user_id,
      status: data.status,
      reminderEnabled: Boolean(data.reminder_enabled),
      updatedAt: data.updated_at
    };
  }

  async deleteEventRsvp(eventId: string, userId: string): Promise<void> {
    const { error } = await this.db().from('social_event_rsvps').delete().eq('event_id', eventId).eq('user_id', userId);
    if (error) this.handleError(error, 'Failed removing RSVP');
  }

  // Appeals
  async createAppeal(
    entry: Omit<RawAppealRecord, 'id' | 'status' | 'reviewerId' | 'resolutionNote' | 'createdAt' | 'updatedAt'>
  ): Promise<RawAppealRecord> {
    const { data, error } = await this.db()
      .from('social_moderation_appeals')
      .insert({
        appellant_id: entry.appellantId,
        action_id: entry.actionId,
        target_type: entry.targetType,
        target_id: entry.targetId,
        reason: entry.reason
      })
      .select('*')
      .single();
    if (error) this.handleError(error, 'Failed submitting appeal');
    return {
      id: data.id,
      appellantId: data.appellant_id,
      actionId: data.action_id ?? null,
      targetType: data.target_type,
      targetId: data.target_id,
      reason: data.reason,
      status: data.status,
      reviewerId: data.reviewer_id ?? null,
      resolutionNote: data.resolution_note ?? null,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async getAppeal(appealId: string): Promise<RawAppealRecord | null> {
    const { data, error } = await this.db().from('social_moderation_appeals').select('*').eq('id', appealId).maybeSingle();
    if (error) this.handleError(error, 'Failed loading appeal');
    return data
      ? {
          id: data.id,
          appellantId: data.appellant_id,
          actionId: data.action_id ?? null,
          targetType: data.target_type,
          targetId: data.target_id,
          reason: data.reason,
          status: data.status,
          reviewerId: data.reviewer_id ?? null,
          resolutionNote: data.resolution_note ?? null,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  async listAppeals(options: { appellantId?: string; status?: SocialModerationAppeal['status'] }): Promise<RawAppealRecord[]> {
    let q = this.db().from('social_moderation_appeals').select('*').order('created_at', { ascending: false }).limit(80);
    if (options.appellantId) q = q.eq('appellant_id', options.appellantId);
    if (options.status) q = q.eq('status', options.status);
    const { data, error } = await q;
    if (error) {
      if (this.isMissingSchemaErr(error)) return [];
      this.handleError(error, 'Failed listing appeals');
    }
    return (data || []).map((d: any) => ({
      id: d.id,
      appellantId: d.appellant_id,
      actionId: d.action_id ?? null,
      targetType: d.target_type,
      targetId: d.target_id,
      reason: d.reason,
      status: d.status,
      reviewerId: d.reviewer_id ?? null,
      resolutionNote: d.resolution_note ?? null,
      createdAt: d.created_at,
      updatedAt: d.updated_at
    }));
  }

  async updateAppeal(
    appealId: string,
    patch: Partial<Pick<RawAppealRecord, 'status' | 'reviewerId' | 'resolutionNote'>>
  ): Promise<RawAppealRecord | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.reviewerId !== undefined) dbPatch.reviewer_id = patch.reviewerId;
    if (patch.resolutionNote !== undefined) dbPatch.resolution_note = patch.resolutionNote;
    const { data, error } = await this.db()
      .from('social_moderation_appeals')
      .update(dbPatch)
      .eq('id', appealId)
      .select('*')
      .maybeSingle();
    if (error) this.handleError(error, 'Failed updating appeal');
    return data
      ? {
          id: data.id,
          appellantId: data.appellant_id,
          actionId: data.action_id ?? null,
          targetType: data.target_type,
          targetId: data.target_id,
          reason: data.reason,
          status: data.status,
          reviewerId: data.reviewer_id ?? null,
          resolutionNote: data.resolution_note ?? null,
          createdAt: data.created_at,
          updatedAt: data.updated_at
        }
      : null;
  }

  // Custom Emojis & Stickers Bridge
  async listCustomEmojiLibrary(userId: string | null, search?: string): Promise<{
    available: boolean;
    myPacks: RawEmojiPackDto[];
    installedPacks: RawEmojiPackDto[];
    publicPacks: RawEmojiPackDto[];
  }> {
    try {
      const check = await this.db().from('emoji_packs').select('id').limit(1);
      if (check.error) {
        return { available: false, myPacks: [], installedPacks: [], publicPacks: [] };
      }
      const installed = new Set<string>();
      const favorited = new Set<string>();
      if (userId) {
        const [inst, fav] = await Promise.all([
          this.db().from('emoji_pack_installs').select('pack_id').eq('user_id', userId),
          this.db().from('emoji_pack_favorites').select('pack_id').eq('user_id', userId)
        ]);
        for (const r of inst.data || []) installed.add(r.pack_id);
        for (const r of fav.data || []) favorited.add(r.pack_id);
      }

      const mapPack = (row: any): RawEmojiPackDto => {
        const emojis = Array.isArray(row.custom_emojis)
          ? row.custom_emojis
              .filter((e: any) => e && e.status !== 'removed')
              .map((e: any) => ({
                id: e.id,
                packId: e.pack_id,
                shortcode: e.shortcode,
                name: e.name,
                assetUrl: e.asset_url,
                mimeType: e.mime_type,
                isAnimated: Boolean(e.is_animated)
              }))
          : [];
        return {
          id: row.id,
          ownerId: row.owner_id,
          ownerName: row.owner_name || undefined,
          name: row.name,
          description: row.description || '',
          thumbnailUrl: row.thumbnail_url || emojis[0]?.assetUrl || null,
          visibility: row.visibility === 'public' ? 'public' : 'private',
          status: row.status || 'published',
          packType: row.pack_type === 'sticker' ? 'sticker' : 'emoji',
          installsCount: Number(row.installs_count || 0),
          favoritesCount: Number(row.favorites_count || 0),
          isInstalled: installed.has(row.id),
          isFavorited: favorited.has(row.id),
          emojis
        };
      };

      const myPacks: RawEmojiPackDto[] = [];
      if (userId) {
        const { data } = await this.db()
          .from('emoji_packs')
          .select('*, custom_emojis(*)')
          .eq('owner_id', userId)
          .neq('status', 'removed')
          .order('updated_at', { ascending: false });
        for (const r of data || []) myPacks.push(mapPack(r));
      }

      let pubQ = this.db()
        .from('emoji_packs')
        .select('*, custom_emojis(*)')
        .eq('visibility', 'public')
        .eq('status', 'published')
        .order('installs_count', { ascending: false })
        .limit(40);
      if (search && search.trim()) {
        const safe = search.trim().replace(/[%,()]/g, '');
        pubQ = pubQ.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
      }
      const pubRes = await pubQ;
      const publicPacks = (pubRes.data || []).map(mapPack);
      const installedPacks = publicPacks.filter((p) => installed.has(p.id) && !myPacks.some((m) => m.id === p.id));

      return { available: true, myPacks, installedPacks, publicPacks };
    } catch {
      return { available: false, myPacks: [], installedPacks: [], publicPacks: [] };
    }
  }

  async createCustomEmojiPack(input: {
    ownerId: string;
    ownerName: string;
    name: string;
    description: string;
    visibility: 'public' | 'private';
    packType: 'emoji' | 'sticker';
  }): Promise<RawEmojiPackDto> {
    const payload: Record<string, unknown> = {
      owner_id: input.ownerId,
      owner_name: input.ownerName,
      name: input.name,
      description: input.description,
      visibility: input.visibility,
      status: 'published',
      pack_type: input.packType
    };
    let res = await this.db().from('emoji_packs').insert(payload).select('*, custom_emojis(*)').single();
    if (res.error && this.isMissingSchemaErr(res.error)) {
      delete payload.pack_type;
      res = await this.db().from('emoji_packs').insert(payload).select('*, custom_emojis(*)').single();
    }
    if (res.error) this.handleError(res.error, 'Failed creating emoji pack');
    return {
      id: res.data.id,
      ownerId: res.data.owner_id,
      ownerName: res.data.owner_name,
      name: res.data.name,
      description: res.data.description || '',
      thumbnailUrl: res.data.thumbnail_url ?? null,
      visibility: res.data.visibility,
      status: res.data.status,
      packType: res.data.pack_type === 'sticker' ? 'sticker' : 'emoji',
      installsCount: 0,
      favoritesCount: 0,
      isInstalled: false,
      isFavorited: false,
      emojis: []
    };
  }

  async toggleInstallEmojiPack(userId: string, packId: string, install: boolean): Promise<boolean> {
    if (install) {
      const { error } = await this.db().from('emoji_pack_installs').upsert({ user_id: userId, pack_id: packId });
      if (error) this.handleError(error, 'Failed installing emoji pack');
      return true;
    }
    const { error } = await this.db().from('emoji_pack_installs').delete().eq('user_id', userId).eq('pack_id', packId);
    if (error) this.handleError(error, 'Failed uninstalling emoji pack');
    return false;
  }
}

export function aggregateReactions(rows: RawReactionRecord[], viewerId: string | null): SocialReactionAggregate[] {
  const map = new Map<
    string,
    { reactionKey: string; count: number; viewerReacted: boolean; isCustom: boolean; customEmojiUrl: string | null }
  >();
  for (const r of rows) {
    const cur = map.get(r.reactionKey) || {
      reactionKey: r.reactionKey,
      count: 0,
      viewerReacted: false,
      isCustom: r.isCustom,
      customEmojiUrl: r.customEmojiUrl
    };
    cur.count += 1;
    if (viewerId && r.userId === viewerId) cur.viewerReacted = true;
    map.set(r.reactionKey, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export function toProfileSummary(profile: SocialProfile): SocialProfileSummary {
  return {
    userId: profile.userId,
    handle: profile.handle,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    isPrivate: profile.isPrivate,
    status: profile.status,
    isCreator: Boolean(profile.isCreator)
  };
}
