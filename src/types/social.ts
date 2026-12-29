// ULTRA+ Social Platform — Shared Types & Constants (Community 2.0)
// Strictly isolated from ULTRA+ personalization, Recombee, and viewing history.

export type SocialReleaseState =
  | 'planned'
  | 'beta'
  | 'approved'
  | 'scheduled'
  | 'live'
  | 'delayed'
  | 'paused'
  | 'cancelled';

export type SocialRole = 'user' | 'tester' | 'moderator' | 'admin';

export type SocialVisibility = 'public' | 'followers' | 'private';

export type SocialAudienceOption = 'everyone' | 'followers' | 'nobody';
export type SocialFollowOption = 'everyone' | 'approval_required' | 'nobody';

export type SocialPostType =
  | 'text'
  | 'image'
  | 'video'
  | 'gallery'
  | 'movie'
  | 'tv'
  | 'anime'
  | 'review'
  | 'recommendation'
  | 'discussion'
  | 'question'
  | 'poll'
  | 'content_ref'
  | 'watchlist'
  | 'watch_party_invite'
  | 'quote'
  | 'repost'
  | 'link'
  | 'event_share';

export type SocialFeedTab =
  | 'home'
  | 'for_you'
  | 'following'
  | 'trending'
  | 'latest'
  | 'discover'
  | 'movies'
  | 'television'
  | 'anime'
  | 'entertainment'
  | 'creators'
  | 'communities'
  | 'saved'
  | 'drafts'
  | 'scheduled';

export type SocialFeedFeedbackType = 'more' | 'less' | 'less_relevant' | 'mute_topic';

export type SocialStoryType = 'image' | 'video' | 'text';
export type SocialStoryReaction = 'like' | 'love' | 'laugh' | 'wow' | 'fire' | 'clap';

export type SocialModerationStatus = 'active' | 'hidden' | 'removed';
export type SocialAccountStatus = 'active' | 'restricted' | 'suspended';

export type SocialReportTargetType =
  | 'account'
  | 'post'
  | 'comment'
  | 'story'
  | 'message'
  | 'community'
  | 'event'
  | 'collection'
  | 'emoji_pack';

export type SocialReportCategory =
  | 'harassment'
  | 'bullying'
  | 'hate_speech'
  | 'spam'
  | 'scam'
  | 'impersonation'
  | 'explicit_content'
  | 'violence'
  | 'self_harm'
  | 'privacy_violation'
  | 'other';

export type SocialReportStatus = 'open' | 'reviewing' | 'actioned' | 'dismissed' | 'escalated';

export type SocialModerationActionType =
  | 'warn'
  | 'remove_content'
  | 'restore_content'
  | 'hide_content'
  | 'restrict_account'
  | 'suspend_account'
  | 'reinstate_account'
  | 'dismiss_report'
  | 'escalate';

export type SocialNotificationType =
  | 'post_like'
  | 'post_reaction'
  | 'repost'
  | 'quote'
  | 'comment'
  | 'comment_reply'
  | 'mention'
  | 'follow'
  | 'follow_request'
  | 'follow_request_accepted'
  | 'story_reaction'
  | 'story_reply'
  | 'message'
  | 'message_reaction'
  | 'incoming_call'
  | 'missed_call'
  | 'community_invite'
  | 'community_join_request'
  | 'community_post'
  | 'event_reminder'
  | 'event_rsvp'
  | 'appeal_update'
  | 'moderation_update'
  | 'release_update';

export type SocialCallType = 'voice' | 'video';
export type SocialCallStatus =
  | 'ringing'
  | 'connecting'
  | 'connected'
  | 'ended'
  | 'declined'
  | 'missed'
  | 'busy'
  | 'failed';

export type SocialFeedbackVote = 'like' | 'not_like';

export type SocialCommunityCategory =
  | 'movies'
  | 'television'
  | 'anime'
  | 'animation'
  | 'sci_fi'
  | 'fantasy'
  | 'horror'
  | 'documentaries'
  | 'international'
  | 'general';

export type SocialCommunityRole = 'owner' | 'admin' | 'moderator' | 'member';
export type SocialCommunityMemberStatus = 'active' | 'pending' | 'banned' | 'left';

export type SocialEventType = 'discussion' | 'watch_session' | 'qa' | 'community_meetup';
export type SocialEventRsvpStatus = 'going' | 'interested';

export interface SocialFeatureFlags {
  posts: boolean;
  comments: boolean;
  likes: boolean;
  saves: boolean;
  polls: boolean;
  stories: boolean;
  discovery: boolean;
  messaging: boolean;
  voice_calls: boolean;
  video_calls: boolean;
  notifications: boolean;
  feedback: boolean;
  public_profiles: boolean;
  media_uploads: boolean;
}

export interface SocialNotificationPrefs {
  likes: boolean;
  comments: boolean;
  replies: boolean;
  mentions: boolean;
  follows: boolean;
  follow_requests: boolean;
  story_views: boolean;
  story_reactions: boolean;
  story_replies: boolean;
  messages: boolean;
  calls: boolean;
  moderation: boolean;
  release_updates: boolean;
  communities?: boolean;
  events?: boolean;
}

export interface SocialProfileThemeConfig {
  accent?: 'slate' | 'cobalt' | 'emerald' | 'amber' | 'rose' | 'violet';
  layout?: 'standard' | 'editorial' | 'compact';
  headerStyle?: 'minimal' | 'banner' | 'split';
}

export interface SocialCreatorLink {
  label: string;
  url: string;
}

export interface SocialFeedPreferences {
  hideSpoilers: boolean;
  defaultTab: SocialFeedTab;
  mutedTopics: string[];
}

export interface SocialReleaseConfig {
  releaseState: SocialReleaseState;
  socialEnabled: boolean;
  betaEnabled: boolean;
  maintenanceMode: boolean;
  launchApproved: boolean;
  scheduledLaunchAt: string;
  launchTimezone: string;
  rolloutPercent: number;
  liveAnnouncementEnabled: boolean;
  liveAnnouncementText: string;
  featureFlags: SocialFeatureFlags;
  feedbackOpen: boolean;
  feedbackPublicResults: boolean;
  feedbackMinVotes: number;
  feedbackPositiveThreshold: number;
  feedbackNegativeThreshold: number;
  decisionNote: string | null;
  delayReason: string | null;
  updatedAt: string;
}

export interface SocialEffectiveStatus {
  serverNow: string;
  effectiveState: SocialReleaseState;
  configuredState: SocialReleaseState;
  scheduledLaunchAt: string;
  launchTimezone: string;
  launchApproved: boolean;
  betaActive: boolean;
  socialAccessible: boolean;
  isLiveAnnouncementActive: boolean;
  announcementText: string;
  maintenanceMode: boolean;
  canAccessFullSocial: boolean;
  userRole: SocialRole;
  isBetaTester: boolean;
  featureFlags: SocialFeatureFlags;
  feedbackOpen: boolean;
  feedbackPublicResults: boolean;
  delayReason: string | null;
  decisionNote: string | null;
  callingInfra: {
    signalingAvailable: boolean;
    turnConfigured: boolean;
    stunServers: string[];
    availabilityLabel: 'available' | 'beta_stun_only' | 'unavailable';
    notice: string;
  };
}

export interface SocialProfile {
  userId: string;
  handle: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  isPrivate: boolean;
  whoCanFollow: SocialFollowOption;
  whoCanMessage: SocialAudienceOption;
  whoCanCall: SocialAudienceOption;
  whoCanSeePosts: SocialVisibility;
  whoCanSeeStories: SocialVisibility;
  whoCanMention: SocialAudienceOption;
  whoCanFind: SocialAudienceOption;
  discoverable: boolean;
  hideActivityStatus: boolean;
  notificationPrefs: SocialNotificationPrefs;
  status: SocialAccountStatus;
  suspendedUntil: string | null;
  restrictionReason: string | null;
  createdAt: string;
  updatedAt: string;
  // Community 2.0 extensions
  interests?: string[];
  favoriteGenres?: string[];
  favoriteTitles?: SocialContentRef[];
  themeConfig?: SocialProfileThemeConfig;
  isCreator?: boolean;
  creatorTagline?: string;
  creatorLinks?: SocialCreatorLink[];
  featuredPostIds?: string[];
  feedPreferences?: SocialFeedPreferences;
  // Computed public counts & viewer relationship (optional depending on context)
  followerCount?: number;
  followingCount?: number;
  postCount?: number;
  viewerIsFollowing?: boolean;
  viewerHasPendingRequest?: boolean;
  viewerIsMuted?: boolean;
  viewerHasBlocked?: boolean;
}

export interface SocialProfileSummary {
  userId: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  isPrivate: boolean;
  status: SocialAccountStatus;
  isCreator?: boolean;
}

export interface SocialContentRef {
  mediaType: 'movie' | 'tv' | 'anime';
  tmdbId: number;
  title: string;
  year?: string;
  posterPath?: string | null;
}

export interface SocialExternalLinkPreview {
  url: string;
  title?: string;
  description?: string;
  domain?: string;
}

export interface SocialWatchPartyInviteRef {
  roomCode: string;
  title: string;
  mediaType?: 'movie' | 'tv' | 'anime';
  tmdbId?: number;
  posterPath?: string | null;
  visibility?: 'public';
  hostLabel?: string;
}

export interface SocialPollOption {
  id: string;
  label: string;
  voteCount: number;
}

export interface SocialPostMedia {
  id: string;
  url: string;
  mimeType: string;
  byteSize: number;
  altText: string;
  mediaKind?: 'image' | 'video';
  sortOrder?: number;
}

export interface SocialReactionAggregate {
  reactionKey: string;
  count: number;
  viewerReacted: boolean;
  isCustom?: boolean;
  customEmojiUrl?: string | null;
}

export interface SocialCommunitySummary {
  id: string;
  slug: string;
  name: string;
  category: SocialCommunityCategory;
  privacy: 'public' | 'private';
  avatarUrl: string | null;
  memberCount: number;
}

export interface SocialPost {
  id: string;
  authorId: string;
  author: SocialProfileSummary;
  postType: SocialPostType;
  body: string;
  contentRef: SocialContentRef | null;
  pollQuestion: string | null;
  pollOptions: SocialPollOption[] | null;
  pollEndsAt: string | null;
  viewerPollOptionId: string | null;
  visibility: SocialVisibility;
  moderationStatus: SocialModerationStatus;
  isEdited: boolean;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
  media: SocialPostMedia[];
  likeCount: number;
  commentCount: number;
  viewerHasLiked: boolean;
  viewerHasSaved: boolean;
  // Community 2.0 fields
  communityId?: string | null;
  community?: SocialCommunitySummary | null;
  rating?: number | null;
  isSpoiler?: boolean;
  spoilerLabel?: string | null;
  hashtags?: string[];
  externalLink?: SocialExternalLinkPreview | null;
  watchPartyInvite?: SocialWatchPartyInviteRef | null;
  quotedPostId?: string | null;
  quotedPost?: SocialPost | null;
  repostedPostId?: string | null;
  repostedPost?: SocialPost | null;
  publicationStatus?: 'published' | 'draft' | 'scheduled';
  scheduledFor?: string | null;
  isPinned?: boolean;
  isAnnouncement?: boolean;
  viewCount?: number;
  repostCount?: number;
  viewerHasReposted?: boolean;
  reactions?: SocialReactionAggregate[];
}

export interface SocialComment {
  id: string;
  postId: string;
  authorId: string;
  author: SocialProfileSummary;
  parentCommentId: string | null;
  body: string;
  moderationStatus: SocialModerationStatus;
  isEdited: boolean;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
  likeCount: number;
  viewerHasLiked: boolean;
}

export interface SocialStory {
  id: string;
  authorId: string;
  author: SocialProfileSummary;
  storyType: SocialStoryType;
  caption: string;
  backgroundStyle: string;
  visibility: SocialVisibility;
  moderationStatus: SocialModerationStatus;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  createdAt: string;
  expiresAt: string;
  viewCount: number;
  viewerHasViewed: boolean;
  viewerReaction: SocialStoryReaction | null;
  replyCount: number;
}

export interface SocialStoryHighlightItem {
  id: string;
  highlightId: string;
  sourceStoryId: string | null;
  storyType: SocialStoryType;
  caption: string;
  backgroundStyle: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface SocialStoryHighlight {
  id: string;
  ownerId: string;
  title: string;
  coverUrl: string | null;
  items: SocialStoryHighlightItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SocialConversationMemberView {
  userId: string;
  profile: SocialProfileSummary;
  role: 'owner' | 'admin' | 'member';
  membershipStatus: 'active' | 'request' | 'declined' | 'left';
}

export interface SocialConversation {
  id: string;
  peer: SocialProfileSummary;
  membershipStatus: 'active' | 'request' | 'declined' | 'left';
  muted: boolean;
  lastMessageAt: string;
  lastMessagePreview: string;
  unreadCount: number;
  // Community 2.0 Group Chat fields
  isGroup?: boolean;
  title?: string | null;
  description?: string;
  avatarUrl?: string | null;
  myRole?: 'owner' | 'admin' | 'member';
  members?: SocialConversationMemberView[];
}

export interface SocialMessageAttachment {
  storagePath: string;
  url: string;
  mimeType: string;
  byteSize: number;
  altText?: string;
}

export interface SocialMessage {
  id: string;
  conversationId: string;
  senderId: string;
  sender?: SocialProfileSummary;
  body: string;
  deliveredAt: string;
  readAt: string | null;
  moderationStatus: 'active' | 'removed';
  createdAt: string;
  // Community 2.0 extensions
  replyToMessageId?: string | null;
  replyPreview?: { id: string; senderHandle: string; body: string } | null;
  attachments?: SocialMessageAttachment[];
  linkPreview?: SocialExternalLinkPreview | null;
  reactions?: SocialReactionAggregate[];
  isEdited?: boolean;
  editedAt?: string | null;
}

export interface SocialNotification {
  id: string;
  recipientId: string;
  actor: SocialProfileSummary | null;
  type: SocialNotificationType;
  targetType: string | null;
  targetId: string | null;
  summary: string;
  readAt: string | null;
  createdAt: string;
}

export interface SocialCallSession {
  id: string;
  callerId: string;
  calleeId: string;
  caller: SocialProfileSummary;
  callee: SocialProfileSummary;
  callType: SocialCallType;
  status: SocialCallStatus;
  startedAt: string;
  connectedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  endReason: string | null;
}

export interface SocialCallSignal {
  id: string;
  callId: string;
  senderId: string;
  recipientId: string;
  signalType: 'offer' | 'answer' | 'ice' | 'state';
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface SocialCommunity {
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
  viewerRole?: SocialCommunityRole | null;
  viewerStatus?: SocialCommunityMemberStatus | null;
}

export interface SocialCommunityMember {
  communityId: string;
  userId: string;
  profile: SocialProfileSummary;
  role: SocialCommunityRole;
  status: SocialCommunityMemberStatus;
  bannedReason?: string | null;
  bannedUntil?: string | null;
  joinedAt: string;
}

export interface SocialCommunityInvite {
  id: string;
  communityId: string;
  community: SocialCommunitySummary;
  inviter: SocialProfileSummary;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
}

export interface SocialCollectionItem {
  id: string;
  collectionId: string;
  addedBy: string;
  addedByProfile?: SocialProfileSummary;
  postId: string | null;
  post?: SocialPost | null;
  contentRef: SocialContentRef | null;
  note: string;
  sortOrder: number;
  createdAt: string;
}

export interface SocialCollectionCollaborator {
  userId: string;
  profile: SocialProfileSummary;
  role: 'editor' | 'viewer';
  addedAt: string;
}

export interface SocialCollection {
  id: string;
  ownerId: string;
  owner: SocialProfileSummary;
  title: string;
  description: string;
  visibility: SocialVisibility;
  isCollaborative: boolean;
  coverUrl: string | null;
  itemCount: number;
  items?: SocialCollectionItem[];
  collaborators?: SocialCollectionCollaborator[];
  viewerCanEdit?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SocialEvent {
  id: string;
  hostId: string;
  host: SocialProfileSummary;
  communityId: string | null;
  community?: SocialCommunitySummary | null;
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
  goingCount: number;
  interestedCount: number;
  viewerRsvpStatus: SocialEventRsvpStatus | null;
  viewerReminderEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SocialModerationAppeal {
  id: string;
  appellantId: string;
  appellant?: SocialProfileSummary;
  actionId: string | null;
  targetType: 'account' | 'post' | 'comment' | 'story' | 'community' | 'event';
  targetId: string;
  reason: string;
  status: 'open' | 'reviewing' | 'approved' | 'denied';
  reviewerId: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialCreatorAnalytics {
  totalPosts: number;
  publishedPosts: number;
  draftPosts: number;
  scheduledPosts: number;
  totalLikes: number;
  totalReactions: number;
  totalComments: number;
  totalReposts: number;
  totalViews: number;
  followerCount: number;
  followingCount: number;
  topPosts: {
    id: string;
    postType: SocialPostType;
    excerpt: string;
    likeCount: number;
    commentCount: number;
    repostCount: number;
    viewCount: number;
    createdAt: string;
  }[];
}

export interface SocialTrendingTopic {
  tag: string;
  postCount: number;
}

export interface SocialReport {
  id: string;
  reporterId?: string;
  targetType: SocialReportTargetType;
  targetId: string;
  category: SocialReportCategory;
  details: string;
  status: SocialReportStatus;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialModerationAction {
  id: string;
  moderatorId: string;
  reportId: string | null;
  targetType: string;
  targetId: string;
  actionType: SocialModerationActionType;
  reason: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface SocialFeedbackSummary {
  feedbackOpen: boolean;
  feedbackPublicResults: boolean;
  viewerVote: SocialFeedbackVote | null;
  viewerComment: string | null;
  totalsVisible: boolean;
  likeCount: number | null;
  notLikeCount: number | null;
  totalCount: number | null;
  likePercent: number | null;
  notLikePercent: number | null;
  minVotes: number;
  positiveThreshold: number;
  negativeThreshold: number;
  recommendation: 'insufficient_votes' | 'positive_signal' | 'mixed_signal' | 'concern_signal' | null;
  decisionNote: string | null;
}

export interface SocialAuditLog {
  id: string;
  actorId: string | null;
  actorEmail: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  reason: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  createdAt: string;
}

export interface SocialBetaTester {
  userId: string;
  role: 'tester' | 'moderator' | 'admin';
  status: 'invited' | 'active' | 'revoked';
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export const SOCIAL_DEFAULT_LAUNCH_UTC = '2027-01-16T00:00:00Z';

export const SOCIAL_POST_TYPES: SocialPostType[] = [
  'text',
  'image',
  'video',
  'gallery',
  'movie',
  'tv',
  'anime',
  'review',
  'recommendation',
  'discussion',
  'question',
  'poll',
  'content_ref',
  'watchlist',
  'watch_party_invite',
  'quote',
  'repost',
  'link',
  'event_share'
];

export const SOCIAL_COMMUNITY_CATEGORIES: { id: SocialCommunityCategory; label: string }[] = [
  { id: 'movies', label: 'Movies' },
  { id: 'television', label: 'Television' },
  { id: 'anime', label: 'Anime' },
  { id: 'animation', label: 'Animation' },
  { id: 'sci_fi', label: 'Sci-Fi' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'horror', label: 'Horror' },
  { id: 'documentaries', label: 'Documentaries' },
  { id: 'international', label: 'International' },
  { id: 'general', label: 'General Entertainment' }
];

export const SOCIAL_REPORT_CATEGORIES: { id: SocialReportCategory; label: string }[] = [
  { id: 'harassment', label: 'Harassment' },
  { id: 'bullying', label: 'Bullying' },
  { id: 'hate_speech', label: 'Hate speech' },
  { id: 'spam', label: 'Spam' },
  { id: 'scam', label: 'Scam or fraud' },
  { id: 'impersonation', label: 'Impersonation' },
  { id: 'explicit_content', label: 'Explicit content' },
  { id: 'violence', label: 'Violence or threats' },
  { id: 'self_harm', label: 'Self-harm' },
  { id: 'privacy_violation', label: 'Privacy violation' },
  { id: 'other', label: 'Other' }
];

export const SOCIAL_LIMITS = {
  handleMin: 3,
  handleMax: 30,
  displayNameMax: 60,
  bioMax: 300,
  postBodyMax: 2000,
  pollQuestionMax: 280,
  pollOptionMin: 2,
  pollOptionMax: 6,
  pollOptionLabelMax: 80,
  commentBodyMax: 1000,
  storyCaptionMax: 500,
  storyDurationMs: 24 * 60 * 60 * 1000,
  messageBodyMax: 2000,
  reportDetailsMax: 1000,
  feedbackCommentMax: 400,
  postImageMaxBytes: 10 * 1024 * 1024,
  postVideoMaxBytes: 25 * 1024 * 1024,
  storyMediaMaxBytes: 25 * 1024 * 1024,
  communityMediaMaxBytes: 10 * 1024 * 1024,
  avatarMaxBytes: 5 * 1024 * 1024,
  maxPostMediaItems: 6,
  maxFeedPageSize: 50,
  defaultFeedPageSize: 20
} as const;

export const SOCIAL_RESERVED_HANDLES = new Set([
  'admin', 'administrator', 'ultraplus', 'ultra', 'ultra_plus', 'support', 'help',
  'moderator', 'mod', 'staff', 'official', 'system', 'root', 'security', 'safety',
  'fero', 'social', 'discover', 'stories', 'messages', 'calls', 'notifications',
  'settings', 'privacy', 'saved', 'info', 'api', 'legal', 'terms', 'dmca', 'status',
  'null', 'undefined', 'communities', 'events', 'collections', 'creator'
]);

export const SOCIAL_DEFAULT_NOTIFICATION_PREFS: SocialNotificationPrefs = {
  likes: true,
  comments: true,
  replies: true,
  mentions: true,
  follows: true,
  follow_requests: true,
  story_views: false,
  story_reactions: true,
  story_replies: true,
  messages: true,
  calls: true,
  moderation: true,
  release_updates: true,
  communities: true,
  events: true
};

export const SOCIAL_DEFAULT_FEATURE_FLAGS: SocialFeatureFlags = {
  posts: true,
  comments: true,
  likes: true,
  saves: true,
  polls: true,
  stories: true,
  discovery: true,
  messaging: true,
  voice_calls: true,
  video_calls: true,
  notifications: true,
  feedback: true,
  public_profiles: true,
  media_uploads: true
};
