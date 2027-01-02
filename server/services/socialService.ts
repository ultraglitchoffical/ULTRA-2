// ULTRA+ Social Platform — Server-Side Domain Service (Community 2.0)
// Centralizes ALL business logic, authorization, launch-timer authority,
// 24h Story expiration, Highlights, Communities & RBAC, Collections, Events,
// Messaging 2.0 + WebRTC signaling, Human Moderation + Appeals (ZERO AI moderator),
// and Audit Logging.

import crypto from 'crypto';
import {
  SOCIAL_COMMUNITY_CATEGORIES,
  SOCIAL_DEFAULT_LAUNCH_UTC,
  SOCIAL_DEFAULT_NOTIFICATION_PREFS,
  SOCIAL_LIMITS,
  SOCIAL_POST_TYPES,
  SOCIAL_REPORT_CATEGORIES,
  SocialAccountStatus,
  SocialAuditLog,
  SocialAudienceOption,
  SocialCallSession,
  SocialCallSignal,
  SocialCallType,
  SocialCollection,
  SocialComment,
  SocialCommunity,
  SocialCommunityCategory,
  SocialCommunityMember,
  SocialCommunityRole,
  SocialCommunitySummary,
  SocialConversation,
  SocialCreatorAnalytics,
  SocialEffectiveStatus,
  SocialEvent,
  SocialEventRsvpStatus,
  SocialEventType,
  SocialFeedFeedbackType,
  SocialFeedbackSummary,
  SocialFeedbackVote,
  SocialMessage,
  SocialModerationActionType,
  SocialModerationAppeal,
  SocialNotification,
  SocialNotificationType,
  SocialPost,
  SocialPostType,
  SocialProfile,
  SocialReleaseConfig,
  SocialReleaseState,
  SocialReport,
  SocialReportCategory,
  SocialReportStatus,
  SocialReportTargetType,
  SocialRole,
  SocialStory,
  SocialStoryHighlight,
  SocialStoryReaction,
  SocialStoryType,
  SocialTrendingTopic,
  SocialVisibility
} from '../../src/types/social';
import {
  detectSafeMediaMime,
  extractHashtags,
  extractMentions,
  isValidIsoUtcTimestamp,
  normalizeHandle,
  sanitizePlainText,
  sanitizeSafeHttpUrl,
  sanitizeStorageFileName,
  validateCommunitySlug,
  validateContentRef,
  validateCreatorLinks,
  validateExternalLink,
  validateHandle,
  validateRating,
  validateWatchPartyInvite
} from '../../src/utils/socialValidation';
import {
  RawSocialCommentRecord,
  RawSocialPostRecord,
  RawSocialStoryRecord,
  SocialDbHealth,
  SocialError,
  SocialRepository,
  SocialStorageBucket,
  aggregateReactions,
  toProfileSummary
} from './socialDb';

export interface SocialActor {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  isPlatformAdmin: boolean;
}

const VALID_RELEASE_STATES: SocialReleaseState[] = [
  'planned',
  'beta',
  'approved',
  'scheduled',
  'live',
  'delayed',
  'paused',
  'cancelled'
];
const VALID_VISIBILITIES: SocialVisibility[] = ['public', 'followers', 'private'];
const VALID_AUDIENCES: SocialAudienceOption[] = ['everyone', 'followers', 'nobody'];
const VALID_STORY_REACTIONS: SocialStoryReaction[] = ['like', 'love', 'laugh', 'wow', 'fire', 'clap'];
const VALID_REPORT_TARGETS: SocialReportTargetType[] = [
  'account',
  'post',
  'comment',
  'story',
  'message',
  'community',
  'event',
  'collection',
  'emoji_pack'
];
const VALID_REPORT_CATEGORY_IDS = new Set<string>(SOCIAL_REPORT_CATEGORIES.map((c) => c.id));
const VALID_COMMUNITY_CATEGORIES = new Set<string>(SOCIAL_COMMUNITY_CATEGORIES.map((c) => c.id));
const VALID_MOD_ACTIONS: SocialModerationActionType[] = [
  'warn',
  'remove_content',
  'restore_content',
  'hide_content',
  'restrict_account',
  'suspend_account',
  'reinstate_account',
  'dismiss_report',
  'escalate'
];
const VALID_EVENT_TYPES: SocialEventType[] = ['discussion', 'watch_session', 'qa', 'community_meetup'];

function getConfiguredTurnUrls(): string[] {
  const rawUrls = (process.env.SOCIAL_TURN_URLS || process.env.SOCIAL_TURN_URL || '').trim();
  if (!rawUrls) return [];
  let urls: string[] = [];
  try {
    const parsed = JSON.parse(rawUrls);
    if (Array.isArray(parsed)) urls = parsed.filter((value): value is string => typeof value === 'string');
    else if (typeof parsed === 'string') urls = [parsed];
  } catch {
    urls = rawUrls.split(/[\\s,;]+/);
  }
  return [...new Set(urls.map((url) => url.trim()).filter((url) => /^turns?:/i.test(url)))];
}

function getConfiguredIceServers() {
  const stunServers = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'];
  const turnUrls = getConfiguredTurnUrls();
  const turnUser = (process.env.SOCIAL_TURN_USERNAME || '').trim();
  const turnCred = (process.env.SOCIAL_TURN_CREDENTIAL || '').trim();
  const turnConfigured = Boolean(turnUrls.length && turnUser && turnCred);
  const iceServers: RTCIceServer[] = [
    ...stunServers.map((urls) => ({ urls })),
    ...(turnConfigured ? [{ urls: turnUrls, username: turnUser, credential: turnCred }] : [])
  ];
  return { stunServers, turnConfigured, iceServers };
}

export function getCallingInfraStatus(signalingAvailable: boolean) {
  const { stunServers, turnConfigured } = getConfiguredIceServers();
  if (!signalingAvailable) {
    return {
      signalingAvailable: false,
      turnConfigured,
      stunServers,
      availabilityLabel: 'unavailable' as const,
      notice:
        'Voice and video calling requires Supabase Social signaling tables and server configuration before calls can connect.'
    };
  }
  if (!turnConfigured) {
    return {
      signalingAvailable: true,
      turnConfigured: false,
      stunServers,
      availabilityLabel: 'beta_stun_only' as const,
      notice:
        'Beta calling uses STUN-only peer connections. Configure SOCIAL_TURN_URLS, SOCIAL_TURN_USERNAME, and SOCIAL_TURN_CREDENTIAL for reliable cross-network relay.'
    };
  }
  return {
    signalingAvailable: true,
    turnConfigured: true,
    stunServers,
    availabilityLabel: 'available' as const,
    notice: 'Authenticated signaling and TURN relay are configured.'
  };
}

/**
 * Pure launch state evaluator.
 * Server clock (`nowMs`) is authoritative; `launchApproved` strictly overrides the timer.
 * Reaching `scheduledLaunchAt` with `launchApproved === false` NEVER launches the platform.
 */
export function evaluateEffectiveLaunchState(config: SocialReleaseConfig, nowMs: number): SocialReleaseState {
  if (!config.socialEnabled || config.maintenanceMode) {
    return 'paused';
  }
  if (config.releaseState === 'cancelled') return 'cancelled';
  if (config.releaseState === 'paused') return 'paused';
  if (config.releaseState === 'delayed') return 'delayed';

  const launchMs = Date.parse(config.scheduledLaunchAt || SOCIAL_DEFAULT_LAUNCH_UTC);
  const timerReached = Number.isFinite(launchMs) && nowMs >= launchMs;

  if (config.releaseState === 'live') {
    return config.launchApproved ? 'live' : config.betaEnabled ? 'beta' : 'planned';
  }
  if (config.launchApproved && (config.releaseState === 'approved' || config.releaseState === 'scheduled')) {
    return timerReached ? 'live' : 'scheduled';
  }
  if (config.betaEnabled || config.releaseState === 'beta') {
    return 'beta';
  }
  return 'planned';
}

export class SocialService {
  private repo: SocialRepository;
  private nowFn: () => number;

  constructor(repo: SocialRepository, nowFn: () => number = () => Date.now()) {
    this.repo = repo;
    this.nowFn = nowFn;
  }

  private nowMs(): number {
    return this.nowFn();
  }

  private nowIso(): string {
    return new Date(this.nowFn()).toISOString();
  }

  private fallbackSummary(uid: string) {
    return {
      userId: uid,
      handle: 'member',
      displayName: 'ULTRA+ Member',
      avatarUrl: null,
      isPrivate: false,
      status: 'active' as SocialAccountStatus,
      isCreator: false
    };
  }

  async getHealth(): Promise<SocialDbHealth> {
    return this.repo.getHealth();
  }

  async resolveRole(actor: SocialActor | null): Promise<{ role: SocialRole; isBetaTester: boolean }> {
    if (!actor) return { role: 'user', isBetaTester: false };
    if (actor.isPlatformAdmin) return { role: 'admin', isBetaTester: true };
    const tester = await this.repo.getBetaTester(actor.uid);
    if (!tester || tester.status !== 'active') return { role: 'user', isBetaTester: false };
    return { role: tester.role, isBetaTester: true };
  }

  private isModeratorRole(role: SocialRole): boolean {
    return role === 'moderator' || role === 'admin';
  }

  private async getEffectiveStatusForActor(actor: SocialActor | null): Promise<SocialEffectiveStatus> {
    const health = await this.repo.getHealth();
    if (!health.serviceRoleConfigured || !health.schemaReady) {
      throw new SocialError(
        503,
        health.serviceRoleConfigured ? 'SOCIAL_SCHEMA_NOT_APPLIED' : 'SOCIAL_DB_NOT_CONFIGURED',
        health.detail
      );
    }

    const config = await this.repo.getReleaseConfig();
    const { role, isBetaTester } = await this.resolveRole(actor);
    const now = this.nowMs();
    const effectiveState = evaluateEffectiveLaunchState(config, now);
    const isModOrAdmin = this.isModeratorRole(role);

    const canAccessFullSocial =
      isModOrAdmin ||
      (effectiveState === 'live' && config.socialEnabled && !config.maintenanceMode) ||
      (effectiveState === 'beta' && config.betaEnabled && isBetaTester);

    const isLiveAnnouncementActive =
      effectiveState === 'live' &&
      config.launchApproved &&
      config.liveAnnouncementEnabled &&
      config.socialEnabled &&
      !config.maintenanceMode;

    return {
      serverNow: new Date(now).toISOString(),
      effectiveState,
      configuredState: config.releaseState,
      scheduledLaunchAt: config.scheduledLaunchAt,
      launchTimezone: config.launchTimezone,
      launchApproved: config.launchApproved,
      betaActive: effectiveState === 'beta',
      socialAccessible: canAccessFullSocial,
      isLiveAnnouncementActive,
      announcementText: config.liveAnnouncementText,
      maintenanceMode: config.maintenanceMode,
      canAccessFullSocial,
      userRole: role,
      isBetaTester,
      featureFlags: config.featureFlags,
      feedbackOpen: config.feedbackOpen,
      feedbackPublicResults: config.feedbackPublicResults,
      delayReason: config.delayReason,
      decisionNote: config.decisionNote,
      callingInfra: getCallingInfraStatus(true)
    };
  }

  async getStatus(actor: SocialActor | null): Promise<SocialEffectiveStatus> {
    return this.getEffectiveStatusForActor(actor);
  }

  async getCallingIceConfig(actor: SocialActor): Promise<{ iceServers: RTCIceServer[] }> {
    await this.requireFullAccess(actor);
    return { iceServers: getConfiguredIceServers().iceServers };
  }

  private async requireFullAccess(
    actor: SocialActor,
    featureFlag?: keyof SocialEffectiveStatus['featureFlags']
  ): Promise<SocialEffectiveStatus> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial) {
      throw new SocialError(
        403,
        'SOCIAL_ACCESS_RESTRICTED',
        status.effectiveState === 'beta'
          ? 'ULTRA+ Social is currently in controlled beta for approved testers.'
          : status.effectiveState === 'cancelled'
          ? 'The ULTRA+ Social release has been cancelled.'
          : status.effectiveState === 'paused'
          ? 'ULTRA+ Social is temporarily paused for maintenance.'
          : 'ULTRA+ Social is not yet live.'
      );
    }
    if (featureFlag && !status.featureFlags[featureFlag] && !this.isModeratorRole(status.userRole)) {
      throw new SocialError(403, 'FEATURE_DISABLED', `The ${featureFlag} feature is currently disabled.`);
    }
    return status;
  }

  private async requireActiveSocialProfile(actor: SocialActor, allowRestricted = false): Promise<SocialProfile> {
    const profile = await this.repo.getProfile(actor.uid);
    if (!profile) {
      throw new SocialError(403, 'SOCIAL_PROFILE_REQUIRED', 'Create your ULTRA+ Social identity first.');
    }
    if (profile.status === 'suspended') {
      const until = profile.suspendedUntil ? Date.parse(profile.suspendedUntil) : null;
      if (!until || until > this.nowMs()) {
        throw new SocialError(403, 'ACCOUNT_SUSPENDED', 'Your ULTRA+ Social account is currently suspended.');
      }
      const reinstated = await this.repo.updateProfileStatus(profile.userId, 'active', null, null);
      if (reinstated) return reinstated;
    }
    if (!allowRestricted && profile.status === 'restricted') {
      throw new SocialError(403, 'ACCOUNT_RESTRICTED', 'Your account is temporarily restricted from this action.');
    }
    return profile;
  }

  private async requireModerator(actor: SocialActor): Promise<SocialRole> {
    const { role } = await this.resolveRole(actor);
    if (!this.isModeratorRole(role)) {
      await this.repo.addSecurityEvent({
        eventType: 'unauthorized_mod_access',
        severity: 'high',
        userId: actor.uid,
        detail: 'Non-moderator attempted moderation action.'
      });
      throw new SocialError(403, 'FORBIDDEN', 'Moderator or administrator access is required.');
    }
    return role;
  }

  private async requireAdmin(actor: SocialActor): Promise<void> {
    const { role } = await this.resolveRole(actor);
    if (role !== 'admin') {
      await this.repo.addSecurityEvent({
        eventType: 'unauthorized_admin_access',
        severity: 'high',
        userId: actor.uid,
        detail: 'Non-admin attempted admin action.'
      });
      throw new SocialError(403, 'FORBIDDEN', 'Administrator access is required.');
    }
  }

  // ---------------------------------------------------------------------------
  // SOCIAL IDENTITY & PROFILES 2.0
  // ---------------------------------------------------------------------------

  async getMyProfile(actor: SocialActor): Promise<SocialProfile | null> {
    const profile = await this.repo.getProfile(actor.uid);
    if (!profile) return null;
    const [followers, following, posts] = await Promise.all([
      this.repo.getFollowerIds(actor.uid),
      this.repo.getFollowingIds(actor.uid),
      this.repo.listPosts({ authorId: actor.uid, publicationStatus: 'published', limit: 100 })
    ]);
    return {
      ...profile,
      followerCount: followers.length,
      followingCount: following.length,
      postCount: posts.length
    };
  }

  async upsertMyProfile(actor: SocialActor, input: Record<string, unknown>): Promise<SocialProfile> {
    await this.requireFullAccess(actor);
    const existing = await this.repo.getProfile(actor.uid);

    const rawHandle = typeof input.handle === 'string' ? input.handle : existing?.handle || '';
    const handleCheck = validateHandle(rawHandle);
    if (handleCheck.ok === false) {
      throw new SocialError(400, 'INVALID_HANDLE', handleCheck.error);
    }

    const existingWithHandle = await this.repo.getProfileByHandle(handleCheck.handle);
    if (existingWithHandle && existingWithHandle.userId !== actor.uid) {
      throw new SocialError(409, 'HANDLE_TAKEN', 'That username is already taken.');
    }

    const displayName = sanitizePlainText(
      input.displayName ?? existing?.displayName ?? actor.displayName ?? '',
      SOCIAL_LIMITS.displayNameMax,
      false
    );
    if (!displayName) {
      throw new SocialError(400, 'INVALID_DISPLAY_NAME', 'Display name is required.');
    }

    const bio = sanitizePlainText(input.bio ?? existing?.bio ?? '', SOCIAL_LIMITS.bioMax, true);
    const avatarUrl =
      input.avatarUrl === null
        ? null
        : input.avatarUrl !== undefined
        ? sanitizeSafeHttpUrl(input.avatarUrl)
        : existing?.avatarUrl ?? null;
    const coverUrl =
      input.coverUrl === null
        ? null
        : input.coverUrl !== undefined
        ? sanitizeSafeHttpUrl(input.coverUrl)
        : existing?.coverUrl ?? null;

    const isPrivate = typeof input.isPrivate === 'boolean' ? input.isPrivate : existing?.isPrivate ?? false;
    const whoCanFollow =
      input.whoCanFollow === 'everyone' || input.whoCanFollow === 'approval_required' || input.whoCanFollow === 'nobody'
        ? input.whoCanFollow
        : existing?.whoCanFollow ?? (isPrivate ? 'approval_required' : 'everyone');
    const whoCanMessage = VALID_AUDIENCES.includes(input.whoCanMessage as SocialAudienceOption)
      ? (input.whoCanMessage as SocialAudienceOption)
      : existing?.whoCanMessage ?? 'followers';
    const whoCanCall = VALID_AUDIENCES.includes(input.whoCanCall as SocialAudienceOption)
      ? (input.whoCanCall as SocialAudienceOption)
      : existing?.whoCanCall ?? 'followers';
    const whoCanSeePosts = VALID_VISIBILITIES.includes(input.whoCanSeePosts as SocialVisibility)
      ? (input.whoCanSeePosts as SocialVisibility)
      : existing?.whoCanSeePosts ?? (isPrivate ? 'followers' : 'public');
    const whoCanSeeStories = VALID_VISIBILITIES.includes(input.whoCanSeeStories as SocialVisibility)
      ? (input.whoCanSeeStories as SocialVisibility)
      : existing?.whoCanSeeStories ?? 'followers';
    const whoCanMention = VALID_AUDIENCES.includes(input.whoCanMention as SocialAudienceOption)
      ? (input.whoCanMention as SocialAudienceOption)
      : existing?.whoCanMention ?? 'followers';
    const whoCanFind = VALID_AUDIENCES.includes(input.whoCanFind as SocialAudienceOption)
      ? (input.whoCanFind as SocialAudienceOption)
      : existing?.whoCanFind ?? 'everyone';
    const discoverable = typeof input.discoverable === 'boolean' ? input.discoverable : existing?.discoverable ?? true;
    const hideActivityStatus =
      typeof input.hideActivityStatus === 'boolean' ? input.hideActivityStatus : existing?.hideActivityStatus ?? false;

    const notificationPrefs = {
      ...SOCIAL_DEFAULT_NOTIFICATION_PREFS,
      ...(existing?.notificationPrefs || {}),
      ...(input.notificationPrefs && typeof input.notificationPrefs === 'object'
        ? Object.fromEntries(
            Object.entries(input.notificationPrefs as Record<string, unknown>).filter(
              ([k, v]) => k in SOCIAL_DEFAULT_NOTIFICATION_PREFS && typeof v === 'boolean'
            )
          )
        : {})
    };

    const interests = Array.isArray(input.interests)
      ? input.interests.map((x) => sanitizePlainText(x, 36, false)).filter(Boolean).slice(0, 12)
      : existing?.interests || [];
    const favoriteGenres = Array.isArray(input.favoriteGenres)
      ? input.favoriteGenres.map((x) => sanitizePlainText(x, 36, false)).filter(Boolean).slice(0, 10)
      : existing?.favoriteGenres || [];
    const favoriteTitles = Array.isArray(input.favoriteTitles)
      ? input.favoriteTitles.map(validateContentRef).filter((x): x is NonNullable<typeof x> => Boolean(x)).slice(0, 8)
      : existing?.favoriteTitles || [];

    const validAccents = new Set(['slate', 'cobalt', 'emerald', 'amber', 'rose', 'violet']);
    const validLayouts = new Set(['standard', 'editorial', 'compact']);
    const validHeaders = new Set(['minimal', 'banner', 'split']);
    const rawTheme = input.themeConfig && typeof input.themeConfig === 'object' ? (input.themeConfig as any) : null;
    const themeConfig = rawTheme
      ? {
          accent: validAccents.has(rawTheme.accent) ? rawTheme.accent : existing?.themeConfig?.accent || 'slate',
          layout: validLayouts.has(rawTheme.layout) ? rawTheme.layout : existing?.themeConfig?.layout || 'standard',
          headerStyle: validHeaders.has(rawTheme.headerStyle)
            ? rawTheme.headerStyle
            : existing?.themeConfig?.headerStyle || 'minimal'
        }
      : existing?.themeConfig || { accent: 'slate', layout: 'standard', headerStyle: 'minimal' };

    const isCreator = typeof input.isCreator === 'boolean' ? input.isCreator : existing?.isCreator ?? false;
    const creatorTagline =
      input.creatorTagline !== undefined
        ? sanitizePlainText(input.creatorTagline, 120, false)
        : existing?.creatorTagline || '';
    const creatorLinks =
      input.creatorLinks !== undefined ? validateCreatorLinks(input.creatorLinks) : existing?.creatorLinks || [];
    const featuredPostIds = Array.isArray(input.featuredPostIds)
      ? input.featuredPostIds.map((x) => sanitizePlainText(x, 64, false)).filter(Boolean).slice(0, 4)
      : existing?.featuredPostIds || [];

    const rawFeedPrefs =
      input.feedPreferences && typeof input.feedPreferences === 'object' ? (input.feedPreferences as any) : null;
    const feedPreferences = rawFeedPrefs
      ? {
          hideSpoilers:
            typeof rawFeedPrefs.hideSpoilers === 'boolean'
              ? rawFeedPrefs.hideSpoilers
              : existing?.feedPreferences?.hideSpoilers ?? true,
          defaultTab:
            typeof rawFeedPrefs.defaultTab === 'string'
              ? (rawFeedPrefs.defaultTab as any)
              : existing?.feedPreferences?.defaultTab || 'for_you',
          mutedTopics: Array.isArray(rawFeedPrefs.mutedTopics)
            ? rawFeedPrefs.mutedTopics
                .map((t: unknown) => sanitizePlainText(t, 48, false).toLowerCase())
                .filter(Boolean)
                .slice(0, 30)
            : existing?.feedPreferences?.mutedTopics || []
        }
      : existing?.feedPreferences || { hideSpoilers: true, defaultTab: 'for_you' as const, mutedTopics: [] };

    const now = this.nowIso();
    return this.repo.upsertProfile({
      userId: actor.uid,
      handle: handleCheck.handle,
      displayName,
      bio,
      avatarUrl,
      coverUrl,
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
      notificationPrefs,
      status: existing?.status ?? 'active',
      suspendedUntil: existing?.suspendedUntil ?? null,
      restrictionReason: existing?.restrictionReason ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      interests,
      favoriteGenres,
      favoriteTitles,
      themeConfig,
      isCreator,
      creatorTagline,
      creatorLinks,
      featuredPostIds,
      feedPreferences
    });
  }

  async getPublicProfileByHandle(actor: SocialActor | null, rawHandle: string): Promise<SocialProfile> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial && !status.featureFlags.public_profiles) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Social profiles are not yet publicly available.');
    }

    const handle = normalizeHandle(rawHandle);
    const target = await this.repo.getProfileByHandle(handle);
    if (!target) {
      throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
    }

    const isSelf = Boolean(actor && actor.uid === target.userId);
    const isMod = this.isModeratorRole(status.userRole);

    if (!isSelf && !isMod) {
      if (target.status === 'suspended') {
        throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
      }
      if (actor && (await this.repo.isBlockedEitherWay(actor.uid, target.userId))) {
        throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
      }
    }

    const [followers, following, posts, viewerIsFollowing, pendingReq, mutedIds, blockedIds] = await Promise.all([
      this.repo.getFollowerIds(target.userId),
      this.repo.getFollowingIds(target.userId),
      this.repo.listPosts({ authorId: target.userId, limit: 100 }),
      actor && !isSelf ? this.repo.isFollowing(actor.uid, target.userId) : Promise.resolve(false),
      actor && !isSelf ? this.repo.getFollowRequest(actor.uid, target.userId) : Promise.resolve(null),
      actor && !isSelf ? this.repo.listMutedIds(actor.uid) : Promise.resolve([]),
      actor && !isSelf ? this.repo.listBlockedIds(actor.uid) : Promise.resolve([])
    ]);

    const visiblePosts = posts.filter((p) =>
      this.canViewerSeePostRecord(p, target, actor?.uid ?? null, viewerIsFollowing, isMod)
    );

    return {
      userId: target.userId,
      handle: target.handle,
      displayName: target.displayName,
      bio: target.bio,
      avatarUrl: target.avatarUrl,
      coverUrl: target.coverUrl,
      isPrivate: target.isPrivate,
      whoCanFollow: target.whoCanFollow,
      whoCanMessage: target.whoCanMessage,
      whoCanCall: target.whoCanCall,
      whoCanSeePosts: target.whoCanSeePosts,
      whoCanSeeStories: target.whoCanSeeStories,
      whoCanMention: target.whoCanMention,
      whoCanFind: target.whoCanFind,
      discoverable: target.discoverable,
      hideActivityStatus: target.hideActivityStatus,
      notificationPrefs: isSelf ? target.notificationPrefs : SOCIAL_DEFAULT_NOTIFICATION_PREFS,
      status: target.status,
      suspendedUntil: isSelf || isMod ? target.suspendedUntil : null,
      restrictionReason: isSelf || isMod ? target.restrictionReason : null,
      createdAt: target.createdAt,
      updatedAt: target.updatedAt,
      interests: target.interests || [],
      favoriteGenres: target.favoriteGenres || [],
      favoriteTitles: target.favoriteTitles || [],
      themeConfig: target.themeConfig,
      isCreator: Boolean(target.isCreator),
      creatorTagline: target.creatorTagline || '',
      creatorLinks: target.creatorLinks || [],
      featuredPostIds: target.featuredPostIds || [],
      feedPreferences: isSelf ? target.feedPreferences : undefined,
      followerCount: followers.length,
      followingCount: following.length,
      postCount: visiblePosts.length,
      viewerIsFollowing,
      viewerHasPendingRequest: pendingReq?.status === 'pending',
      viewerIsMuted: mutedIds.includes(target.userId),
      viewerHasBlocked: blockedIds.includes(target.userId)
    };
  }

  async listProfileConnections(
    actor: SocialActor | null,
    rawHandle: string,
    kind: 'followers' | 'following'
  ) {
    const profile = await this.getPublicProfileByHandle(actor, rawHandle);
    const isSelf = Boolean(actor && actor.uid === profile.userId);
    const { role } = await this.resolveRole(actor);
    const isMod = this.isModeratorRole(role);
    if (profile.isPrivate && !isSelf && !isMod && !profile.viewerIsFollowing) {
      throw new SocialError(403, 'PROFILE_PRIVATE', 'Follow this private account to see connections.');
    }
    const ids =
      kind === 'followers'
        ? await this.repo.getFollowerIds(profile.userId)
        : await this.repo.getFollowingIds(profile.userId);
    const blocked = actor ? await this.repo.listAllBlockPairsInvolving(actor.uid) : new Set<string>();
    const filteredIds = ids.filter((id) => !blocked.has(id)).slice(0, 100);
    const map = await this.repo.getProfilesByIds(filteredIds);
    const viewerFollowing = actor ? new Set(await this.repo.getFollowingIds(actor.uid)) : new Set<string>();
    return filteredIds
      .map((id) => map.get(id))
      .filter((p): p is SocialProfile => Boolean(p) && p.status !== 'suspended')
      .map((p) => ({
        ...toProfileSummary(p),
        bio: p.bio,
        viewerIsFollowing: viewerFollowing.has(p.userId)
      }));
  }

  async getCreatorAnalytics(actor: SocialActor): Promise<SocialCreatorAnalytics> {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor, true);
    const [followers, following, allPosts] = await Promise.all([
      this.repo.getFollowerIds(actor.uid),
      this.repo.getFollowingIds(actor.uid),
      this.repo.listPosts({ authorId: actor.uid, limit: 100 })
    ]);

    const published = allPosts.filter((p) => (p.publicationStatus || 'published') === 'published');
    const drafts = allPosts.filter((p) => p.publicationStatus === 'draft');
    const scheduled = allPosts.filter((p) => p.publicationStatus === 'scheduled');

    let totalLikes = 0;
    let totalReactions = 0;
    let totalComments = 0;
    let totalReposts = 0;
    let totalViews = 0;

    const topPostsRaw: SocialCreatorAnalytics['topPosts'] = [];

    for (const p of published.slice(0, 40)) {
      const [likes, comments, reposts, reactions] = await Promise.all([
        this.repo.getPostLikeCount(p.id),
        this.repo.getCommentCount(p.id),
        this.repo.getPostRepostCount ? this.repo.getPostRepostCount(p.id) : Promise.resolve(0),
        this.repo.listPostReactions ? this.repo.listPostReactions(p.id) : Promise.resolve([])
      ]);
      const views = p.viewCount || 0;
      totalLikes += likes;
      totalComments += comments;
      totalReposts += reposts;
      totalReactions += reactions.length;
      totalViews += views;
      topPostsRaw.push({
        id: p.id,
        postType: p.postType,
        excerpt: (p.body || p.contentRef?.title || p.pollQuestion || 'Media post').slice(0, 90),
        likeCount: likes,
        commentCount: comments,
        repostCount: reposts,
        viewCount: views,
        createdAt: p.createdAt
      });
    }

    topPostsRaw.sort(
      (a, b) =>
        b.likeCount * 2 + b.commentCount * 3 + b.repostCount * 3 - (a.likeCount * 2 + a.commentCount * 3 + a.repostCount * 3)
    );

    return {
      totalPosts: allPosts.length,
      publishedPosts: published.length,
      draftPosts: drafts.length,
      scheduledPosts: scheduled.length,
      totalLikes,
      totalReactions,
      totalComments,
      totalReposts,
      totalViews,
      followerCount: followers.length || (me.followerCount ?? 0),
      followingCount: following.length || (me.followingCount ?? 0),
      topPosts: topPostsRaw.slice(0, 6)
    };
  }

  // ---------------------------------------------------------------------------
  // MEDIA UPLOAD (Magic-byte validated + Signed Upload URL helper)
  // ---------------------------------------------------------------------------

  async uploadMediaBase64(
    actor: SocialActor,
    bucket: SocialStorageBucket,
    dataBase64: string,
    fileNameHint = 'upload'
  ): Promise<{ storagePath: string; mimeType: string; byteSize: number; signedUrl: string }> {
    await this.requireFullAccess(actor, 'media_uploads');
    await this.requireActiveSocialProfile(actor);

    const cleaned = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleaned) throw new SocialError(400, 'EMPTY_FILE', 'No file content provided.');

    const buffer = Buffer.from(cleaned, 'base64');
    const maxBytes =
      bucket === 'social-avatars'
        ? SOCIAL_LIMITS.avatarMaxBytes
        : bucket === 'social-story-media' || bucket === 'social-post-media'
        ? SOCIAL_LIMITS.postVideoMaxBytes
        : SOCIAL_LIMITS.communityMediaMaxBytes;

    if (buffer.byteLength === 0 || buffer.byteLength > maxBytes) {
      throw new SocialError(400, 'FILE_TOO_LARGE', `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
    }

    const detectedMime = detectSafeMediaMime(new Uint8Array(buffer));
    if (!detectedMime) {
      throw new SocialError(400, 'UNSUPPORTED_FILE_TYPE', 'File signature is invalid or unsupported.');
    }

    const allowedByBucket: Record<SocialStorageBucket, string[]> = {
      'social-avatars': ['image/jpeg', 'image/png', 'image/webp'],
      'social-post-media': ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'],
      'social-story-media': ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'],
      'social-community-media': ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
    };
    if (!allowedByBucket[bucket].includes(detectedMime)) {
      throw new SocialError(400, 'UNSUPPORTED_FILE_TYPE', `File type ${detectedMime} is not allowed for ${bucket}.`);
    }

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'video/mp4': 'mp4',
      'video/webm': 'webm'
    };
    const safeName = sanitizeStorageFileName(`${crypto.randomUUID().slice(0, 12)}_${fileNameHint}`, extMap[detectedMime]);
    const storagePath = `${actor.uid}/${safeName}`;

    await this.repo.uploadPrivateMedia(bucket, storagePath, buffer, detectedMime);
    const signedUrl = await this.repo.getSignedMediaUrl(bucket, storagePath, bucket === 'social-story-media' ? 900 : 3600);
    return { storagePath, mimeType: detectedMime, byteSize: buffer.byteLength, signedUrl };
  }

  async signMediaUpload(
    actor: SocialActor,
    bucket: SocialStorageBucket,
    mimeTypeRaw: string,
    byteSize: number,
    fileNameHint = 'upload'
  ) {
    await this.requireFullAccess(actor, 'media_uploads');
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createSignedUploadUrl) {
      throw new SocialError(501, 'SIGNED_UPLOAD_UNAVAILABLE', 'Signed upload URLs are unavailable.');
    }
    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'image/gif': 'gif',
      'video/mp4': 'mp4',
      'video/webm': 'webm'
    };
    const ext = extMap[mimeTypeRaw];
    if (!ext) {
      throw new SocialError(400, 'UNSUPPORTED_FILE_TYPE', 'Unsupported media MIME type.');
    }
    const maxBytes =
      bucket === 'social-avatars'
        ? SOCIAL_LIMITS.avatarMaxBytes
        : bucket === 'social-community-media'
        ? SOCIAL_LIMITS.communityMediaMaxBytes
        : SOCIAL_LIMITS.postVideoMaxBytes;
    if (!Number.isFinite(byteSize) || byteSize <= 0 || byteSize > maxBytes) {
      throw new SocialError(400, 'FILE_TOO_LARGE', `File exceeds the ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
    }
    const safeName = sanitizeStorageFileName(`${crypto.randomUUID().slice(0, 12)}_${fileNameHint}`, ext);
    const storagePath = `${actor.uid}/${safeName}`;
    const signed = await this.repo.createSignedUploadUrl(bucket, storagePath);
    return { ...signed, bucket, storagePath };
  }

  // ---------------------------------------------------------------------------
  // RELATIONSHIPS: FOLLOWS, REQUESTS, BLOCKS & MUTES
  // ---------------------------------------------------------------------------

  async followOrRequest(actor: SocialActor, targetUserId: string): Promise<{ state: 'following' | 'requested' }> {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    if (actor.uid === targetUserId) throw new SocialError(400, 'INVALID_ACTION', 'You cannot follow yourself.');

    const target = await this.repo.getProfile(targetUserId);
    if (!target || target.status === 'suspended') throw new SocialError(404, 'PROFILE_NOT_FOUND', 'User not found.');

    if (await this.repo.isBlockedEitherWay(actor.uid, targetUserId)) {
      throw new SocialError(403, 'BLOCKED', 'You cannot interact with this account.');
    }
    if (target.whoCanFollow === 'nobody') {
      throw new SocialError(403, 'FOLLOW_DISABLED', 'This account is not accepting new followers.');
    }

    const already = await this.repo.isFollowing(actor.uid, targetUserId);
    if (already) return { state: 'following' };

    if (target.isPrivate || target.whoCanFollow === 'approval_required') {
      await this.repo.upsertFollowRequest(actor.uid, targetUserId, 'pending');
      await this.notify(
        target,
        actor.uid,
        'follow_request',
        'profile',
        actor.uid,
        `@${me.handle} requested to follow you.`,
        `follow_req:${actor.uid}`
      );
      return { state: 'requested' };
    }

    await this.repo.follow(actor.uid, targetUserId);
    await this.notify(
      target,
      actor.uid,
      'follow',
      'profile',
      actor.uid,
      `@${me.handle} started following you.`,
      `follow:${actor.uid}`
    );
    return { state: 'following' };
  }

  async unfollow(actor: SocialActor, targetUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.unfollow(actor.uid, targetUserId);
    const req = await this.repo.getFollowRequest(actor.uid, targetUserId);
    if (req && req.status === 'pending') {
      await this.repo.updateFollowRequestStatus(req.id, 'cancelled');
    }
  }

  async removeFollower(actor: SocialActor, followerUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.unfollow(followerUserId, actor.uid);
  }

  async listIncomingFollowRequests(actor: SocialActor) {
    await this.requireFullAccess(actor);
    const reqs = await this.repo.listIncomingFollowRequests(actor.uid);
    const profiles = await this.repo.getProfilesByIds(reqs.map((r) => r.requesterId));
    return reqs
      .map((r) => {
        const requester = profiles.get(r.requesterId);
        return requester ? { id: r.id, requester: toProfileSummary(requester), createdAt: r.createdAt } : null;
      })
      .filter(Boolean);
  }

  async respondToFollowRequest(actor: SocialActor, requestId: string, decision: 'accept' | 'reject'): Promise<void> {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    const req = await this.repo.getFollowRequestById(requestId);
    if (!req || req.targetId !== actor.uid || req.status !== 'pending') {
      throw new SocialError(404, 'REQUEST_NOT_FOUND', 'Follow request not found.');
    }
    if (await this.repo.isBlockedEitherWay(req.requesterId, actor.uid)) {
      await this.repo.updateFollowRequestStatus(requestId, 'rejected');
      throw new SocialError(403, 'BLOCKED', 'This account is blocked.');
    }
    if (decision === 'accept') {
      await this.repo.updateFollowRequestStatus(requestId, 'accepted');
      await this.repo.follow(req.requesterId, actor.uid);
      const requester = await this.repo.getProfile(req.requesterId);
      if (requester) {
        await this.notify(
          requester,
          actor.uid,
          'follow_request_accepted',
          'profile',
          actor.uid,
          `@${me.handle} accepted your follow request.`,
          `follow_acc:${actor.uid}`
        );
      }
    } else {
      await this.repo.updateFollowRequestStatus(requestId, 'rejected');
    }
  }

  async blockUser(actor: SocialActor, targetUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    if (actor.uid === targetUserId) throw new SocialError(400, 'INVALID_ACTION', 'You cannot block yourself.');
    await this.repo.block(actor.uid, targetUserId);
    await Promise.all([this.repo.unfollow(actor.uid, targetUserId), this.repo.unfollow(targetUserId, actor.uid)]);
    const r1 = await this.repo.getFollowRequest(actor.uid, targetUserId);
    if (r1?.status === 'pending') await this.repo.updateFollowRequestStatus(r1.id, 'cancelled');
    const r2 = await this.repo.getFollowRequest(targetUserId, actor.uid);
    if (r2?.status === 'pending') await this.repo.updateFollowRequestStatus(r2.id, 'rejected');
  }

  async unblockUser(actor: SocialActor, targetUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.unblock(actor.uid, targetUserId);
  }

  async listBlockedUsers(actor: SocialActor) {
    await this.requireFullAccess(actor);
    const ids = await this.repo.listBlockedIds(actor.uid);
    const profiles = await this.repo.getProfilesByIds(ids);
    return ids.map((id) => profiles.get(id)).filter((p): p is SocialProfile => Boolean(p)).map(toProfileSummary);
  }

  async muteUser(actor: SocialActor, targetUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    if (actor.uid === targetUserId) throw new SocialError(400, 'INVALID_ACTION', 'You cannot mute yourself.');
    await this.repo.mute(actor.uid, targetUserId);
  }

  async unmuteUser(actor: SocialActor, targetUserId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.unmute(actor.uid, targetUserId);
  }

  async listMutedUsers(actor: SocialActor) {
    await this.requireFullAccess(actor);
    const ids = await this.repo.listMutedIds(actor.uid);
    const profiles = await this.repo.getProfilesByIds(ids);
    return ids.map((id) => profiles.get(id)).filter((p): p is SocialProfile => Boolean(p)).map(toProfileSummary);
  }

  // ---------------------------------------------------------------------------
  // POSTS 2.0, POLLS, REACTIONS, REPOSTS, FEED RANKING & TOPIC FEEDBACK
  // ---------------------------------------------------------------------------

  private isPostPublished(post: RawSocialPostRecord): boolean {
    const status = post.publicationStatus || 'published';
    if (status === 'published') return true;
    if (status === 'scheduled' && post.scheduledFor && Date.parse(post.scheduledFor) <= this.nowMs()) {
      return true;
    }
    return false;
  }

  private canViewerSeePostRecord(
    post: RawSocialPostRecord,
    author: SocialProfile | undefined,
    viewerId: string | null,
    viewerFollowsAuthor: boolean,
    viewerIsMod: boolean
  ): boolean {
    if (viewerId && post.authorId === viewerId) return true;
    if (!this.isPostPublished(post)) return false;
    if (viewerIsMod) return true;
    if (!author || author.status === 'suspended') return false;
    if (post.moderationStatus !== 'active') return false;
    if (post.visibility === 'private') return false;
    if (post.visibility === 'followers') return Boolean(viewerId && viewerFollowsAuthor);
    return true;
  }

  private async hydratePost(
    post: RawSocialPostRecord,
    viewerId: string | null,
    depth = 0
  ): Promise<SocialPost> {
    const [
      authorMap,
      mediaMap,
      likeCount,
      commentCount,
      liked,
      saved,
      pollVotes,
      rawReactions,
      repostCount,
      reposted,
      community
    ] = await Promise.all([
      this.repo.getProfilesByIds([post.authorId]),
      this.repo.getPostMedia([post.id]),
      this.repo.getPostLikeCount(post.id),
      this.repo.getCommentCount(post.id),
      viewerId ? this.repo.hasLikedPost(post.id, viewerId) : Promise.resolve(false),
      viewerId ? this.repo.hasSavedPost(post.id, viewerId) : Promise.resolve(false),
      post.postType === 'poll' ? this.repo.getPollVotes(post.id) : Promise.resolve([]),
      this.repo.listPostReactions ? this.repo.listPostReactions(post.id) : Promise.resolve([]),
      this.repo.getPostRepostCount ? this.repo.getPostRepostCount(post.id) : Promise.resolve(0),
      viewerId && this.repo.hasRepostedPost ? this.repo.hasRepostedPost(post.id, viewerId) : Promise.resolve(false),
      post.communityId && this.repo.getCommunity ? this.repo.getCommunity(post.communityId) : Promise.resolve(null)
    ]);

    const author = authorMap.get(post.authorId);
    const authorSummary = author ? toProfileSummary(author) : this.fallbackSummary(post.authorId);

    let viewerPollOptionId: string | null = null;
    const pollOptions = post.pollOptions
      ? post.pollOptions.map((opt) => {
          const votes = pollVotes.filter((v) => v.optionId === opt.id);
          if (viewerId && votes.some((v) => v.userId === viewerId)) {
            viewerPollOptionId = opt.id;
          }
          return { id: opt.id, label: opt.label, voteCount: votes.length };
        })
      : null;

    let quotedPost: SocialPost | null = null;
    if (depth === 0 && post.quotedPostId) {
      const qp = await this.repo.getPost(post.quotedPostId);
      if (qp && qp.moderationStatus === 'active' && this.isPostPublished(qp) && qp.visibility !== 'private') {
        const blocked = viewerId ? await this.repo.isBlockedEitherWay(viewerId, qp.authorId) : false;
        if (!blocked) {
          quotedPost = await this.hydratePost(qp, viewerId, 1);
        }
      }
    }

    let repostedPost: SocialPost | null = null;
    if (depth === 0 && post.repostedPostId) {
      const rp = await this.repo.getPost(post.repostedPostId);
      if (rp && rp.moderationStatus === 'active' && this.isPostPublished(rp) && rp.visibility !== 'private') {
        const blocked = viewerId ? await this.repo.isBlockedEitherWay(viewerId, rp.authorId) : false;
        if (!blocked) {
          repostedPost = await this.hydratePost(rp, viewerId, 1);
        }
      }
    }

    const communitySummary: SocialCommunitySummary | null = community
      ? {
          id: community.id,
          slug: community.slug,
          name: community.name,
          category: community.category,
          privacy: community.privacy,
          avatarUrl: community.avatarUrl,
          memberCount: community.memberCount
        }
      : null;

    return {
      id: post.id,
      authorId: post.authorId,
      author: authorSummary,
      postType: post.postType,
      body: post.body,
      contentRef: post.contentRef,
      pollQuestion: post.pollQuestion,
      pollOptions,
      pollEndsAt: post.pollEndsAt,
      viewerPollOptionId,
      visibility: post.visibility,
      moderationStatus: post.moderationStatus,
      isEdited: post.isEdited,
      editedAt: post.editedAt,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      media: mediaMap.get(post.id) || [],
      likeCount,
      commentCount,
      viewerHasLiked: liked,
      viewerHasSaved: saved,
      communityId: post.communityId ?? null,
      community: communitySummary,
      rating: post.rating ?? null,
      isSpoiler: Boolean(post.isSpoiler),
      spoilerLabel: post.spoilerLabel ?? null,
      hashtags: post.hashtags || [],
      externalLink: post.externalLink ?? null,
      watchPartyInvite: post.watchPartyInvite ?? null,
      quotedPostId: post.quotedPostId ?? null,
      quotedPost,
      repostedPostId: post.repostedPostId ?? null,
      repostedPost,
      publicationStatus: post.publicationStatus || 'published',
      scheduledFor: post.scheduledFor ?? null,
      isPinned: Boolean(post.isPinned),
      isAnnouncement: Boolean(post.isAnnouncement),
      viewCount: post.viewCount || 0,
      repostCount,
      viewerHasReposted: reposted,
      reactions: aggregateReactions(rawReactions, viewerId)
    };
  }

  async createPost(actor: SocialActor, input: Record<string, unknown>): Promise<SocialPost> {
    await this.requireFullAccess(actor, 'posts');
    const me = await this.requireActiveSocialProfile(actor);

    const postType = SOCIAL_POST_TYPES.includes(input.postType as SocialPostType)
      ? (input.postType as SocialPostType)
      : 'text';
    if (postType === 'poll') {
      await this.requireFullAccess(actor, 'polls');
    }

    const body = sanitizePlainText(input.body, SOCIAL_LIMITS.postBodyMax, true);
    const visibility = VALID_VISIBILITIES.includes(input.visibility as SocialVisibility)
      ? (input.visibility as SocialVisibility)
      : me.whoCanSeePosts;
    const contentRef = validateContentRef(input.contentRef);
    const rating = postType === 'review' || input.rating !== undefined ? validateRating(input.rating) : null;
    const isSpoiler = Boolean(input.isSpoiler);
    const spoilerLabel = isSpoiler ? sanitizePlainText(input.spoilerLabel, 120, false) || null : null;
    const externalLink = validateExternalLink(input.externalLink);
    const watchPartyInvite = validateWatchPartyInvite(input.watchPartyInvite);
    const hashtags = extractHashtags(body, input.hashtags);

    // Community membership & staff pin/announcement enforcement
    let communityId: string | null = null;
    let isPinned = false;
    let isAnnouncement = false;
    if (typeof input.communityId === 'string' && input.communityId.trim()) {
      const cid = input.communityId.trim();
      const com = this.repo.getCommunity ? await this.repo.getCommunity(cid) : null;
      if (!com || com.moderationStatus !== 'active') {
        throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
      }
      const mem = this.repo.getCommunityMember ? await this.repo.getCommunityMember(com.id, actor.uid) : null;
      if (!mem || mem.status !== 'active') {
        throw new SocialError(403, 'COMMUNITY_MEMBERSHIP_REQUIRED', 'Join this community before posting in it.');
      }
      communityId = com.id;
      const isStaff = mem.role === 'owner' || mem.role === 'admin' || mem.role === 'moderator';
      isPinned = Boolean(input.isPinned && isStaff);
      isAnnouncement = Boolean(input.isAnnouncement && isStaff);
    } else if (input.isPinned) {
      isPinned = true; // owner pin on own profile
    }

    let quotedPostId: string | null = null;
    let quotedTargetAuthor: SocialProfile | null = null;
    if (typeof input.quotedPostId === 'string' && input.quotedPostId.trim()) {
      const targetPost = await this.getPostById(actor, input.quotedPostId.trim());
      quotedPostId = targetPost.id;
      quotedTargetAuthor = await this.repo.getProfile(targetPost.authorId);
    }

    let repostedPostId: string | null = null;
    if (typeof input.repostedPostId === 'string' && input.repostedPostId.trim()) {
      const targetPost = await this.getPostById(actor, input.repostedPostId.trim());
      repostedPostId = targetPost.id;
    }

    const publicationStatus: 'published' | 'draft' | 'scheduled' =
      input.publicationStatus === 'draft'
        ? 'draft'
        : input.publicationStatus === 'scheduled'
        ? 'scheduled'
        : 'published';

    let scheduledFor: string | null = null;
    if (publicationStatus === 'scheduled') {
      if (typeof input.scheduledFor !== 'string' || !isValidIsoUtcTimestamp(input.scheduledFor)) {
        throw new SocialError(400, 'INVALID_SCHEDULE', 'Scheduled posts require a valid ISO UTC timestamp.');
      }
      scheduledFor = new Date(Date.parse(input.scheduledFor)).toISOString();
    }

    let pollQuestion: string | null = null;
    let pollOptions: { id: string; label: string }[] | null = null;
    let pollEndsAt: string | null = null;

    if (postType === 'poll') {
      pollQuestion = sanitizePlainText(input.pollQuestion || body, SOCIAL_LIMITS.pollQuestionMax, false);
      const rawOpts = Array.isArray(input.pollOptions) ? input.pollOptions : [];
      const cleanedOpts = rawOpts
        .map((o) => sanitizePlainText(typeof o === 'string' ? o : (o as any)?.label, SOCIAL_LIMITS.pollOptionLabelMax, false))
        .filter(Boolean)
        .slice(0, SOCIAL_LIMITS.pollOptionMax);
      if (!pollQuestion || cleanedOpts.length < SOCIAL_LIMITS.pollOptionMin) {
        throw new SocialError(400, 'INVALID_POLL', 'Polls require a question and at least 2 options.');
      }
      pollOptions = cleanedOpts.map((label, idx) => ({ id: `opt_${idx + 1}`, label }));
      pollEndsAt = new Date(this.nowMs() + 7 * 24 * 60 * 60 * 1000).toISOString();
    }

    const mediaItems = Array.isArray(input.media) ? input.media : [];
    if (
      !body &&
      !contentRef &&
      !externalLink &&
      !watchPartyInvite &&
      !quotedPostId &&
      !repostedPostId &&
      mediaItems.length === 0 &&
      postType !== 'poll' &&
      publicationStatus === 'published'
    ) {
      throw new SocialError(400, 'EMPTY_POST', 'Write something, attach media, or reference a title before posting.');
    }

    const post = await this.repo.createPost({
      authorId: actor.uid,
      postType,
      body,
      contentRef,
      pollQuestion,
      pollOptions,
      pollEndsAt,
      visibility,
      moderationStatus: 'active',
      communityId,
      rating,
      isSpoiler,
      spoilerLabel,
      hashtags,
      externalLink,
      watchPartyInvite,
      quotedPostId,
      repostedPostId,
      publicationStatus,
      scheduledFor,
      isPinned,
      isAnnouncement,
      viewCount: 0
    });

    for (let idx = 0; idx < Math.min(SOCIAL_LIMITS.maxPostMediaItems, mediaItems.length); idx++) {
      const m = mediaItems[idx];
      if (m && typeof m === 'object' && typeof (m as any).storagePath === 'string') {
        const sp = String((m as any).storagePath);
        if (!sp.startsWith(`${actor.uid}/`)) {
          throw new SocialError(403, 'INVALID_MEDIA_OWNER', 'Media path does not belong to this account.');
        }
        const mime = String((m as any).mimeType || 'image/jpeg');
        const mediaKind: 'image' | 'video' = mime.startsWith('video/') ? 'video' : 'image';
        await this.repo.addPostMedia({
          postId: post.id,
          ownerId: actor.uid,
          storagePath: sp,
          mimeType: mime,
          byteSize: Math.max(1, Math.min(SOCIAL_LIMITS.postVideoMaxBytes, Number((m as any).byteSize || 1))),
          altText: sanitizePlainText((m as any).altText, 300, false),
          mediaKind,
          sortOrder: idx
        });
      }
    }

    if (publicationStatus === 'published') {
      if (quotedTargetAuthor && quotedTargetAuthor.userId !== actor.uid) {
        await this.notify(
          quotedTargetAuthor,
          actor.uid,
          'quote',
          'post',
          post.id,
          `@${me.handle} quoted your post.`,
          `quote:${post.id}`
        );
      }

      const mentions = extractMentions(body);
      for (const handle of mentions) {
        const target = await this.repo.getProfileByHandle(handle);
        if (!target || target.userId === actor.uid) continue;
        if (await this.repo.isBlockedEitherWay(actor.uid, target.userId)) continue;
        if (target.whoCanMention === 'nobody') continue;
        if (target.whoCanMention === 'followers' && !(await this.repo.isFollowing(actor.uid, target.userId))) continue;
        if (post.visibility === 'private') continue;
        if (post.visibility === 'followers' && !(await this.repo.isFollowing(target.userId, actor.uid))) continue;
        await this.notify(
          target,
          actor.uid,
          'mention',
          'post',
          post.id,
          `@${me.handle} mentioned you in a post.`,
          `mention:${post.id}:${actor.uid}`
        );
      }
    }

    return this.hydratePost(post, actor.uid);
  }

  async getPostById(actor: SocialActor | null, postId: string): Promise<SocialPost> {
    const status = await this.getEffectiveStatusForActor(actor);
    const post = await this.repo.getPost(postId);
    if (!post) throw new SocialError(404, 'POST_NOT_FOUND', 'Post not found.');

    const author = await this.repo.getProfile(post.authorId);
    const isMod = this.isModeratorRole(status.userRole);
    const viewerFollows =
      actor && actor.uid !== post.authorId ? await this.repo.isFollowing(actor.uid, post.authorId) : false;

    if (actor && actor.uid !== post.authorId && !isMod) {
      if (await this.repo.isBlockedEitherWay(actor.uid, post.authorId)) {
        throw new SocialError(404, 'POST_NOT_FOUND', 'Post not found.');
      }
    }

    if (post.communityId && !isMod) {
      const com = this.repo.getCommunity ? await this.repo.getCommunity(post.communityId) : null;
      if (com && com.privacy === 'private') {
        const mem = actor && this.repo.getCommunityMember ? await this.repo.getCommunityMember(com.id, actor.uid) : null;
        if (!mem || mem.status !== 'active') {
          throw new SocialError(403, 'COMMUNITY_PRIVATE', 'Join this private community to view its posts.');
        }
      }
    }

    if (!this.canViewerSeePostRecord(post, author || undefined, actor?.uid ?? null, viewerFollows, isMod)) {
      throw new SocialError(403, 'POST_PRIVATE', 'You do not have permission to view this post.');
    }

    if (this.repo.incrementPostView && actor?.uid !== post.authorId && this.isPostPublished(post)) {
      this.repo.incrementPostView(post.id).catch(() => {});
    }

    return this.hydratePost(post, actor?.uid ?? null);
  }

  async listFeed(
    actor: SocialActor | null,
    options: {
      tab?: string;
      handle?: string;
      communityId?: string;
      hashtag?: string;
      profileTab?: string;
      limit?: number;
      before?: string;
    }
  ): Promise<{ items: SocialPost[]; nextCursor: string | null }> {
    const status = await this.getEffectiveStatusForActor(actor);
    const isMod = this.isModeratorRole(status.userRole);
    const tab = options.tab || 'home';
    const limit = Math.max(
      1,
      Math.min(SOCIAL_LIMITS.maxFeedPageSize, options.limit || SOCIAL_LIMITS.defaultFeedPageSize)
    );
    const beforeIso = options.before && isValidIsoUtcTimestamp(options.before) ? options.before : undefined;

    if (tab === 'saved') {
      if (!actor) throw new SocialError(401, 'AUTH_REQUIRED', 'Sign in to view saved posts.');
      const savedIds = await this.repo.getSavedPostIds(actor.uid);
      const result: SocialPost[] = [];
      for (const id of savedIds.slice(0, limit)) {
        try {
          result.push(await this.getPostById(actor, id));
        } catch {
          // Skip deleted/private/blocked posts silently
        }
      }
      return { items: result, nextCursor: null };
    }

    if (tab === 'drafts' || tab === 'scheduled') {
      if (!actor) throw new SocialError(401, 'AUTH_REQUIRED', 'Sign in to manage drafts.');
      const raw = await this.repo.listPosts({
        authorId: actor.uid,
        publicationStatus: tab === 'drafts' ? 'draft' : 'scheduled',
        limit
      });
      const filtered = raw.filter((p) => (p.publicationStatus || 'published') === (tab === 'drafts' ? 'draft' : 'scheduled'));
      const items = await Promise.all(filtered.map((p) => this.hydratePost(p, actor.uid)));
      return { items, nextCursor: null };
    }

    if (options.handle) {
      const target = await this.repo.getProfileByHandle(normalizeHandle(options.handle));
      if (!target) throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
      if (actor && actor.uid !== target.userId && !isMod && (await this.repo.isBlockedEitherWay(actor.uid, target.userId))) {
        throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Profile not found.');
      }
      const viewerFollows =
        actor && actor.uid !== target.userId ? await this.repo.isFollowing(actor.uid, target.userId) : false;

      if (options.profileTab === 'likes' && this.repo.listLikedPostIds) {
        const likedIds = await this.repo.listLikedPostIds(target.userId);
        const likedItems: SocialPost[] = [];
        for (const id of likedIds.slice(0, limit)) {
          try {
            likedItems.push(await this.getPostById(actor, id));
          } catch {
            // Skip inaccessible posts
          }
        }
        return { items: likedItems, nextCursor: null };
      }

      const raw = await this.repo.listPosts({ authorId: target.userId, limit: limit * 2, beforeIso });
      const visible = raw.filter((p) => {
        if (!this.isPostPublished(p) && actor?.uid !== target.userId) return false;
        if (options.profileTab === 'media') {
          return p.postType === 'image' || p.postType === 'video' || p.postType === 'gallery';
        }
        return this.canViewerSeePostRecord(p, target, actor?.uid ?? null, viewerFollows, isMod);
      });
      // Sort pinned profile posts first on main profile tab
      if (!options.profileTab || options.profileTab === 'posts') {
        visible.sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
      }
      const sliced = visible.slice(0, limit);
      const items = await Promise.all(sliced.map((p) => this.hydratePost(p, actor?.uid ?? null)));
      return { items, nextCursor: sliced.length === limit ? sliced[sliced.length - 1].createdAt : null };
    }

    if (!status.canAccessFullSocial) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'ULTRA+ Social feed is currently restricted.');
    }

    const [
      rawPosts,
      followingIds,
      blockedIds,
      mutedIds,
      hiddenIds,
      myProfile,
      communityMemberships,
      feedbackRows
    ] = await Promise.all([
      this.repo.listPosts({ communityId: options.communityId, limit: Math.min(120, limit * 4), beforeIso }),
      actor ? this.repo.getFollowingIds(actor.uid) : Promise.resolve([]),
      actor ? this.repo.listAllBlockPairsInvolving(actor.uid) : Promise.resolve(new Set<string>()),
      actor ? this.repo.listMutedIds(actor.uid) : Promise.resolve([]),
      actor ? this.repo.getHiddenPostIds(actor.uid) : Promise.resolve(new Set<string>()),
      actor ? this.repo.getProfile(actor.uid) : Promise.resolve(null),
      actor && this.repo.listUserCommunityMemberships
        ? this.repo.listUserCommunityMemberships(actor.uid)
        : Promise.resolve([]),
      actor && this.repo.listFeedFeedback ? this.repo.listFeedFeedback(actor.uid, 50) : Promise.resolve([])
    ]);

    const followingSet = new Set(followingIds);
    const mutedSet = new Set(mutedIds);
    const joinedCommunities = new Set(communityMemberships.filter((m) => m.status === 'active').map((m) => m.communityId));
    const mutedTopics = new Set<string>(
      ((myProfile?.feedPreferences?.mutedTopics || []) as string[]).map((t) => String(t).toLowerCase())
    );
    const viewerInterestTokens = new Set<string>([
      ...(myProfile?.interests || []).map((t) => t.toLowerCase()),
      ...(myProfile?.favoriteGenres || []).map((t) => t.toLowerCase())
    ]);

    const morePostIds = new Set(feedbackRows.filter((f) => f.feedbackType === 'more' && f.postId).map((f) => f.postId!));
    const lessPostIds = new Set(
      feedbackRows.filter((f) => (f.feedbackType === 'less' || f.feedbackType === 'less_relevant') && f.postId).map((f) => f.postId!)
    );
    for (const f of feedbackRows) {
      if (f.feedbackType === 'mute_topic' && f.topic) mutedTopics.add(f.topic.toLowerCase());
    }

    if (options.communityId && this.repo.getCommunity) {
      const com = await this.repo.getCommunity(options.communityId);
      if (!com || com.moderationStatus !== 'active') throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
      if (com.privacy === 'private' && !joinedCommunities.has(com.id) && !isMod) {
        throw new SocialError(403, 'COMMUNITY_PRIVATE', 'Join this community to view its feed.');
      }
    }

    const authors = await this.repo.getProfilesByIds(rawPosts.map((p) => p.authorId));
    const hashtagFilter = options.hashtag ? options.hashtag.replace(/^#+/, '').toLowerCase() : null;

    const filtered = rawPosts.filter((p) => {
      if (actor && hiddenIds.has(p.id)) return false;
      if (blockedIds.has(p.authorId)) return false;
      if (mutedSet.has(p.authorId) && p.authorId !== actor?.uid) return false;
      if (!this.isPostPublished(p)) return false;

      const author = authors.get(p.authorId);
      if (!this.canViewerSeePostRecord(p, author, actor?.uid ?? null, followingSet.has(p.authorId), isMod)) return false;

      // Muted topics filter (skip own posts)
      if (p.authorId !== actor?.uid && mutedTopics.size > 0) {
        const lowerBody = p.body.toLowerCase();
        const postTags = (p.hashtags || []).map((t) => t.toLowerCase());
        const refType = p.contentRef?.mediaType?.toLowerCase();
        if (postTags.some((t) => mutedTopics.has(t))) return false;
        if (refType && mutedTopics.has(refType)) return false;
        for (const mt of mutedTopics) {
          if (mt.length >= 3 && lowerBody.includes(mt)) return false;
        }
      }

      if (hashtagFilter && !(p.hashtags || []).some((h) => h.toLowerCase() === hashtagFilter)) {
        return false;
      }

      if (tab === 'following') {
        if (!actor) return false;
        return p.authorId === actor.uid || followingSet.has(p.authorId);
      }
      if (tab === 'communities') {
        if (options.communityId) return p.communityId === options.communityId;
        return Boolean(p.communityId && joinedCommunities.has(p.communityId));
      }
      if (tab === 'creators') {
        return Boolean(author?.isCreator);
      }
      if (tab === 'movies') {
        return p.postType === 'movie' || p.contentRef?.mediaType === 'movie';
      }
      if (tab === 'television') {
        return p.postType === 'tv' || p.contentRef?.mediaType === 'tv';
      }
      if (tab === 'anime') {
        return p.postType === 'anime' || p.contentRef?.mediaType === 'anime';
      }
      if (tab === 'entertainment') {
        return (
          p.postType === 'review' ||
          p.postType === 'recommendation' ||
          p.postType === 'watch_party_invite' ||
          Boolean(p.contentRef)
        );
      }
      if (tab === 'discover' || tab === 'trending') {
        return p.visibility === 'public';
      }
      return true;
    });

    if (options.communityId) {
      filtered.sort((a, b) => Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned)) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }

    const hydratedAll = await Promise.all(filtered.slice(0, Math.max(limit * 2, limit)).map((p) => this.hydratePost(p, actor?.uid ?? null)));

    if (tab === 'trending') {
      hydratedAll.sort(
        (a, b) =>
          b.likeCount * 2 + b.commentCount * 3 + (b.repostCount || 0) * 3 + (b.reactions?.length || 0) -
          (a.likeCount * 2 + a.commentCount * 3 + (a.repostCount || 0) * 3 + (a.reactions?.length || 0))
      );
    } else if ((tab === 'for_you' || tab === 'home') && !options.communityId) {
      const now = this.nowMs();
      hydratedAll.sort((a, b) => {
        const score = (post: SocialPost) => {
          const ageHours = Math.max(0.25, (now - Date.parse(post.createdAt)) / 3_600_000);
          const recency = 48 / (ageHours + 4);
          const engagement =
            post.likeCount * 1.5 +
            post.commentCount * 2.5 +
            (post.repostCount || 0) * 2.5 +
            (post.reactions?.reduce((acc, r) => acc + r.count, 0) || 0);
          const relationshipBoost =
            post.authorId === actor?.uid
              ? 4
              : followingSet.has(post.authorId)
              ? 12
              : post.communityId && joinedCommunities.has(post.communityId)
              ? 9
              : 0;
          let interestBoost = 0;
          for (const tag of post.hashtags || []) {
            if (viewerInterestTokens.has(tag.toLowerCase())) interestBoost += 5;
          }
          if (post.contentRef?.mediaType && viewerInterestTokens.has(post.contentRef.mediaType)) {
            interestBoost += 4;
          }
          const feedbackDelta = morePostIds.has(post.id) ? 10 : lessPostIds.has(post.id) ? -25 : 0;
          return recency + Math.min(20, engagement) + relationshipBoost + interestBoost + feedbackDelta;
        };
        return score(b) - score(a);
      });
    }

    const sliced = hydratedAll.slice(0, limit);
    return { items: sliced, nextCursor: sliced.length === limit ? sliced[sliced.length - 1].createdAt : null };
  }

  async editPost(actor: SocialActor, postId: string, input: Record<string, unknown>): Promise<SocialPost> {
    await this.requireFullAccess(actor, 'posts');
    await this.requireActiveSocialProfile(actor);
    const existing = await this.repo.getPost(postId);
    if (!existing) throw new SocialError(404, 'POST_NOT_FOUND', 'Post not found.');

    let isCommunityStaff = false;
    if (existing.communityId && this.repo.getCommunityMember) {
      const mem = await this.repo.getCommunityMember(existing.communityId, actor.uid);
      isCommunityStaff = Boolean(mem && mem.status === 'active' && (mem.role === 'owner' || mem.role === 'admin' || mem.role === 'moderator'));
    }

    if (existing.authorId !== actor.uid && !(isCommunityStaff && input.isPinned !== undefined && Object.keys(input).length === 1)) {
      throw new SocialError(403, 'FORBIDDEN', 'You can only edit your own posts.');
    }

    const patch: Parameters<SocialRepository['updatePost']>[1] = {};
    if (existing.authorId === actor.uid) {
      patch.isEdited = true;
      patch.editedAt = this.nowIso();
      if (input.body !== undefined) {
        patch.body = sanitizePlainText(input.body, SOCIAL_LIMITS.postBodyMax, true);
        patch.hashtags = extractHashtags(patch.body, input.hashtags);
      }
      if (VALID_VISIBILITIES.includes(input.visibility as SocialVisibility)) {
        patch.visibility = input.visibility as SocialVisibility;
      }
      if (input.contentRef !== undefined) {
        patch.contentRef = input.contentRef === null ? null : validateContentRef(input.contentRef);
      }
      if (input.rating !== undefined) {
        patch.rating = input.rating === null ? null : validateRating(input.rating);
      }
      if (typeof input.isSpoiler === 'boolean') {
        patch.isSpoiler = input.isSpoiler;
        patch.spoilerLabel = input.isSpoiler ? sanitizePlainText(input.spoilerLabel, 120, false) || null : null;
      }
      if (input.externalLink !== undefined) {
        patch.externalLink = input.externalLink === null ? null : validateExternalLink(input.externalLink);
      }
      if (input.publicationStatus === 'published' || input.publicationStatus === 'draft' || input.publicationStatus === 'scheduled') {
        patch.publicationStatus = input.publicationStatus;
        if (input.publicationStatus === 'scheduled' && typeof input.scheduledFor === 'string' && isValidIsoUtcTimestamp(input.scheduledFor)) {
          patch.scheduledFor = new Date(Date.parse(input.scheduledFor)).toISOString();
        } else if (input.publicationStatus === 'published') {
          patch.scheduledFor = null;
        }
      }
    }
    if (typeof input.isPinned === 'boolean' && (existing.authorId === actor.uid || isCommunityStaff)) {
      patch.isPinned = input.isPinned;
    }

    const updated = await this.repo.updatePost(postId, patch);
    if (!updated) throw new SocialError(404, 'POST_NOT_FOUND', 'Post not found.');
    return this.hydratePost(updated, actor.uid);
  }

  async deletePost(actor: SocialActor, postId: string): Promise<void> {
    await this.requireFullAccess(actor);
    const existing = await this.repo.getPost(postId);
    if (!existing) throw new SocialError(404, 'POST_NOT_FOUND', 'Post not found.');
    const { role } = await this.resolveRole(actor);
    let isCommunityStaff = false;
    if (existing.communityId && this.repo.getCommunityMember) {
      const mem = await this.repo.getCommunityMember(existing.communityId, actor.uid);
      isCommunityStaff = Boolean(mem && mem.status === 'active' && (mem.role === 'owner' || mem.role === 'admin' || mem.role === 'moderator'));
    }
    if (existing.authorId !== actor.uid && !this.isModeratorRole(role) && !isCommunityStaff) {
      throw new SocialError(403, 'FORBIDDEN', 'You can only delete your own posts.');
    }
    await this.repo.deletePost(postId);
  }

  async togglePostLike(
    actor: SocialActor,
    postId: string,
    liked: boolean
  ): Promise<{ likeCount: number; viewerHasLiked: boolean }> {
    await this.requireFullAccess(actor, 'likes');
    const me = await this.requireActiveSocialProfile(actor);
    const post = await this.getPostById(actor, postId);
    await this.repo.setPostLike(postId, actor.uid, liked);
    if (liked && post.authorId !== actor.uid) {
      const author = await this.repo.getProfile(post.authorId);
      if (author) {
        await this.notify(
          author,
          actor.uid,
          'post_like',
          'post',
          postId,
          `@${me.handle} liked your post.`,
          `like:${postId}:${actor.uid}`
        );
      }
    }
    return { likeCount: await this.repo.getPostLikeCount(postId), viewerHasLiked: liked };
  }

  async togglePostReaction(
    actor: SocialActor,
    postId: string,
    input: { reactionKey: string; isCustom?: boolean; customEmojiUrl?: string | null }
  ) {
    await this.requireFullAccess(actor, 'likes');
    const me = await this.requireActiveSocialProfile(actor);
    const post = await this.getPostById(actor, postId);
    if (!this.repo.togglePostReaction || !this.repo.listPostReactions) {
      throw new SocialError(501, 'REACTIONS_UNAVAILABLE', 'Post reactions require Community 2.0 schema.');
    }
    const reactionKey = sanitizePlainText(input.reactionKey, 64, false);
    if (!reactionKey) throw new SocialError(400, 'INVALID_REACTION', 'Reaction key is required.');
    const customEmojiUrl = input.isCustom ? sanitizeSafeHttpUrl(input.customEmojiUrl) : null;
    const isCustom = Boolean(input.isCustom && customEmojiUrl);
    const added = await this.repo.togglePostReaction(postId, actor.uid, reactionKey, isCustom, customEmojiUrl);

    if (added && post.authorId !== actor.uid) {
      const author = await this.repo.getProfile(post.authorId);
      if (author) {
        await this.notify(
          author,
          actor.uid,
          'post_reaction',
          'post',
          postId,
          `@${me.handle} reacted ${reactionKey} to your post.`,
          `react:${postId}:${actor.uid}:${reactionKey}`
        );
      }
    }
    const rows = await this.repo.listPostReactions(postId);
    return { reactions: aggregateReactions(rows, actor.uid), active: added };
  }

  async togglePostRepost(actor: SocialActor, postId: string, reposted: boolean) {
    await this.requireFullAccess(actor, 'posts');
    const me = await this.requireActiveSocialProfile(actor);
    const post = await this.getPostById(actor, postId);
    if (!this.repo.setPostRepost || !this.repo.getPostRepostCount) {
      throw new SocialError(501, 'REPOSTS_UNAVAILABLE', 'Reposts require Community 2.0 schema.');
    }
    await this.repo.setPostRepost(postId, actor.uid, reposted);
    if (reposted && post.authorId !== actor.uid) {
      const author = await this.repo.getProfile(post.authorId);
      if (author) {
        await this.notify(
          author,
          actor.uid,
          'repost',
          'post',
          postId,
          `@${me.handle} reposted your post.`,
          `repost:${postId}:${actor.uid}`
        );
      }
    }
    return { repostCount: await this.repo.getPostRepostCount(postId), viewerHasReposted: reposted };
  }

  async togglePostSave(actor: SocialActor, postId: string, saved: boolean): Promise<{ viewerHasSaved: boolean }> {
    await this.requireFullAccess(actor, 'saves');
    await this.requireActiveSocialProfile(actor, true);
    await this.getPostById(actor, postId);
    await this.repo.setPostSave(postId, actor.uid, saved);
    return { viewerHasSaved: saved };
  }

  async hidePost(actor: SocialActor, postId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.hidePost(postId, actor.uid);
  }

  async submitFeedFeedback(
    actor: SocialActor,
    input: { postId?: string | null; topic?: string | null; feedbackType: SocialFeedFeedbackType }
  ) {
    await this.requireFullAccess(actor);
    const profile = await this.requireActiveSocialProfile(actor, true);
    const allowed: SocialFeedFeedbackType[] = ['more', 'less', 'less_relevant', 'mute_topic'];
    if (!allowed.includes(input.feedbackType)) {
      throw new SocialError(400, 'INVALID_FEEDBACK', 'Unsupported feed feedback type.');
    }
    const topic = input.topic ? sanitizePlainText(input.topic, 80, false).toLowerCase() : null;
    if (this.repo.addFeedFeedback) {
      await this.repo.addFeedFeedback({
        userId: actor.uid,
        postId: input.postId || null,
        topic,
        feedbackType: input.feedbackType
      });
    }
    if ((input.feedbackType === 'less_relevant' || input.feedbackType === 'less') && input.postId) {
      await this.repo.hidePost(input.postId, actor.uid);
    }
    if (input.feedbackType === 'mute_topic' && topic) {
      const current = profile.feedPreferences || { hideSpoilers: true, defaultTab: 'for_you' as const, mutedTopics: [] };
      const nextTopics = Array.from(new Set([...(current.mutedTopics || []), topic])).slice(0, 30);
      await this.repo.upsertProfile({
        ...profile,
        feedPreferences: { ...current, mutedTopics: nextTopics }
      });
    }
    return { recorded: true, feedbackType: input.feedbackType, topic };
  }

  async votePoll(actor: SocialActor, postId: string, optionId: string): Promise<SocialPost> {
    await this.requireFullAccess(actor, 'polls');
    await this.requireActiveSocialProfile(actor);
    const post = await this.getPostById(actor, postId);
    if (post.postType !== 'poll' || !post.pollOptions) {
      throw new SocialError(400, 'NOT_A_POLL', 'This post is not a poll.');
    }
    if (post.pollEndsAt && Date.parse(post.pollEndsAt) <= this.nowMs()) {
      throw new SocialError(400, 'POLL_ENDED', 'This poll has ended.');
    }
    if (!post.pollOptions.some((o) => o.id === optionId)) {
      throw new SocialError(400, 'INVALID_OPTION', 'Invalid poll option.');
    }
    await this.repo.castPollVote(postId, actor.uid, optionId);
    return this.getPostById(actor, postId);
  }

  // Comments (strictly separate from media title comments)
  async listComments(actor: SocialActor | null, postId: string): Promise<SocialComment[]> {
    const status = await this.getEffectiveStatusForActor(actor);
    const isMod = this.isModeratorRole(status.userRole);
    await this.getPostById(actor, postId);

    const [raw, blockedIds, hiddenIds] = await Promise.all([
      this.repo.listCommentsByPost(postId),
      actor ? this.repo.listAllBlockPairsInvolving(actor.uid) : Promise.resolve(new Set<string>()),
      actor ? this.repo.getHiddenCommentIds(actor.uid) : Promise.resolve(new Set<string>())
    ]);
    const visible = raw.filter((c) => {
      if (actor && hiddenIds.has(c.id)) return false;
      if (!isMod && blockedIds.has(c.authorId)) return false;
      if (!isMod && c.moderationStatus !== 'active' && c.authorId !== actor?.uid) return false;
      return true;
    });
    const authors = await this.repo.getProfilesByIds(visible.map((c) => c.authorId));

    return Promise.all(
      visible.map(async (c) => {
        const [likeCount, liked] = await Promise.all([
          this.repo.getCommentLikeCount(c.id),
          actor ? this.repo.hasLikedComment(c.id, actor.uid) : Promise.resolve(false)
        ]);
        const author = authors.get(c.authorId);
        return {
          id: c.id,
          postId: c.postId,
          authorId: c.authorId,
          author: author ? toProfileSummary(author) : this.fallbackSummary(c.authorId),
          parentCommentId: c.parentCommentId,
          body: c.body,
          moderationStatus: c.moderationStatus,
          isEdited: c.isEdited,
          editedAt: c.editedAt,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
          likeCount,
          viewerHasLiked: liked
        };
      })
    );
  }

  async addComment(
    actor: SocialActor,
    postId: string,
    bodyRaw: unknown,
    parentCommentId?: string | null
  ): Promise<SocialComment> {
    await this.requireFullAccess(actor, 'comments');
    const me = await this.requireActiveSocialProfile(actor);
    const post = await this.getPostById(actor, postId);
    const body = sanitizePlainText(bodyRaw, SOCIAL_LIMITS.commentBodyMax, true);
    if (!body) throw new SocialError(400, 'EMPTY_COMMENT', 'Comment cannot be empty.');

    let resolvedParent: string | null = null;
    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const parent = await this.repo.getComment(parentCommentId);
      if (!parent || parent.postId !== postId) throw new SocialError(404, 'PARENT_NOT_FOUND', 'Parent comment not found.');
      resolvedParent = parent.parentCommentId ? parent.parentCommentId : parent.id;
      parentAuthorId = parent.authorId;
    }

    const created = await this.repo.createComment({
      postId,
      authorId: actor.uid,
      parentCommentId: resolvedParent,
      body,
      moderationStatus: 'active'
    });

    if (parentAuthorId && parentAuthorId !== actor.uid && !(await this.repo.isBlockedEitherWay(actor.uid, parentAuthorId))) {
      const parentAuthor = await this.repo.getProfile(parentAuthorId);
      if (parentAuthor) {
        await this.notify(
          parentAuthor,
          actor.uid,
          'comment_reply',
          'comment',
          created.id,
          `@${me.handle} replied to your comment.`,
          `reply:${created.id}`
        );
      }
    } else if (post.authorId !== actor.uid && !(await this.repo.isBlockedEitherWay(actor.uid, post.authorId))) {
      const postAuthor = await this.repo.getProfile(post.authorId);
      if (postAuthor) {
        await this.notify(
          postAuthor,
          actor.uid,
          'comment',
          'post',
          postId,
          `@${me.handle} commented on your post.`,
          `comment:${created.id}`
        );
      }
    }

    return {
      id: created.id,
      postId: created.postId,
      authorId: created.authorId,
      author: toProfileSummary(me),
      parentCommentId: created.parentCommentId,
      body: created.body,
      moderationStatus: created.moderationStatus,
      isEdited: created.isEdited,
      editedAt: created.editedAt,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
      likeCount: 0,
      viewerHasLiked: false
    };
  }

  async editComment(actor: SocialActor, commentId: string, bodyRaw: unknown): Promise<RawSocialCommentRecord> {
    await this.requireFullAccess(actor, 'comments');
    await this.requireActiveSocialProfile(actor);
    const existing = await this.repo.getComment(commentId);
    if (!existing) throw new SocialError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    if (existing.authorId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'You can only edit your own comments.');
    const body = sanitizePlainText(bodyRaw, SOCIAL_LIMITS.commentBodyMax, true);
    if (!body) throw new SocialError(400, 'EMPTY_COMMENT', 'Comment cannot be empty.');
    const updated = await this.repo.updateComment(commentId, { body, isEdited: true, editedAt: this.nowIso() });
    if (!updated) throw new SocialError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    return updated;
  }

  async deleteComment(actor: SocialActor, commentId: string): Promise<void> {
    await this.requireFullAccess(actor);
    const existing = await this.repo.getComment(commentId);
    if (!existing) throw new SocialError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    const { role } = await this.resolveRole(actor);
    if (existing.authorId !== actor.uid && !this.isModeratorRole(role)) {
      throw new SocialError(403, 'FORBIDDEN', 'You can only delete your own comments.');
    }
    await this.repo.deleteComment(commentId);
  }

  async toggleCommentLike(actor: SocialActor, commentId: string, liked: boolean) {
    await this.requireFullAccess(actor, 'likes');
    const c = await this.repo.getComment(commentId);
    if (!c) throw new SocialError(404, 'COMMENT_NOT_FOUND', 'Comment not found.');
    await this.getPostById(actor, c.postId);
    await this.repo.setCommentLike(commentId, actor.uid, liked);
    return { likeCount: await this.repo.getCommentLikeCount(commentId), viewerHasLiked: liked };
  }

  async hideComment(actor: SocialActor, commentId: string): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.hideComment(commentId, actor.uid);
  }

  // ---------------------------------------------------------------------------
  // STORIES (Exact 24-hour server-side expiration) + HIGHLIGHTS
  // ---------------------------------------------------------------------------

  private canViewerSeeStory(
    story: RawSocialStoryRecord,
    author: SocialProfile | undefined,
    viewerId: string | null,
    viewerFollowsAuthor: boolean,
    viewerIsMod: boolean
  ): boolean {
    if (viewerIsMod) return true;
    if (Date.parse(story.expiresAt) <= this.nowMs()) return false;
    if (story.moderationStatus !== 'active') return false;
    if (viewerId && story.authorId === viewerId) return true;
    if (!author || author.status === 'suspended') return false;
    if (story.visibility === 'private') return false;
    if (story.visibility === 'followers') return Boolean(viewerId && viewerFollowsAuthor);
    return true;
  }

  private async hydrateStory(story: RawSocialStoryRecord, viewerId: string | null): Promise<SocialStory> {
    const [authorMap, media, viewCount, viewed, reaction, replies] = await Promise.all([
      this.repo.getProfilesByIds([story.authorId]),
      this.repo.getStoryMedia(story.id),
      this.repo.getStoryViewCount(story.id),
      viewerId ? this.repo.hasViewedStory(story.id, viewerId) : Promise.resolve(false),
      viewerId ? this.repo.getStoryReaction(story.id, viewerId) : Promise.resolve(null),
      this.repo.getStoryReplies(story.id)
    ]);

    let mediaUrl: string | null = null;
    if (media) {
      mediaUrl = await this.repo.getSignedMediaUrl('social-story-media', media.storagePath, 900);
    }

    const author = authorMap.get(story.authorId);
    return {
      id: story.id,
      authorId: story.authorId,
      author: author ? toProfileSummary(author) : this.fallbackSummary(story.authorId),
      storyType: story.storyType,
      caption: story.caption,
      backgroundStyle: story.backgroundStyle,
      visibility: story.visibility,
      moderationStatus: story.moderationStatus,
      mediaUrl,
      mediaMimeType: media?.mimeType ?? null,
      createdAt: story.createdAt,
      expiresAt: story.expiresAt,
      viewCount,
      viewerHasViewed: viewed,
      viewerReaction: reaction,
      replyCount: replies.length
    };
  }

  async createStory(actor: SocialActor, input: Record<string, unknown>): Promise<SocialStory> {
    await this.requireFullAccess(actor, 'stories');
    const me = await this.requireActiveSocialProfile(actor);

    const storyType: SocialStoryType = input.storyType === 'image' || input.storyType === 'video' ? input.storyType : 'text';
    const caption = sanitizePlainText(input.caption, SOCIAL_LIMITS.storyCaptionMax, true);
    const backgroundStyle = sanitizePlainText(input.backgroundStyle || 'obsidian', 64, false) || 'obsidian';
    const visibility = VALID_VISIBILITIES.includes(input.visibility as SocialVisibility)
      ? (input.visibility as SocialVisibility)
      : me.whoCanSeeStories;

    if (storyType === 'text' && !caption) {
      throw new SocialError(400, 'EMPTY_STORY', 'Text stories require a caption.');
    }
    if ((storyType === 'image' || storyType === 'video') && (!input.storagePath || typeof input.storagePath !== 'string')) {
      throw new SocialError(400, 'MISSING_STORY_MEDIA', 'Image and video stories require uploaded media.');
    }

    const story = await this.repo.createStory(
      {
        authorId: actor.uid,
        storyType,
        caption,
        backgroundStyle,
        visibility,
        moderationStatus: 'active'
      },
      this.nowIso()
    );

    if (typeof input.storagePath === 'string' && input.storagePath.trim()) {
      const sp = input.storagePath.trim();
      if (!sp.startsWith(`${actor.uid}/`)) {
        await this.repo.deleteStory(story.id);
        throw new SocialError(403, 'INVALID_MEDIA_OWNER', 'Story media does not belong to this account.');
      }
      await this.repo.addStoryMedia({
        storyId: story.id,
        ownerId: actor.uid,
        storagePath: sp,
        mimeType: String(input.mimeType || (storyType === 'video' ? 'video/mp4' : 'image/jpeg')),
        byteSize: Math.max(1, Math.min(SOCIAL_LIMITS.storyMediaMaxBytes, Number(input.byteSize || 1))),
        durationSeconds: typeof input.durationSeconds === 'number' ? Math.min(60, Math.max(1, input.durationSeconds)) : null
      });
    }

    return this.hydrateStory(story, actor.uid);
  }

  async listActiveStories(actor: SocialActor, authorHandle?: string): Promise<SocialStory[]> {
    const status = await this.requireFullAccess(actor, 'stories');
    const isMod = this.isModeratorRole(status.userRole);
    const nowIso = this.nowIso();

    let authorFilter: string | undefined;
    if (authorHandle) {
      const target = await this.repo.getProfileByHandle(normalizeHandle(authorHandle));
      if (!target) return [];
      if (target.userId !== actor.uid && !isMod && (await this.repo.isBlockedEitherWay(actor.uid, target.userId))) {
        return [];
      }
      authorFilter = target.userId;
    }

    const [raw, followingIds, blockedIds, storyMutedIds] = await Promise.all([
      this.repo.listActiveStories(nowIso, authorFilter),
      this.repo.getFollowingIds(actor.uid),
      this.repo.listAllBlockPairsInvolving(actor.uid),
      this.repo.listStoryMutedIds(actor.uid)
    ]);

    const followingSet = new Set(followingIds);
    const mutedSet = new Set(storyMutedIds);
    const authors = await this.repo.getProfilesByIds(raw.map((s) => s.authorId));

    const visible = raw.filter((s) => {
      if (blockedIds.has(s.authorId)) return false;
      if (!authorFilter && mutedSet.has(s.authorId) && s.authorId !== actor.uid) return false;
      return this.canViewerSeeStory(s, authors.get(s.authorId), actor.uid, followingSet.has(s.authorId), isMod);
    });

    return Promise.all(visible.map((s) => this.hydrateStory(s, actor.uid)));
  }

  async viewStory(actor: SocialActor, storyId: string): Promise<SocialStory> {
    const status = await this.requireFullAccess(actor, 'stories');
    const isMod = this.isModeratorRole(status.userRole);
    const story = await this.repo.getStory(storyId);
    if (!story) throw new SocialError(404, 'STORY_NOT_FOUND', 'Story not found or expired.');
    if (Date.parse(story.expiresAt) <= this.nowMs() && !isMod) {
      throw new SocialError(410, 'STORY_EXPIRED', 'This Story has expired after 24 hours.');
    }
    if (story.authorId !== actor.uid && !isMod && (await this.repo.isBlockedEitherWay(actor.uid, story.authorId))) {
      throw new SocialError(404, 'STORY_NOT_FOUND', 'Story not found.');
    }
    const author = await this.repo.getProfile(story.authorId);
    const follows = story.authorId !== actor.uid ? await this.repo.isFollowing(actor.uid, story.authorId) : false;
    if (!this.canViewerSeeStory(story, author || undefined, actor.uid, follows, isMod)) {
      throw new SocialError(403, 'STORY_PRIVATE', 'You do not have permission to view this Story.');
    }
    if (story.authorId !== actor.uid && Date.parse(story.expiresAt) > this.nowMs()) {
      await this.repo.recordStoryView(story.id, actor.uid);
    }
    return this.hydrateStory(story, actor.uid);
  }

  async getStoryViewers(actor: SocialActor, storyId: string) {
    await this.requireFullAccess(actor, 'stories');
    const story = await this.repo.getStory(storyId);
    if (!story) throw new SocialError(404, 'STORY_NOT_FOUND', 'Story not found.');
    if (story.authorId !== actor.uid) {
      throw new SocialError(403, 'FORBIDDEN', 'Only the story author can view who saw this Story.');
    }
    if (!this.repo.listStoryViewerIds) return [];
    const ids = await this.repo.listStoryViewerIds(storyId);
    const map = await this.repo.getProfilesByIds(ids);
    return ids.map((id) => map.get(id)).filter((p): p is SocialProfile => Boolean(p)).map(toProfileSummary);
  }

  async reactToStory(
    actor: SocialActor,
    storyId: string,
    reaction: SocialStoryReaction | null
  ): Promise<{ viewerReaction: SocialStoryReaction | null }> {
    const me = await this.requireActiveSocialProfile(actor);
    if (reaction !== null && !VALID_STORY_REACTIONS.includes(reaction)) {
      throw new SocialError(400, 'INVALID_REACTION', 'Unsupported reaction.');
    }
    const story = await this.viewStory(actor, storyId);
    await this.repo.setStoryReaction(storyId, actor.uid, reaction);
    if (reaction && story.authorId !== actor.uid) {
      const author = await this.repo.getProfile(story.authorId);
      if (author) {
        await this.notify(
          author,
          actor.uid,
          'story_reaction',
          'story',
          storyId,
          `@${me.handle} reacted to your Story.`,
          `story_react:${storyId}:${actor.uid}`
        );
      }
    }
    return { viewerReaction: reaction };
  }

  async replyToStory(actor: SocialActor, storyId: string, bodyRaw: unknown) {
    const me = await this.requireActiveSocialProfile(actor);
    const body = sanitizePlainText(bodyRaw, SOCIAL_LIMITS.storyCaptionMax, true);
    if (!body) throw new SocialError(400, 'EMPTY_REPLY', 'Reply cannot be empty.');
    const story = await this.viewStory(actor, storyId);
    const reply = await this.repo.addStoryReply(storyId, actor.uid, body);
    if (story.authorId !== actor.uid) {
      const author = await this.repo.getProfile(story.authorId);
      if (author) {
        await this.notify(
          author,
          actor.uid,
          'story_reply',
          'story',
          storyId,
          `@${me.handle} replied to your Story.`,
          `story_reply:${reply.id}`
        );
      }
    }
    return reply;
  }

  async deleteStory(actor: SocialActor, storyId: string): Promise<void> {
    await this.requireFullAccess(actor);
    const story = await this.repo.getStory(storyId);
    if (!story) throw new SocialError(404, 'STORY_NOT_FOUND', 'Story not found.');
    const { role } = await this.resolveRole(actor);
    if (story.authorId !== actor.uid && !this.isModeratorRole(role)) {
      throw new SocialError(403, 'FORBIDDEN', 'You can only delete your own Stories.');
    }
    await this.repo.deleteStory(storyId);
  }

  async setStoryMute(actor: SocialActor, targetUserId: string, muted: boolean): Promise<void> {
    await this.requireFullAccess(actor);
    await this.repo.setStoryMute(actor.uid, targetUserId, muted);
  }

  async listHighlights(actor: SocialActor | null, handle?: string): Promise<SocialStoryHighlight[]> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!this.repo.listHighlights || !this.repo.listHighlightItems) return [];
    let ownerId = actor?.uid || '';
    if (handle) {
      const profile = await this.getPublicProfileByHandle(actor, handle);
      const isSelf = Boolean(actor && actor.uid === profile.userId);
      const isMod = this.isModeratorRole(status.userRole);
      if (profile.isPrivate && !isSelf && !isMod && !profile.viewerIsFollowing) {
        return [];
      }
      ownerId = profile.userId;
    }
    if (!ownerId) return [];
    const highlights = await this.repo.listHighlights(ownerId);
    return Promise.all(
      highlights.map(async (h) => {
        const rawItems = await this.repo.listHighlightItems!(h.id);
        const items = await Promise.all(
          rawItems.map(async (item) => ({
            id: item.id,
            highlightId: item.highlightId,
            sourceStoryId: item.sourceStoryId,
            storyType: item.storyType,
            caption: item.caption,
            backgroundStyle: item.backgroundStyle,
            mediaUrl: item.mediaStoragePath
              ? await this.repo.getSignedMediaUrl('social-story-media', item.mediaStoragePath, 3600).catch(() => null)
              : null,
            mediaMimeType: item.mediaMimeType,
            sortOrder: item.sortOrder,
            createdAt: item.createdAt
          }))
        );
        return {
          id: h.id,
          ownerId: h.ownerId,
          title: h.title,
          coverUrl: h.coverUrl || items[0]?.mediaUrl || null,
          items,
          createdAt: h.createdAt,
          updatedAt: h.updatedAt
        };
      })
    );
  }

  async createHighlight(actor: SocialActor, input: { title: string; coverUrl?: string | null; storyId?: string }) {
    await this.requireFullAccess(actor, 'stories');
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createHighlight) {
      throw new SocialError(501, 'HIGHLIGHTS_UNAVAILABLE', 'Story highlights require Community 2.0 schema.');
    }
    const title = sanitizePlainText(input.title, 48, false);
    if (!title) throw new SocialError(400, 'INVALID_TITLE', 'Highlight title is required.');
    const coverUrl = input.coverUrl ? sanitizeSafeHttpUrl(input.coverUrl) : null;
    const hl = await this.repo.createHighlight(actor.uid, title, coverUrl);
    if (input.storyId) {
      await this.addStoryToHighlight(actor, hl.id, input.storyId);
    }
    const list = await this.listHighlights(actor);
    return list.find((x) => x.id === hl.id)!;
  }

  async addStoryToHighlight(actor: SocialActor, highlightId: string, storyId: string) {
    await this.requireFullAccess(actor, 'stories');
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.getHighlight || !this.repo.addHighlightItem || !this.repo.listHighlightItems) {
      throw new SocialError(501, 'HIGHLIGHTS_UNAVAILABLE', 'Story highlights require Community 2.0 schema.');
    }
    const hl = await this.repo.getHighlight(highlightId);
    if (!hl || hl.ownerId !== actor.uid) throw new SocialError(404, 'HIGHLIGHT_NOT_FOUND', 'Highlight not found.');
    const story = await this.repo.getStory(storyId);
    if (!story || story.authorId !== actor.uid) throw new SocialError(404, 'STORY_NOT_FOUND', 'You can only highlight your own Stories.');
    const media = await this.repo.getStoryMedia(story.id);
    const existing = await this.repo.listHighlightItems(highlightId);
    return this.repo.addHighlightItem({
      highlightId,
      ownerId: actor.uid,
      sourceStoryId: story.id,
      storyType: story.storyType,
      caption: story.caption,
      backgroundStyle: story.backgroundStyle,
      mediaStoragePath: media?.storagePath ?? null,
      mediaMimeType: media?.mimeType ?? null,
      sortOrder: existing.length
    });
  }

  async removeHighlightItem(actor: SocialActor, highlightId: string, itemId: string) {
    await this.requireFullAccess(actor, 'stories');
    if (!this.repo.getHighlight || !this.repo.removeHighlightItem) return;
    const hl = await this.repo.getHighlight(highlightId);
    if (!hl || hl.ownerId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'You can only edit your own highlights.');
    await this.repo.removeHighlightItem(highlightId, itemId);
  }

  async deleteHighlight(actor: SocialActor, highlightId: string) {
    await this.requireFullAccess(actor, 'stories');
    if (!this.repo.getHighlight || !this.repo.deleteHighlight) return;
    const hl = await this.repo.getHighlight(highlightId);
    if (!hl || hl.ownerId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'You can only delete your own highlights.');
    await this.repo.deleteHighlight(highlightId);
  }

  // ---------------------------------------------------------------------------
  // COMMUNITIES & GROUPS (Real RBAC, Approval Flows, Invites & Bans)
  // ---------------------------------------------------------------------------

  async listCommunities(
    actor: SocialActor | null,
    options: { category?: string; q?: string; joinedOnly?: boolean } = {}
  ): Promise<SocialCommunity[]> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Communities are currently restricted.');
    }
    if (!this.repo.listCommunities) return [];
    const category =
      options.category && VALID_COMMUNITY_CATEGORIES.has(options.category)
        ? (options.category as SocialCommunityCategory)
        : undefined;
    const [raw, memberships] = await Promise.all([
      this.repo.listCommunities({ category, q: options.q }),
      actor && this.repo.listUserCommunityMemberships
        ? this.repo.listUserCommunityMemberships(actor.uid)
        : Promise.resolve([])
    ]);
    const memMap = new Map(memberships.map((m) => [m.communityId, m]));
    const isMod = this.isModeratorRole(status.userRole);

    return raw
      .filter((c) => {
        const mem = memMap.get(c.id);
        if (options.joinedOnly) {
          return mem?.status === 'active';
        }
        if (c.privacy === 'private') {
          return isMod || c.createdBy === actor?.uid || mem?.status === 'active' || mem?.status === 'pending';
        }
        return true;
      })
      .map((c) => {
        const mem = memMap.get(c.id);
        return {
          ...c,
          viewerRole: mem?.status === 'active' ? mem.role : null,
          viewerStatus: mem?.status ?? null
        };
      });
  }

  async getCommunity(actor: SocialActor | null, idOrSlug: string): Promise<SocialCommunity> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Communities are currently restricted.');
    }
    if (!this.repo.getCommunity) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities require Community 2.0 schema.');
    }
    const com = await this.repo.getCommunity(idOrSlug);
    if (!com || com.moderationStatus !== 'active') {
      throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
    }
    const mem =
      actor && this.repo.getCommunityMember ? await this.repo.getCommunityMember(com.id, actor.uid) : null;
    if (com.privacy === 'private' && !this.isModeratorRole(status.userRole) && com.createdBy !== actor?.uid && mem?.status !== 'active' && mem?.status !== 'pending') {
      throw new SocialError(403, 'COMMUNITY_PRIVATE', 'This community is private.');
    }
    return {
      ...com,
      viewerRole: mem?.status === 'active' ? mem.role : null,
      viewerStatus: mem?.status ?? null
    };
  }

  async createCommunity(actor: SocialActor, input: Record<string, unknown>): Promise<SocialCommunity> {
    await this.requireFullAccess(actor);
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createCommunity || !this.repo.getCommunity) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities require Community 2.0 schema.');
    }
    const name = sanitizePlainText(input.name, 80, false);
    if (name.length < 2) throw new SocialError(400, 'INVALID_NAME', 'Community name must be at least 2 characters.');
    const slugRes = validateCommunitySlug(typeof input.slug === 'string' && input.slug.trim() ? input.slug : name);
    if (slugRes.ok === false) throw new SocialError(400, 'INVALID_SLUG', slugRes.error);
    const existing = await this.repo.getCommunity(slugRes.slug);
    if (existing) throw new SocialError(409, 'SLUG_TAKEN', 'That community URL slug is already taken.');

    const description = sanitizePlainText(input.description, 600, true);
    const category = VALID_COMMUNITY_CATEGORIES.has(String(input.category || 'general'))
      ? (String(input.category) as SocialCommunityCategory)
      : 'general';
    const privacy = input.privacy === 'private' ? 'private' : 'public';
    const rules = Array.isArray(input.rules)
      ? input.rules.map((r) => sanitizePlainText(r, 200, false)).filter(Boolean).slice(0, 10)
      : [];
    const tags = Array.isArray(input.tags)
      ? input.tags.map((t) => sanitizePlainText(t, 30, false).toLowerCase()).filter(Boolean).slice(0, 8)
      : [];
    const avatarUrl = input.avatarUrl ? sanitizeSafeHttpUrl(input.avatarUrl) : null;
    const coverUrl = input.coverUrl ? sanitizeSafeHttpUrl(input.coverUrl) : null;

    const created = await this.repo.createCommunity({
      slug: slugRes.slug,
      name,
      description,
      category,
      privacy,
      rules,
      tags,
      avatarUrl,
      coverUrl,
      createdBy: actor.uid,
      moderationStatus: 'active'
    });
    return { ...created, viewerRole: 'owner', viewerStatus: 'active' };
  }

  private async requireCommunityStaff(actor: SocialActor, communityId: string, minRole: 'moderator' | 'admin' | 'owner' = 'moderator') {
    if (!this.repo.getCommunity || !this.repo.getCommunityMember) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities require Community 2.0 schema.');
    }
    const com = await this.repo.getCommunity(communityId);
    if (!com) throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
    const mem = await this.repo.getCommunityMember(com.id, actor.uid);
    const { role: platformRole } = await this.resolveRole(actor);
    if (this.isModeratorRole(platformRole)) {
      return { com, mem, isPlatformStaff: true };
    }
    if (!mem || mem.status !== 'active') {
      throw new SocialError(403, 'FORBIDDEN', 'Community staff permissions are required.');
    }
    const hierarchy: Record<SocialCommunityRole, number> = { owner: 4, admin: 3, moderator: 2, member: 1 };
    if (hierarchy[mem.role] < hierarchy[minRole]) {
      throw new SocialError(403, 'FORBIDDEN', `Community ${minRole} role is required.`);
    }
    return { com, mem, isPlatformStaff: false };
  }

  async updateCommunity(actor: SocialActor, communityId: string, input: Record<string, unknown>): Promise<SocialCommunity> {
    await this.requireFullAccess(actor);
    await this.requireCommunityStaff(actor, communityId, 'admin');
    if (!this.repo.updateCommunity) throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities unavailable.');
    const patch: Parameters<NonNullable<SocialRepository['updateCommunity']>>[1] = {};
    if (typeof input.name === 'string') {
      const n = sanitizePlainText(input.name, 80, false);
      if (n.length >= 2) patch.name = n;
    }
    if (typeof input.description === 'string') patch.description = sanitizePlainText(input.description, 600, true);
    if (typeof input.category === 'string' && VALID_COMMUNITY_CATEGORIES.has(input.category)) {
      patch.category = input.category as SocialCommunityCategory;
    }
    if (input.privacy === 'public' || input.privacy === 'private') patch.privacy = input.privacy;
    if (Array.isArray(input.rules)) {
      patch.rules = input.rules.map((r) => sanitizePlainText(r, 200, false)).filter(Boolean).slice(0, 10);
    }
    if (Array.isArray(input.tags)) {
      patch.tags = input.tags.map((t) => sanitizePlainText(t, 30, false).toLowerCase()).filter(Boolean).slice(0, 8);
    }
    if (input.avatarUrl !== undefined) patch.avatarUrl = input.avatarUrl === null ? null : sanitizeSafeHttpUrl(input.avatarUrl);
    if (input.coverUrl !== undefined) patch.coverUrl = input.coverUrl === null ? null : sanitizeSafeHttpUrl(input.coverUrl);

    const updated = await this.repo.updateCommunity(communityId, patch);
    if (!updated) throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
    return this.getCommunity(actor, updated.id);
  }

  async joinCommunity(actor: SocialActor, communityId: string) {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    if (!this.repo.getCommunity || !this.repo.getCommunityMember || !this.repo.upsertCommunityMember) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities unavailable.');
    }
    const com = await this.repo.getCommunity(communityId);
    if (!com || com.moderationStatus !== 'active') throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
    const existing = await this.repo.getCommunityMember(com.id, actor.uid);
    if (existing?.status === 'banned') {
      throw new SocialError(403, 'COMMUNITY_BANNED', 'You are banned from this community.');
    }
    if (existing?.status === 'active') {
      return { status: 'active' as const, role: existing.role };
    }
    const nextStatus = com.privacy === 'private' ? 'pending' : 'active';
    const role = existing?.role === 'owner' ? 'owner' : 'member';
    await this.repo.upsertCommunityMember({ communityId: com.id, userId: actor.uid, role, status: nextStatus });

    if (nextStatus === 'pending') {
      const ownerProfile = await this.repo.getProfile(com.createdBy);
      if (ownerProfile) {
        await this.notify(
          ownerProfile,
          actor.uid,
          'community_join_request',
          'community',
          com.id,
          `@${me.handle} requested to join ${com.name}.`,
          `com_req:${com.id}:${actor.uid}`
        );
      }
    }
    return { status: nextStatus, role };
  }

  async leaveCommunity(actor: SocialActor, communityId: string) {
    await this.requireFullAccess(actor);
    if (!this.repo.getCommunityMember || !this.repo.upsertCommunityMember) return;
    const mem = await this.repo.getCommunityMember(communityId, actor.uid);
    if (!mem || mem.status !== 'active') return;
    if (mem.role === 'owner') {
      throw new SocialError(400, 'OWNER_CANNOT_LEAVE', 'Community owner cannot leave without transferring ownership first.');
    }
    await this.repo.upsertCommunityMember({ communityId, userId: actor.uid, role: 'member', status: 'left' });
  }

  async listCommunityMembers(
    actor: SocialActor | null,
    communityId: string,
    statusFilter?: 'active' | 'pending' | 'banned'
  ): Promise<SocialCommunityMember[]> {
    const com = await this.getCommunity(actor, communityId);
    if (!this.repo.listCommunityMembers) return [];
    if (statusFilter === 'pending' || statusFilter === 'banned') {
      if (!actor) throw new SocialError(401, 'AUTH_REQUIRED', 'Sign in required.');
      await this.requireCommunityStaff(actor, com.id, 'moderator');
    }
    const members = await this.repo.listCommunityMembers(com.id, statusFilter || 'active');
    const profiles = await this.repo.getProfilesByIds(members.map((m) => m.userId));
    return members.map((m) => ({
      communityId: m.communityId,
      userId: m.userId,
      profile: profiles.get(m.userId) ? toProfileSummary(profiles.get(m.userId)!) : this.fallbackSummary(m.userId),
      role: m.role,
      status: m.status,
      bannedReason: m.bannedReason,
      bannedUntil: m.bannedUntil,
      joinedAt: m.joinedAt
    }));
  }

  async manageCommunityMember(
    actor: SocialActor,
    communityId: string,
    targetUserId: string,
    action: {
      type: 'approve' | 'reject' | 'set_role' | 'ban' | 'unban';
      role?: SocialCommunityRole;
      reason?: string;
    }
  ) {
    await this.requireFullAccess(actor);
    const { com, mem: actorMem, isPlatformStaff } = await this.requireCommunityStaff(
      actor,
      communityId,
      action.type === 'set_role' ? 'admin' : 'moderator'
    );
    if (!this.repo.getCommunityMember || !this.repo.upsertCommunityMember) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities unavailable.');
    }
    const targetMem = await this.repo.getCommunityMember(com.id, targetUserId);
    if (targetMem?.role === 'owner' && targetUserId !== actor.uid && !isPlatformStaff) {
      throw new SocialError(403, 'FORBIDDEN', 'Cannot modify the community owner.');
    }

    if (action.type === 'approve') {
      await this.repo.upsertCommunityMember({ communityId: com.id, userId: targetUserId, role: 'member', status: 'active' });
      return { status: 'active' };
    }
    if (action.type === 'reject') {
      await this.repo.upsertCommunityMember({ communityId: com.id, userId: targetUserId, role: 'member', status: 'left' });
      return { status: 'left' };
    }
    if (action.type === 'ban') {
      const reason = sanitizePlainText(action.reason || 'Violated community rules', 300, false);
      await this.repo.upsertCommunityMember({
        communityId: com.id,
        userId: targetUserId,
        role: 'member',
        status: 'banned',
        bannedReason: reason
      });
      return { status: 'banned' };
    }
    if (action.type === 'unban') {
      await this.repo.upsertCommunityMember({ communityId: com.id, userId: targetUserId, role: 'member', status: 'left' });
      return { status: 'left' };
    }
    // set_role
    const nextRole = action.role;
    if (!nextRole || !['admin', 'moderator', 'member'].includes(nextRole)) {
      throw new SocialError(400, 'INVALID_ROLE', 'Role must be admin, moderator, or member.');
    }
    if (nextRole === 'admin' && actorMem?.role !== 'owner' && !isPlatformStaff) {
      throw new SocialError(403, 'FORBIDDEN', 'Only the community owner can assign admins.');
    }
    await this.repo.upsertCommunityMember({
      communityId: com.id,
      userId: targetUserId,
      role: nextRole,
      status: targetMem?.status || 'active'
    });
    return { role: nextRole };
  }

  async inviteToCommunity(actor: SocialActor, communityId: string, inviteeUserId: string) {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    const com = await this.getCommunity(actor, communityId);
    if (!this.repo.getCommunityMember || !this.repo.createCommunityInvite) {
      throw new SocialError(501, 'COMMUNITIES_UNAVAILABLE', 'Communities unavailable.');
    }
    const mem = await this.repo.getCommunityMember(com.id, actor.uid);
    if (!mem || mem.status !== 'active') throw new SocialError(403, 'FORBIDDEN', 'Join the community before inviting others.');
    if (await this.repo.isBlockedEitherWay(actor.uid, inviteeUserId)) {
      throw new SocialError(403, 'BLOCKED', 'Cannot invite this user.');
    }
    const invitee = await this.repo.getProfile(inviteeUserId);
    if (!invitee || invitee.status === 'suspended') throw new SocialError(404, 'PROFILE_NOT_FOUND', 'User not found.');
    const invite = await this.repo.createCommunityInvite(com.id, actor.uid, inviteeUserId);
    await this.notify(
      invitee,
      actor.uid,
      'community_invite',
      'community',
      com.id,
      `@${me.handle} invited you to join ${com.name}.`,
      `com_inv:${com.id}:${inviteeUserId}`
    );
    return invite;
  }

  async listMyCommunityInvites(actor: SocialActor) {
    await this.requireFullAccess(actor);
    if (!this.repo.listCommunityInvitesForUser || !this.repo.getCommunity) return [];
    const invites = await this.repo.listCommunityInvitesForUser(actor.uid);
    const profiles = await this.repo.getProfilesByIds(invites.map((i) => i.inviterId));
    const out = [];
    for (const inv of invites) {
      const com = await this.repo.getCommunity(inv.communityId);
      if (!com) continue;
      out.push({
        id: inv.id,
        communityId: com.id,
        community: {
          id: com.id,
          slug: com.slug,
          name: com.name,
          category: com.category,
          privacy: com.privacy,
          avatarUrl: com.avatarUrl,
          memberCount: com.memberCount
        },
        inviter: profiles.get(inv.inviterId) ? toProfileSummary(profiles.get(inv.inviterId)!) : this.fallbackSummary(inv.inviterId),
        status: inv.status,
        createdAt: inv.createdAt
      });
    }
    return out;
  }

  async respondToCommunityInvite(actor: SocialActor, inviteId: string, decision: 'accept' | 'decline') {
    await this.requireFullAccess(actor);
    if (!this.repo.updateCommunityInviteStatus || !this.repo.upsertCommunityMember) return;
    const invites = this.repo.listCommunityInvitesForUser ? await this.repo.listCommunityInvitesForUser(actor.uid) : [];
    const target = invites.find((i) => i.id === inviteId);
    if (!target) throw new SocialError(404, 'INVITE_NOT_FOUND', 'Invite not found.');
    const nextStatus = decision === 'accept' ? 'accepted' : 'declined';
    await this.repo.updateCommunityInviteStatus(inviteId, nextStatus);
    if (decision === 'accept') {
      await this.repo.upsertCommunityMember({
        communityId: target.communityId,
        userId: actor.uid,
        role: 'member',
        status: 'active'
      });
    }
  }

  // ---------------------------------------------------------------------------
  // COLLECTIONS & COLLABORATIVE WATCHLISTS
  // ---------------------------------------------------------------------------

  async listCollections(
    actor: SocialActor | null,
    options: { handle?: string; mine?: boolean } = {}
  ): Promise<SocialCollection[]> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial && !status.featureFlags.public_profiles) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Collections are currently restricted.');
    }
    if (!this.repo.listCollections) return [];

    let ownerFilter: string | undefined;
    if (options.handle) {
      const target = await this.getPublicProfileByHandle(actor, options.handle);
      ownerFilter = target.userId;
    } else if (options.mine && actor) {
      ownerFilter = actor.uid;
    }

    const [owned, collab] = await Promise.all([
      this.repo.listCollections({ ownerId: ownerFilter }),
      options.mine && actor ? this.repo.listCollections({ collaboratorUserId: actor.uid }) : Promise.resolve([])
    ]);
    const combinedMap = new Map([...owned, ...collab].map((c) => [c.id, c]));
    const list = Array.from(combinedMap.values());
    const ownerMap = await this.repo.getProfilesByIds(list.map((c) => c.ownerId));

    const out: SocialCollection[] = [];
    for (const c of list) {
      const isOwner = Boolean(actor && c.ownerId === actor.uid);
      const collabs = this.repo.listCollectionCollaborators ? await this.repo.listCollectionCollaborators(c.id) : [];
      const myCollab = actor ? collabs.find((x) => x.userId === actor.uid) : undefined;
      if (!isOwner && !myCollab) {
        if (c.visibility === 'private') continue;
        if (c.visibility === 'followers') {
          if (!actor || !(await this.repo.isFollowing(actor.uid, c.ownerId))) continue;
        }
        if (actor && (await this.repo.isBlockedEitherWay(actor.uid, c.ownerId))) continue;
      }
      const items = this.repo.listCollectionItems ? await this.repo.listCollectionItems(c.id) : [];
      const owner = ownerMap.get(c.ownerId);
      out.push({
        ...c,
        owner: owner ? toProfileSummary(owner) : this.fallbackSummary(c.ownerId),
        itemCount: items.length,
        viewerCanEdit: isOwner || Boolean(c.isCollaborative && myCollab?.role === 'editor')
      });
    }
    return out;
  }

  async getCollection(actor: SocialActor | null, collectionId: string): Promise<SocialCollection> {
    if (!this.repo.getCollection) throw new SocialError(501, 'COLLECTIONS_UNAVAILABLE', 'Collections unavailable.');
    const col = await this.repo.getCollection(collectionId);
    if (!col) throw new SocialError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
    const isOwner = Boolean(actor && col.ownerId === actor.uid);
    const collabs = this.repo.listCollectionCollaborators ? await this.repo.listCollectionCollaborators(col.id) : [];
    const myCollab = actor ? collabs.find((c) => c.userId === actor.uid) : undefined;

    if (!isOwner && !myCollab) {
      if (actor && (await this.repo.isBlockedEitherWay(actor.uid, col.ownerId))) {
        throw new SocialError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      }
      if (col.visibility === 'private') {
        throw new SocialError(403, 'COLLECTION_PRIVATE', 'This collection is private.');
      }
      if (col.visibility === 'followers' && (!actor || !(await this.repo.isFollowing(actor.uid, col.ownerId)))) {
        throw new SocialError(403, 'COLLECTION_PRIVATE', 'Follow the owner to view this collection.');
      }
    }

    const rawItems = this.repo.listCollectionItems ? await this.repo.listCollectionItems(col.id) : [];
    const userIds = [col.ownerId, ...collabs.map((c) => c.userId), ...rawItems.map((i) => i.addedBy)];
    const profiles = await this.repo.getProfilesByIds(userIds);

    const hydratedItems = await Promise.all(
      rawItems.map(async (item) => {
        let post: SocialPost | null = null;
        if (item.postId) {
          try {
            post = await this.getPostById(actor, item.postId);
          } catch {
            post = null;
          }
        }
        return {
          ...item,
          addedByProfile: profiles.get(item.addedBy) ? toProfileSummary(profiles.get(item.addedBy)!) : this.fallbackSummary(item.addedBy),
          post
        };
      })
    );

    return {
      ...col,
      owner: profiles.get(col.ownerId) ? toProfileSummary(profiles.get(col.ownerId)!) : this.fallbackSummary(col.ownerId),
      itemCount: hydratedItems.length,
      items: hydratedItems,
      collaborators: collabs.map((c) => ({
        userId: c.userId,
        profile: profiles.get(c.userId) ? toProfileSummary(profiles.get(c.userId)!) : this.fallbackSummary(c.userId),
        role: c.role,
        addedAt: c.addedAt
      })),
      viewerCanEdit: isOwner || Boolean(col.isCollaborative && myCollab?.role === 'editor')
    };
  }

  async createCollection(actor: SocialActor, input: Record<string, unknown>): Promise<SocialCollection> {
    await this.requireFullAccess(actor);
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createCollection) throw new SocialError(501, 'COLLECTIONS_UNAVAILABLE', 'Collections unavailable.');
    const title = sanitizePlainText(input.title, 80, false);
    if (!title) throw new SocialError(400, 'INVALID_TITLE', 'Collection title is required.');
    const description = sanitizePlainText(input.description, 400, true);
    const visibility = VALID_VISIBILITIES.includes(input.visibility as SocialVisibility)
      ? (input.visibility as SocialVisibility)
      : 'public';
    const isCollaborative = Boolean(input.isCollaborative);
    const coverUrl = input.coverUrl ? sanitizeSafeHttpUrl(input.coverUrl) : null;

    const created = await this.repo.createCollection({
      ownerId: actor.uid,
      title,
      description,
      visibility,
      isCollaborative,
      coverUrl
    });
    return this.getCollection(actor, created.id);
  }

  async updateCollection(actor: SocialActor, collectionId: string, input: Record<string, unknown>) {
    await this.requireFullAccess(actor);
    if (!this.repo.getCollection || !this.repo.updateCollection) throw new SocialError(501, 'COLLECTIONS_UNAVAILABLE', 'Unavailable.');
    const existing = await this.repo.getCollection(collectionId);
    if (!existing || existing.ownerId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'Only the owner can edit this collection.');
    const patch: Parameters<NonNullable<SocialRepository['updateCollection']>>[1] = {};
    if (typeof input.title === 'string') {
      const t = sanitizePlainText(input.title, 80, false);
      if (t) patch.title = t;
    }
    if (typeof input.description === 'string') patch.description = sanitizePlainText(input.description, 400, true);
    if (VALID_VISIBILITIES.includes(input.visibility as SocialVisibility)) patch.visibility = input.visibility as SocialVisibility;
    if (typeof input.isCollaborative === 'boolean') patch.isCollaborative = input.isCollaborative;
    if (input.coverUrl !== undefined) patch.coverUrl = input.coverUrl === null ? null : sanitizeSafeHttpUrl(input.coverUrl);
    await this.repo.updateCollection(collectionId, patch);
    return this.getCollection(actor, collectionId);
  }

  async deleteCollection(actor: SocialActor, collectionId: string) {
    await this.requireFullAccess(actor);
    if (!this.repo.getCollection || !this.repo.deleteCollection) return;
    const existing = await this.repo.getCollection(collectionId);
    if (!existing || existing.ownerId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'Only the owner can delete this collection.');
    await this.repo.deleteCollection(collectionId);
  }

  async addCollectionItem(actor: SocialActor, collectionId: string, input: Record<string, unknown>) {
    await this.requireFullAccess(actor);
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.getCollection || !this.repo.addCollectionItem || !this.repo.listCollectionItems) {
      throw new SocialError(501, 'COLLECTIONS_UNAVAILABLE', 'Collections unavailable.');
    }
    const col = await this.repo.getCollection(collectionId);
    if (!col) throw new SocialError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
    const collabs = this.repo.listCollectionCollaborators ? await this.repo.listCollectionCollaborators(collectionId) : [];
    const canEdit =
      col.ownerId === actor.uid ||
      (col.isCollaborative && collabs.some((c) => c.userId === actor.uid && c.role === 'editor'));
    if (!canEdit) throw new SocialError(403, 'FORBIDDEN', 'You do not have edit access to this collection.');

    const postId = typeof input.postId === 'string' && input.postId.trim() ? input.postId.trim() : null;
    if (postId) await this.getPostById(actor, postId);
    const contentRef = validateContentRef(input.contentRef);
    if (!postId && !contentRef) {
      throw new SocialError(400, 'EMPTY_ITEM', 'Select a post or title to add.');
    }
    const note = sanitizePlainText(input.note, 280, false);
    const existing = await this.repo.listCollectionItems(collectionId);
    await this.repo.addCollectionItem({
      collectionId,
      addedBy: actor.uid,
      postId,
      contentRef,
      note,
      sortOrder: existing.length
    });
    return this.getCollection(actor, collectionId);
  }

  async removeCollectionItem(actor: SocialActor, collectionId: string, itemId: string) {
    await this.requireFullAccess(actor);
    if (!this.repo.getCollection || !this.repo.removeCollectionItem || !this.repo.listCollectionItems) return;
    const col = await this.repo.getCollection(collectionId);
    if (!col) throw new SocialError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
    const collabs = this.repo.listCollectionCollaborators ? await this.repo.listCollectionCollaborators(collectionId) : [];
    const canEdit =
      col.ownerId === actor.uid ||
      (col.isCollaborative && collabs.some((c) => c.userId === actor.uid && c.role === 'editor'));
    if (!canEdit) throw new SocialError(403, 'FORBIDDEN', 'No edit permission on this collection.');
    await this.repo.removeCollectionItem(collectionId, itemId);
    return this.getCollection(actor, collectionId);
  }

  async setCollectionCollaborator(
    actor: SocialActor,
    collectionId: string,
    targetUserId: string,
    action: { remove?: boolean; role?: 'editor' | 'viewer' }
  ) {
    await this.requireFullAccess(actor);
    if (!this.repo.getCollection || !this.repo.upsertCollectionCollaborator || !this.repo.removeCollectionCollaborator) {
      throw new SocialError(501, 'COLLECTIONS_UNAVAILABLE', 'Collections unavailable.');
    }
    const col = await this.repo.getCollection(collectionId);
    if (!col || col.ownerId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'Only the owner manages collaborators.');
    if (targetUserId === actor.uid) throw new SocialError(400, 'INVALID_ACTION', 'You already own this collection.');
    if (action.remove) {
      await this.repo.removeCollectionCollaborator(collectionId, targetUserId);
    } else {
      if (await this.repo.isBlockedEitherWay(actor.uid, targetUserId)) {
        throw new SocialError(403, 'BLOCKED', 'Cannot add a blocked user.');
      }
      await this.repo.upsertCollectionCollaborator(collectionId, targetUserId, action.role === 'viewer' ? 'viewer' : 'editor');
    }
    return this.getCollection(actor, collectionId);
  }

  // ---------------------------------------------------------------------------
  // DISCOVERY 2.0 & TRENDING TOPICS (Real DB data only, zero fabricated trends)
  // ---------------------------------------------------------------------------

  async listTrendingTopics(actor: SocialActor | null): Promise<SocialTrendingTopic[]> {
    const feed = await this.listFeed(actor, { tab: 'trending', limit: 40 });
    const counts = new Map<string, number>();
    for (const p of feed.items) {
      for (const h of p.hashtags || []) {
        const clean = h.toLowerCase();
        counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, postCount]) => ({ tag, postCount }))
      .sort((a, b) => b.postCount - a.postCount)
      .slice(0, 12);
  }

  async discover(actor: SocialActor | null, queryRaw?: string) {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Discovery is currently restricted.');
    }
    if (!status.featureFlags.discovery && !this.isModeratorRole(status.userRole)) {
      throw new SocialError(403, 'FEATURE_DISABLED', 'Discovery is currently disabled.');
    }

    const q = sanitizePlainText(queryRaw || '', 80, false).toLowerCase();
    const [allProfiles, blockedIds, followingIds, postFeed, communities, collections, events] = await Promise.all([
      this.repo.listProfiles(q || undefined, 40),
      actor ? this.repo.listAllBlockPairsInvolving(actor.uid) : Promise.resolve(new Set<string>()),
      actor ? this.repo.getFollowingIds(actor.uid) : Promise.resolve([]),
      this.listFeed(actor, { tab: 'trending', limit: 30 }),
      this.listCommunities(actor, { q: q || undefined }),
      this.listCollections(actor, {}),
      this.listEvents(actor, { upcomingOnly: true })
    ]);

    const followingSet = new Set(followingIds);
    // P0 Security Fix: strictly enforce p.discoverable even when searching
    const people = allProfiles
      .filter((p) => {
        if (actor && p.userId === actor.uid) return false;
        if (blockedIds.has(p.userId)) return false;
        if (p.status !== 'active') return false;
        if (!p.discoverable) return false;
        if (p.whoCanFind === 'nobody') return false;
        if (p.whoCanFind === 'followers' && !followingSet.has(p.userId)) return false;
        return true;
      })
      .map((p) => ({
        ...toProfileSummary(p),
        bio: p.bio,
        interests: p.interests || [],
        isCreator: Boolean(p.isCreator),
        creatorTagline: p.creatorTagline || '',
        viewerIsFollowing: followingSet.has(p.userId)
      }));

    const posts = q
      ? postFeed.items.filter(
          (p) =>
            p.body.toLowerCase().includes(q) ||
            p.author.handle.toLowerCase().includes(q) ||
            (p.contentRef?.title || '').toLowerCase().includes(q) ||
            (p.hashtags || []).some((h) => h.toLowerCase().includes(q.replace(/^#/, '')))
        )
      : postFeed.items;

    const filteredCollections = q
      ? collections.filter((c) => c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q))
      : collections.slice(0, 12);

    const filteredEvents = q
      ? events.filter((e) => e.title.toLowerCase().includes(q) || e.description.toLowerCase().includes(q))
      : events.slice(0, 8);

    const trendingTopics = await this.listTrendingTopics(actor);

    return {
      people,
      posts,
      communities: communities.slice(0, 12),
      collections: filteredCollections,
      events: filteredEvents,
      trendingTopics
    };
  }

  // ---------------------------------------------------------------------------
  // MESSAGING 2.0 (1:1 DMs + Group Chats, Replies, Edits, Deletes, Reactions, Search)
  // ---------------------------------------------------------------------------

  async startOrGetConversation(actor: SocialActor, targetUserId: string): Promise<SocialConversation> {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireActiveSocialProfile(actor);
    if (actor.uid === targetUserId) throw new SocialError(400, 'INVALID_ACTION', 'Cannot message yourself.');

    const target = await this.repo.getProfile(targetUserId);
    if (!target || target.status === 'suspended') throw new SocialError(404, 'PROFILE_NOT_FOUND', 'Recipient not found.');
    if (await this.repo.isBlockedEitherWay(actor.uid, targetUserId)) {
      throw new SocialError(403, 'BLOCKED', 'You cannot message this account.');
    }

    const follows = await this.repo.isFollowing(targetUserId, actor.uid);
    if (target.whoCanMessage === 'nobody') {
      throw new SocialError(403, 'MESSAGING_DISABLED', 'This user is not accepting messages.');
    }
    const recipientStatus: 'active' | 'request' =
      target.whoCanMessage === 'everyone' || follows ? 'active' : 'request';

    const conv = await this.repo.getOrCreateDirectConversation(actor.uid, targetUserId, recipientStatus);
    const unread = await this.repo.getUnreadMessageCount(conv.id, actor.uid);
    const meMem = await this.repo.getConversationMember(conv.id, actor.uid);
    return {
      id: conv.id,
      peer: toProfileSummary(target),
      membershipStatus: meMem?.membershipStatus || 'active',
      muted: meMem?.muted || false,
      lastMessageAt: conv.lastMessageAt,
      lastMessagePreview: conv.lastMessagePreview,
      unreadCount: unread,
      isGroup: false
    };
  }

  async createGroupConversation(
    actor: SocialActor,
    input: { title: string; description?: string; avatarUrl?: string | null; memberIds: string[] }
  ): Promise<SocialConversation> {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createGroupConversation) {
      throw new SocialError(501, 'GROUP_CHAT_UNAVAILABLE', 'Group chats require Community 2.0 schema.');
    }
    const title = sanitizePlainText(input.title, 80, false);
    if (title.length < 2) throw new SocialError(400, 'INVALID_TITLE', 'Group title must be at least 2 characters.');
    const description = sanitizePlainText(input.description || '', 300, true);
    const avatarUrl = input.avatarUrl ? sanitizeSafeHttpUrl(input.avatarUrl) : null;
    const candidateIds = Array.isArray(input.memberIds)
      ? Array.from(new Set(input.memberIds.map((x) => sanitizePlainText(x, 64, false)).filter((id) => id && id !== actor.uid)))
      : [];

    const acceptedMemberIds: string[] = [];
    for (const uid of candidateIds.slice(0, 25)) {
      const p = await this.repo.getProfile(uid);
      if (!p || p.status === 'suspended') continue;
      if (await this.repo.isBlockedEitherWay(actor.uid, uid)) continue;
      if (p.whoCanMessage === 'nobody') continue;
      if (p.whoCanMessage === 'followers' && !(await this.repo.isFollowing(uid, actor.uid))) continue;
      acceptedMemberIds.push(uid);
    }
    if (acceptedMemberIds.length === 0) {
      throw new SocialError(400, 'NO_ELIGIBLE_MEMBERS', 'Select at least one eligible member you can message.');
    }

    const conv = await this.repo.createGroupConversation({
      createdBy: actor.uid,
      title,
      description,
      avatarUrl,
      memberIds: acceptedMemberIds
    });

    const list = await this.listConversations(actor);
    return list.find((c) => c.id === conv.id)!;
  }

  async updateGroupConversation(
    actor: SocialActor,
    conversationId: string,
    input: { title?: string; description?: string; avatarUrl?: string | null; addMemberId?: string; removeMemberId?: string }
  ): Promise<SocialConversation> {
    await this.requireFullAccess(actor, 'messaging');
    const { member, conv } = await this.requireConversationParticipant(actor, conversationId);
    if (!conv.isGroup) throw new SocialError(400, 'NOT_A_GROUP', 'Only group chats can be updated.');
    const isStaff = member.role === 'owner' || member.role === 'admin';

    if (input.removeMemberId === actor.uid) {
      await this.repo.updateConversationMember(conversationId, actor.uid, { membershipStatus: 'left' });
      const list = await this.listConversations(actor);
      return list[0] || {
        id: conv.id,
        peer: this.fallbackSummary(actor.uid),
        membershipStatus: 'left',
        muted: false,
        lastMessageAt: conv.lastMessageAt,
        lastMessagePreview: conv.lastMessagePreview,
        unreadCount: 0,
        isGroup: true,
        title: conv.title
      };
    }

    if (!isStaff) throw new SocialError(403, 'FORBIDDEN', 'Group admin permissions required.');

    if ((input.title !== undefined || input.description !== undefined || input.avatarUrl !== undefined) && this.repo.updateGroupConversation) {
      await this.repo.updateGroupConversation(conversationId, {
        ...(typeof input.title === 'string' && input.title.trim() ? { title: sanitizePlainText(input.title, 80, false) } : {}),
        ...(typeof input.description === 'string' ? { description: sanitizePlainText(input.description, 300, true) } : {}),
        ...(input.avatarUrl !== undefined ? { avatarUrl: input.avatarUrl === null ? null : sanitizeSafeHttpUrl(input.avatarUrl) } : {})
      });
    }

    if (input.addMemberId && this.repo.addConversationMember) {
      if (await this.repo.isBlockedEitherWay(actor.uid, input.addMemberId)) {
        throw new SocialError(403, 'BLOCKED', 'Cannot add blocked user.');
      }
      await this.repo.addConversationMember(conversationId, input.addMemberId, 'member', 'active');
    }
    if (input.removeMemberId && input.removeMemberId !== actor.uid) {
      await this.repo.updateConversationMember(conversationId, input.removeMemberId, { membershipStatus: 'left' });
    }

    const list = await this.listConversations(actor);
    return list.find((c) => c.id === conversationId)!;
  }

  async setConversationMuted(actor: SocialActor, conversationId: string, muted: boolean) {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireConversationParticipant(actor, conversationId);
    await this.repo.updateConversationMember(conversationId, actor.uid, { muted });
    return { muted };
  }

  async listConversations(actor: SocialActor): Promise<SocialConversation[]> {
    await this.requireFullAccess(actor, 'messaging');
    const memberships = await this.repo.listConversationsForUser(actor.uid);
    const blockedIds = await this.repo.listAllBlockPairsInvolving(actor.uid);
    const result: SocialConversation[] = [];

    for (const m of memberships) {
      const [conv, members, unread] = await Promise.all([
        this.repo.getConversation(m.conversationId),
        this.repo.getConversationMembers(m.conversationId),
        this.repo.getUnreadMessageCount(m.conversationId, actor.uid)
      ]);
      if (!conv) continue;

      if (conv.isGroup) {
        const activeMembers = members.filter((x) => x.membershipStatus === 'active');
        const profileMap = await this.repo.getProfilesByIds(activeMembers.map((x) => x.userId));
        const firstOther = activeMembers.find((x) => x.userId !== actor.uid) || activeMembers[0];
        const peerProf = firstOther ? profileMap.get(firstOther.userId) : undefined;
        result.push({
          id: conv.id,
          peer: peerProf ? toProfileSummary(peerProf) : this.fallbackSummary(actor.uid),
          membershipStatus: m.membershipStatus,
          muted: m.muted,
          lastMessageAt: conv.lastMessageAt,
          lastMessagePreview: conv.lastMessagePreview,
          unreadCount: unread,
          isGroup: true,
          title: conv.title || 'Group Chat',
          description: conv.description || '',
          avatarUrl: conv.avatarUrl ?? null,
          myRole: m.role || 'member',
          members: activeMembers.map((am) => ({
            userId: am.userId,
            profile: profileMap.get(am.userId) ? toProfileSummary(profileMap.get(am.userId)!) : this.fallbackSummary(am.userId),
            role: am.role || 'member',
            membershipStatus: am.membershipStatus
          }))
        });
        continue;
      }

      const peerMem = members.find((x) => x.userId !== actor.uid);
      if (!peerMem || blockedIds.has(peerMem.userId)) continue;
      const peerProfile = await this.repo.getProfile(peerMem.userId);
      if (!peerProfile) continue;
      result.push({
        id: conv.id,
        peer: toProfileSummary(peerProfile),
        membershipStatus: m.membershipStatus,
        muted: m.muted,
        lastMessageAt: conv.lastMessageAt,
        lastMessagePreview: conv.lastMessagePreview,
        unreadCount: unread,
        isGroup: false
      });
    }

    return result.sort((a, b) => Date.parse(b.lastMessageAt) - Date.parse(a.lastMessageAt));
  }

  private async requireConversationParticipant(actor: SocialActor, conversationId: string) {
    const conv = await this.repo.getConversation(conversationId);
    if (!conv) throw new SocialError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const member = await this.repo.getConversationMember(conversationId, actor.uid);
    if (!member || member.membershipStatus === 'left' || member.membershipStatus === 'declined') {
      throw new SocialError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
    }
    const members = await this.repo.getConversationMembers(conversationId);
    const peer = !conv.isGroup ? members.find((x) => x.userId !== actor.uid) : undefined;
    if (peer && (await this.repo.isBlockedEitherWay(actor.uid, peer.userId))) {
      throw new SocialError(403, 'BLOCKED', 'This conversation is unavailable due to a block.');
    }
    return { conv, member, members, peer };
  }

  private async hydrateMessages(rawList: Awaited<ReturnType<SocialRepository['listMessages']>>, viewerId: string): Promise<SocialMessage[]> {
    const rawMap = new Map(rawList.map((m) => [m.id, m]));
    const missingReplyIds = Array.from(
      new Set(rawList.map((m) => m.replyToMessageId).filter((id): id is string => Boolean(id && !rawMap.has(id))))
    );
    if (missingReplyIds.length > 0 && this.repo.getMessage) {
      const fetchedReplies = await Promise.all(missingReplyIds.map((id) => this.repo.getMessage!(id)));
      for (const r of fetchedReplies) {
        if (r) rawMap.set(r.id, r);
      }
    }
    const senderIds = Array.from(new Set(Array.from(rawMap.values()).map((m) => m.senderId)));
    const [profiles, reactions] = await Promise.all([
      this.repo.getProfilesByIds(senderIds),
      this.repo.listMessageReactions ? this.repo.listMessageReactions(rawList.map((m) => m.id)) : Promise.resolve([])
    ]);
    const byMsgId = new Map<string, SocialMessage>();

    for (const m of rawList) {
      const sender = profiles.get(m.senderId);
      const replyRaw = m.replyToMessageId ? rawMap.get(m.replyToMessageId) : undefined;
      const replySender = replyRaw ? profiles.get(replyRaw.senderId) : undefined;
      const msgReactions = reactions.filter((r) => r.targetId === m.id);
      const attachments = await Promise.all(
        (m.attachments || []).map(async (att) => ({
          storagePath: att.storagePath,
          url: await this.repo.getSignedMediaUrl('social-post-media', att.storagePath, 3600).catch(() => ''),
          mimeType: att.mimeType,
          byteSize: att.byteSize,
          altText: att.altText
        }))
      );
      byMsgId.set(m.id, {
        ...m,
        body: m.moderationStatus === 'removed' ? '[Message deleted]' : m.body,
        sender: sender ? toProfileSummary(sender) : this.fallbackSummary(m.senderId),
        replyPreview: replyRaw
          ? {
              id: replyRaw.id,
              senderHandle: replySender?.handle || 'member',
              body: (replyRaw.moderationStatus === 'removed' ? '[Message deleted]' : replyRaw.body).slice(0, 90)
            }
          : null,
        attachments: attachments.filter((a) => Boolean(a.url)),
        reactions: aggregateReactions(msgReactions, viewerId)
      });
    }
    return rawList.map((m) => byMsgId.get(m.id)!);
  }

  async listMessages(actor: SocialActor, conversationId: string): Promise<SocialMessage[]> {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireConversationParticipant(actor, conversationId);
    await this.repo.markConversationRead(conversationId, actor.uid, this.nowIso());
    const raw = await this.repo.listMessages(conversationId, 100);
    return this.hydrateMessages(raw, actor.uid);
  }

  async sendMessage(
    actor: SocialActor,
    conversationId: string,
    bodyRaw: unknown,
    extra?: {
      replyToMessageId?: string | null;
      attachments?: unknown[];
      linkPreview?: unknown;
    }
  ): Promise<SocialMessage> {
    await this.requireFullAccess(actor, 'messaging');
    const me = await this.requireActiveSocialProfile(actor);
    const { conv, members, peer } = await this.requireConversationParticipant(actor, conversationId);

    // P0 Fix: Do not allow sending into declined 1:1 conversations
    if (peer && peer.membershipStatus === 'declined') {
      throw new SocialError(403, 'REQUEST_DECLINED', 'This recipient declined your message request.');
    }

    const body = sanitizePlainText(bodyRaw, SOCIAL_LIMITS.messageBodyMax, true);
    const cleanAttachments: { storagePath: string; mimeType: string; byteSize: number; altText?: string }[] = [];
    if (Array.isArray(extra?.attachments)) {
      for (const a of extra.attachments.slice(0, 4)) {
        if (!a || typeof a !== 'object') continue;
        const sp = String((a as any).storagePath || '').trim();
        if (!sp.startsWith(`${actor.uid}/`)) {
          throw new SocialError(403, 'INVALID_MEDIA_OWNER', 'Attachment does not belong to your account.');
        }
        cleanAttachments.push({
          storagePath: sp,
          mimeType: String((a as any).mimeType || 'image/jpeg'),
          byteSize: Math.max(1, Number((a as any).byteSize || 1)),
          altText: sanitizePlainText((a as any).altText, 200, false) || undefined
        });
      }
    }

    let replyToMessageId: string | null = null;
    if (typeof extra?.replyToMessageId === 'string' && extra.replyToMessageId.trim() && this.repo.getMessage) {
      const targetMsg = await this.repo.getMessage(extra.replyToMessageId.trim());
      if (targetMsg && targetMsg.conversationId === conversationId) {
        replyToMessageId = targetMsg.id;
      }
    }

    const linkPreview = extra?.linkPreview ? validateExternalLink(extra.linkPreview) : null;
    if (!body && cleanAttachments.length === 0 && !linkPreview) {
      throw new SocialError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    }

    const msg = await this.repo.createMessage(conversationId, actor.uid, body, {
      replyToMessageId,
      attachments: cleanAttachments,
      linkPreview
    });

    const recipients = conv.isGroup
      ? members.filter((m) => m.userId !== actor.uid && m.membershipStatus === 'active' && !m.muted)
      : peer && !peer.muted
      ? [peer]
      : [];
    for (const rec of recipients) {
      const p = await this.repo.getProfile(rec.userId);
      if (p) {
        await this.notify(
          p,
          actor.uid,
          'message',
          'conversation',
          conversationId,
          conv.isGroup ? `@${me.handle} sent a message in ${conv.title || 'group chat'}` : `New message from @${me.handle}`,
          `msg:${conversationId}:${msg.id}:${rec.userId}`
        );
      }
    }

    const hydrated = await this.hydrateMessages([msg], actor.uid);
    return hydrated[0];
  }

  async editMessage(actor: SocialActor, conversationId: string, messageId: string, bodyRaw: unknown): Promise<SocialMessage> {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireConversationParticipant(actor, conversationId);
    if (!this.repo.getMessage || !this.repo.updateMessage) {
      throw new SocialError(501, 'MESSAGE_EDIT_UNAVAILABLE', 'Message editing requires Community 2.0 schema.');
    }
    const existing = await this.repo.getMessage(messageId);
    if (!existing || existing.conversationId !== conversationId) {
      throw new SocialError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
    }
    if (existing.senderId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'You can only edit your own messages.');
    if (existing.moderationStatus === 'removed') throw new SocialError(400, 'MESSAGE_DELETED', 'Cannot edit a deleted message.');
    const body = sanitizePlainText(bodyRaw, SOCIAL_LIMITS.messageBodyMax, true);
    if (!body) throw new SocialError(400, 'EMPTY_MESSAGE', 'Message cannot be empty.');
    const updated = await this.repo.updateMessage(messageId, { body, isEdited: true, editedAt: this.nowIso() });
    if (!updated) throw new SocialError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
    return (await this.hydrateMessages([updated], actor.uid))[0];
  }

  async deleteMessage(actor: SocialActor, conversationId: string, messageId: string): Promise<void> {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireConversationParticipant(actor, conversationId);
    if (!this.repo.getMessage || !this.repo.updateMessage) return;
    const existing = await this.repo.getMessage(messageId);
    if (!existing || existing.conversationId !== conversationId) throw new SocialError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
    if (existing.senderId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'You can only delete your own messages.');
    await this.repo.updateMessage(messageId, { body: '[deleted]', moderationStatus: 'removed' });
  }

  async toggleMessageReaction(
    actor: SocialActor,
    conversationId: string,
    messageId: string,
    input: { reactionKey: string; isCustom?: boolean; customEmojiUrl?: string | null }
  ) {
    await this.requireFullAccess(actor, 'messaging');
    await this.requireConversationParticipant(actor, conversationId);
    if (!this.repo.getMessage || !this.repo.toggleMessageReaction || !this.repo.listMessageReactions) {
      throw new SocialError(501, 'REACTIONS_UNAVAILABLE', 'Message reactions require Community 2.0 schema.');
    }
    const msg = await this.repo.getMessage(messageId);
    if (!msg || msg.conversationId !== conversationId) throw new SocialError(404, 'MESSAGE_NOT_FOUND', 'Message not found.');
    const reactionKey = sanitizePlainText(input.reactionKey, 64, false);
    if (!reactionKey) throw new SocialError(400, 'INVALID_REACTION', 'Reaction key required.');
    const customUrl = input.isCustom ? sanitizeSafeHttpUrl(input.customEmojiUrl) : null;
    await this.repo.toggleMessageReaction(messageId, actor.uid, reactionKey, Boolean(input.isCustom && customUrl), customUrl);
    const list = await this.repo.listMessageReactions([messageId]);
    return { reactions: aggregateReactions(list, actor.uid) };
  }

  async searchMessages(actor: SocialActor, queryRaw: string, conversationId?: string): Promise<SocialMessage[]> {
    await this.requireFullAccess(actor, 'messaging');
    const q = sanitizePlainText(queryRaw, 80, false);
    if (q.length < 2) return [];
    if (!this.repo.searchMessagesInConversations) return [];
    if (conversationId) {
      await this.requireConversationParticipant(actor, conversationId);
      const raw = await this.repo.searchMessagesInConversations([conversationId], q, 30);
      return this.hydrateMessages(raw, actor.uid);
    }
    const convs = await this.repo.listConversationsForUser(actor.uid);
    const raw = await this.repo.searchMessagesInConversations(convs.map((c) => c.conversationId), q, 30);
    return this.hydrateMessages(raw, actor.uid);
  }

  async respondToMessageRequest(actor: SocialActor, conversationId: string, decision: 'accept' | 'decline'): Promise<void> {
    await this.requireFullAccess(actor, 'messaging');
    const { member } = await this.requireConversationParticipant(actor, conversationId);
    if (member.membershipStatus !== 'request') {
      throw new SocialError(400, 'NOT_A_REQUEST', 'This conversation is not a pending message request.');
    }
    await this.repo.updateConversationMember(conversationId, actor.uid, {
      membershipStatus: decision === 'accept' ? 'active' : 'declined'
    });
  }

  // ---------------------------------------------------------------------------
  // COMMUNITY EVENTS & RSVPS
  // ---------------------------------------------------------------------------

  async listEvents(
    actor: SocialActor | null,
    options: { communityId?: string; upcomingOnly?: boolean; myRsvpsOnly?: boolean } = {}
  ): Promise<SocialEvent[]> {
    const status = await this.getEffectiveStatusForActor(actor);
    if (!status.canAccessFullSocial) {
      throw new SocialError(403, 'SOCIAL_ACCESS_RESTRICTED', 'Events are currently restricted.');
    }
    if (!this.repo.listEvents) return [];

    const [raw, myRsvps, followingIds, memberships, blocked] = await Promise.all([
      this.repo.listEvents({
        communityId: options.communityId,
        afterIso: options.upcomingOnly ? new Date(this.nowMs() - 2 * 3600_000).toISOString() : undefined
      }),
      actor && this.repo.listUserEventRsvps ? this.repo.listUserEventRsvps(actor.uid) : Promise.resolve([]),
      actor ? this.repo.getFollowingIds(actor.uid) : Promise.resolve([]),
      actor && this.repo.listUserCommunityMemberships ? this.repo.listUserCommunityMemberships(actor.uid) : Promise.resolve([]),
      actor ? this.repo.listAllBlockPairsInvolving(actor.uid) : Promise.resolve(new Set<string>())
    ]);

    const myRsvpMap = new Map(myRsvps.map((r) => [r.eventId, r]));
    const followingSet = new Set(followingIds);
    const activeComs = new Set(memberships.filter((m) => m.status === 'active').map((m) => m.communityId));
    const hostMap = await this.repo.getProfilesByIds(raw.map((e) => e.hostId));

    const out: SocialEvent[] = [];
    for (const ev of raw) {
      if (blocked.has(ev.hostId)) continue;
      if (options.myRsvpsOnly && !myRsvpMap.has(ev.id)) continue;
      const isHost = Boolean(actor && ev.hostId === actor.uid);
      if (!isHost && !this.isModeratorRole(status.userRole)) {
        if (ev.privacy === 'followers' && (!actor || !followingSet.has(ev.hostId))) continue;
        if (ev.privacy === 'community' && (!ev.communityId || !activeComs.has(ev.communityId))) continue;
      }
      const rsvps = this.repo.listEventRsvps ? await this.repo.listEventRsvps(ev.id) : [];
      const myRsvp = myRsvpMap.get(ev.id);
      const com = ev.communityId && this.repo.getCommunity ? await this.repo.getCommunity(ev.communityId) : null;
      const hostProf = hostMap.get(ev.hostId);
      out.push({
        ...ev,
        host: hostProf ? toProfileSummary(hostProf) : this.fallbackSummary(ev.hostId),
        community: com
          ? {
              id: com.id,
              slug: com.slug,
              name: com.name,
              category: com.category,
              privacy: com.privacy,
              avatarUrl: com.avatarUrl,
              memberCount: com.memberCount
            }
          : null,
        goingCount: rsvps.filter((r) => r.status === 'going').length,
        interestedCount: rsvps.filter((r) => r.status === 'interested').length,
        viewerRsvpStatus: myRsvp?.status ?? null,
        viewerReminderEnabled: myRsvp?.reminderEnabled ?? false
      });
    }
    return out;
  }

  async createEvent(actor: SocialActor, input: Record<string, unknown>): Promise<SocialEvent> {
    await this.requireFullAccess(actor);
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.createEvent) throw new SocialError(501, 'EVENTS_UNAVAILABLE', 'Events require Community 2.0 schema.');
    const title = sanitizePlainText(input.title, 120, false);
    if (title.length < 2) throw new SocialError(400, 'INVALID_TITLE', 'Event title must be at least 2 characters.');
    const description = sanitizePlainText(input.description, 1000, true);
    const eventType = VALID_EVENT_TYPES.includes(input.eventType as SocialEventType)
      ? (input.eventType as SocialEventType)
      : 'discussion';
    const privacy =
      input.privacy === 'community' || input.privacy === 'followers' ? input.privacy : 'public';
    if (typeof input.startsAt !== 'string' || !isValidIsoUtcTimestamp(input.startsAt)) {
      throw new SocialError(400, 'INVALID_START', 'Event start time must be a valid ISO timestamp.');
    }
    const startsAt = new Date(Date.parse(input.startsAt)).toISOString();
    const endsAt =
      typeof input.endsAt === 'string' && isValidIsoUtcTimestamp(input.endsAt)
        ? new Date(Date.parse(input.endsAt)).toISOString()
        : null;
    const timezone = sanitizePlainText(input.timezone || 'UTC', 64, false) || 'UTC';
    const contentRef = validateContentRef(input.contentRef);
    const watchPartyRoomCode =
      typeof input.watchPartyRoomCode === 'string'
        ? sanitizePlainText(input.watchPartyRoomCode, 32, false).replace(/[^a-zA-Z0-9_-]/g, '') || null
        : null;

    let communityId: string | null = null;
    if (typeof input.communityId === 'string' && input.communityId.trim()) {
      const com = this.repo.getCommunity ? await this.repo.getCommunity(input.communityId.trim()) : null;
      if (!com) throw new SocialError(404, 'COMMUNITY_NOT_FOUND', 'Community not found.');
      const mem = this.repo.getCommunityMember ? await this.repo.getCommunityMember(com.id, actor.uid) : null;
      if (!mem || mem.status !== 'active') throw new SocialError(403, 'FORBIDDEN', 'Join the community to host events there.');
      communityId = com.id;
    }

    const ev = await this.repo.createEvent({
      hostId: actor.uid,
      communityId,
      title,
      description,
      eventType,
      privacy: communityId && privacy === 'community' ? 'community' : privacy === 'followers' ? 'followers' : 'public',
      startsAt,
      endsAt,
      timezone,
      contentRef,
      watchPartyRoomCode,
      moderationStatus: 'active'
    });
    if (this.repo.upsertEventRsvp) {
      await this.repo.upsertEventRsvp(ev.id, actor.uid, 'going', true);
    }
    const list = await this.listEvents(actor, {});
    return list.find((x) => x.id === ev.id)!;
  }

  async cancelEvent(actor: SocialActor, eventId: string) {
    await this.requireFullAccess(actor);
    if (!this.repo.getEvent || !this.repo.updateEvent) return;
    const ev = await this.repo.getEvent(eventId);
    if (!ev) throw new SocialError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    const { role } = await this.resolveRole(actor);
    if (ev.hostId !== actor.uid && !this.isModeratorRole(role)) {
      throw new SocialError(403, 'FORBIDDEN', 'Only the event host can cancel this event.');
    }
    await this.repo.updateEvent(eventId, { moderationStatus: 'cancelled' });
  }

  async rsvpEvent(
    actor: SocialActor,
    eventId: string,
    input: { status: SocialEventRsvpStatus | 'none'; reminderEnabled?: boolean }
  ) {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    if (!this.repo.getEvent || !this.repo.upsertEventRsvp || !this.repo.deleteEventRsvp) {
      throw new SocialError(501, 'EVENTS_UNAVAILABLE', 'Events unavailable.');
    }
    const ev = await this.repo.getEvent(eventId);
    if (!ev || ev.moderationStatus !== 'active') throw new SocialError(404, 'EVENT_NOT_FOUND', 'Event not found.');
    if (input.status === 'none') {
      await this.repo.deleteEventRsvp(eventId, actor.uid);
      return { viewerRsvpStatus: null, viewerReminderEnabled: false };
    }
    if (input.status !== 'going' && input.status !== 'interested') {
      throw new SocialError(400, 'INVALID_RSVP', 'RSVP must be going, interested, or none.');
    }
    const saved = await this.repo.upsertEventRsvp(eventId, actor.uid, input.status, input.reminderEnabled !== false);
    if (ev.hostId !== actor.uid) {
      const host = await this.repo.getProfile(ev.hostId);
      if (host) {
        await this.notify(
          host,
          actor.uid,
          'event_rsvp',
          'event',
          ev.id,
          `@${me.handle} is ${input.status} for ${ev.title}.`,
          `rsvp:${ev.id}:${actor.uid}`
        );
      }
    }
    return { viewerRsvpStatus: saved.status, viewerReminderEnabled: saved.reminderEnabled };
  }

  // ---------------------------------------------------------------------------
  // CUSTOM EMOJIS & STICKERS LIBRARY BRIDGE
  // ---------------------------------------------------------------------------

  async getCustomEmojiLibrary(actor: SocialActor | null, search?: string) {
    if (!this.repo.listCustomEmojiLibrary) {
      return { available: false, myPacks: [], installedPacks: [], publicPacks: [] };
    }
    return this.repo.listCustomEmojiLibrary(actor?.uid ?? null, search);
  }

  async createCustomEmojiPack(actor: SocialActor, input: Record<string, unknown>) {
    await this.requireFullAccess(actor);
    const me = await this.requireActiveSocialProfile(actor);
    if (!this.repo.createCustomEmojiPack) {
      throw new SocialError(501, 'EMOJIS_UNAVAILABLE', 'Custom emoji packs unavailable.');
    }
    const name = sanitizePlainText(input.name, 60, false);
    if (name.length < 2) throw new SocialError(400, 'INVALID_NAME', 'Pack name must be at least 2 characters.');
    const description = sanitizePlainText(input.description, 300, false);
    const visibility = input.visibility === 'public' ? 'public' : 'private';
    const packType = input.packType === 'sticker' ? 'sticker' : 'emoji';
    return this.repo.createCustomEmojiPack({
      ownerId: actor.uid,
      ownerName: me.displayName || me.handle,
      name,
      description,
      visibility,
      packType
    });
  }

  async toggleInstallEmojiPack(actor: SocialActor, packId: string, install: boolean) {
    await this.requireFullAccess(actor);
    await this.requireActiveSocialProfile(actor);
    if (!this.repo.toggleInstallEmojiPack) {
      throw new SocialError(501, 'EMOJIS_UNAVAILABLE', 'Custom emoji packs unavailable.');
    }
    const installed = await this.repo.toggleInstallEmojiPack(actor.uid, packId, install);
    return { installed };
  }

  // ---------------------------------------------------------------------------
  // VOICE & VIDEO CALLING (Authenticated WebRTC signaling + participant guard)
  // ---------------------------------------------------------------------------

  async startCall(actor: SocialActor, calleeId: string, callType: SocialCallType): Promise<SocialCallSession> {
    await this.requireFullAccess(actor, callType === 'video' ? 'video_calls' : 'voice_calls');
    const me = await this.requireActiveSocialProfile(actor);
    if (actor.uid === calleeId) throw new SocialError(400, 'INVALID_ACTION', 'Cannot call yourself.');

    const callee = await this.repo.getProfile(calleeId);
    if (!callee || callee.status === 'suspended') throw new SocialError(404, 'PROFILE_NOT_FOUND', 'User not found.');
    if (await this.repo.isBlockedEitherWay(actor.uid, calleeId)) {
      throw new SocialError(403, 'BLOCKED', 'You cannot call this account.');
    }
    if (callee.whoCanCall === 'nobody') {
      throw new SocialError(403, 'CALLS_DISABLED', 'This user is not accepting calls.');
    }
    if (callee.whoCanCall === 'followers' && !(await this.repo.isFollowing(calleeId, actor.uid))) {
      throw new SocialError(403, 'CALLS_FOLLOWERS_ONLY', 'Only people this user follows can call them.');
    }

    const raw = await this.repo.createCall(actor.uid, calleeId, callType);
    await this.notify(
      callee,
      actor.uid,
      'incoming_call',
      'call',
      raw.id,
      `Incoming ${callType} call from @${me.handle}`,
      `call_in:${raw.id}`
    );
    return this.hydrateCall(raw);
  }

  private async hydrateCall(raw: {
    id: string;
    callerId: string;
    calleeId: string;
    callType: SocialCallType;
    status: SocialCallSession['status'];
    startedAt: string;
    connectedAt: string | null;
    endedAt: string | null;
    durationSeconds: number;
    endReason: string | null;
  }): Promise<SocialCallSession> {
    const map = await this.repo.getProfilesByIds([raw.callerId, raw.calleeId]);
    return {
      ...raw,
      caller: map.get(raw.callerId) ? toProfileSummary(map.get(raw.callerId)!) : this.fallbackSummary(raw.callerId),
      callee: map.get(raw.calleeId) ? toProfileSummary(map.get(raw.calleeId)!) : this.fallbackSummary(raw.calleeId)
    };
  }

  private async requireCallParticipant(actor: SocialActor, callId: string) {
    const call = await this.repo.getCall(callId);
    if (!call) throw new SocialError(404, 'CALL_NOT_FOUND', 'Call session not found.');
    if (call.callerId !== actor.uid && call.calleeId !== actor.uid) {
      await this.repo.addSecurityEvent({
        eventType: 'unauthorized_call_access',
        severity: 'high',
        userId: actor.uid,
        detail: `Attempted access to call ${callId}`
      });
      throw new SocialError(403, 'FORBIDDEN', 'You are not a participant in this call.');
    }
    if (await this.repo.isBlockedEitherWay(call.callerId, call.calleeId)) {
      throw new SocialError(403, 'BLOCKED', 'This call is unavailable due to a block.');
    }
    return call;
  }

  async listCalls(actor: SocialActor): Promise<SocialCallSession[]> {
    await this.requireFullAccess(actor);
    const list = await this.repo.listCallsForUser(actor.uid, 30);
    return Promise.all(list.map((c) => this.hydrateCall(c)));
  }

  async updateCallState(
    actor: SocialActor,
    callId: string,
    action: 'accept' | 'decline' | 'end' | 'miss'
  ): Promise<SocialCallSession> {
    await this.requireFullAccess(actor);
    const call = await this.requireCallParticipant(actor, callId);
    const nowIso = this.nowIso();

    if (action === 'accept') {
      if (call.calleeId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'Only the recipient can accept a call.');
      if (call.status !== 'ringing' && call.status !== 'connecting') {
        throw new SocialError(400, 'INVALID_STATE', 'Call is no longer ringing.');
      }
      const updated = await this.repo.updateCall(callId, { status: 'connected', connectedAt: nowIso });
      return this.hydrateCall(updated!);
    }
    if (action === 'decline') {
      if (call.calleeId !== actor.uid) throw new SocialError(403, 'FORBIDDEN', 'Only the recipient can decline a call.');
      const updated = await this.repo.updateCall(callId, { status: 'declined', endedAt: nowIso, endReason: 'declined' });
      return this.hydrateCall(updated!);
    }
    if (action === 'miss') {
      const updated = await this.repo.updateCall(callId, { status: 'missed', endedAt: nowIso, endReason: 'unanswered' });
      const callee = await this.repo.getProfile(call.calleeId);
      const caller = await this.repo.getProfile(call.callerId);
      if (callee && caller) {
        await this.notify(
          callee,
          caller.userId,
          'missed_call',
          'call',
          call.id,
          `Missed ${call.callType} call from @${caller.handle}`,
          `call_miss:${call.id}`
        );
      }
      return this.hydrateCall(updated!);
    }
    const durationSeconds = call.connectedAt
      ? Math.max(0, Math.round((Date.parse(nowIso) - Date.parse(call.connectedAt)) / 1000))
      : 0;
    const updated = await this.repo.updateCall(callId, {
      status: 'ended',
      endedAt: nowIso,
      durationSeconds,
      endReason: 'ended_by_participant'
    });
    return this.hydrateCall(updated!);
  }

  async sendCallSignal(
    actor: SocialActor,
    callId: string,
    signalType: SocialCallSignal['signalType'],
    payload: Record<string, unknown>
  ): Promise<SocialCallSignal> {
    await this.requireFullAccess(actor);
    const call = await this.requireCallParticipant(actor, callId);
    if (!['offer', 'answer', 'ice', 'state'].includes(signalType)) {
      throw new SocialError(400, 'INVALID_SIGNAL', 'Unsupported WebRTC signal type.');
    }
    const serialized = JSON.stringify(payload || {});
    if (serialized.length > 32_000) {
      throw new SocialError(400, 'SIGNAL_TOO_LARGE', 'WebRTC signaling payload exceeds limit.');
    }
    const recipientId = call.callerId === actor.uid ? call.calleeId : call.callerId;
    return this.repo.addCallSignal({ callId, senderId: actor.uid, recipientId, signalType, payload: payload || {} });
  }

  async listCallSignals(actor: SocialActor, callId: string, sinceIso?: string): Promise<SocialCallSignal[]> {
    await this.requireFullAccess(actor);
    await this.requireCallParticipant(actor, callId);
    return this.repo.listCallSignals(callId, sinceIso && isValidIsoUtcTimestamp(sinceIso) ? sinceIso : undefined);
  }

  // ---------------------------------------------------------------------------
  // NOTIFICATIONS (Deduplicated, preference-aware, recipient-private)
  // ---------------------------------------------------------------------------

  private async notify(
    recipient: SocialProfile,
    actorId: string | null,
    type: SocialNotificationType,
    targetType: string | null,
    targetId: string | null,
    summary: string,
    dedupKey: string | null
  ) {
    if (actorId && actorId === recipient.userId) return;
    if (actorId && (await this.repo.isBlockedEitherWay(actorId, recipient.userId))) return;

    const prefKeyMap: Partial<Record<SocialNotificationType, keyof SocialProfile['notificationPrefs']>> = {
      post_like: 'likes',
      post_reaction: 'likes',
      repost: 'likes',
      quote: 'comments',
      comment: 'comments',
      comment_reply: 'replies',
      mention: 'mentions',
      follow: 'follows',
      follow_request: 'follow_requests',
      follow_request_accepted: 'follows',
      story_reaction: 'story_reactions',
      story_reply: 'story_replies',
      message: 'messages',
      message_reaction: 'messages',
      incoming_call: 'calls',
      missed_call: 'calls',
      community_invite: 'communities',
      community_join_request: 'communities',
      community_post: 'communities',
      event_reminder: 'events',
      event_rsvp: 'events',
      appeal_update: 'moderation',
      moderation_update: 'moderation',
      release_update: 'release_updates'
    };
    const prefKey = prefKeyMap[type];
    if (prefKey && recipient.notificationPrefs && recipient.notificationPrefs[prefKey] === false) return;

    await this.repo.createNotification({
      recipientId: recipient.userId,
      actorId,
      type,
      targetType,
      targetId,
      summary: summary.slice(0, 280),
      dedupKey
    });
  }

  async listNotifications(actor: SocialActor): Promise<SocialNotification[]> {
    await this.requireFullAccess(actor, 'notifications');
    const raw = await this.repo.listNotifications(actor.uid, 60);
    const actorIds = raw.map((n) => n.actorId).filter((id): id is string => Boolean(id));
    const profiles = await this.repo.getProfilesByIds(actorIds);
    return raw.map((n) => ({
      id: n.id,
      recipientId: n.recipientId,
      actor: n.actorId && profiles.get(n.actorId) ? toProfileSummary(profiles.get(n.actorId)!) : null,
      type: n.type,
      targetType: n.targetType,
      targetId: n.targetId,
      summary: n.summary,
      readAt: n.readAt,
      createdAt: n.createdAt
    }));
  }

  async markNotificationRead(actor: SocialActor, notificationId: string): Promise<void> {
    await this.repo.markNotificationRead(notificationId, actor.uid);
  }

  async markAllNotificationsRead(actor: SocialActor): Promise<void> {
    await this.repo.markAllNotificationsRead(actor.uid);
  }

  // ---------------------------------------------------------------------------
  // SAFETY, REPORTING, HUMAN MODERATION & APPEALS (ZERO AI MODERATOR)
  // ---------------------------------------------------------------------------

  async submitReport(actor: SocialActor, input: Record<string, unknown>): Promise<SocialReport> {
    await this.requireActiveSocialProfile(actor, true);
    const targetType = input.targetType as SocialReportTargetType;
    const category = input.category as SocialReportCategory;
    const targetId = sanitizePlainText(input.targetId, 128, false);
    const details = sanitizePlainText(input.details, SOCIAL_LIMITS.reportDetailsMax, true);

    if (!VALID_REPORT_TARGETS.includes(targetType)) throw new SocialError(400, 'INVALID_TARGET', 'Invalid report target type.');
    if (!VALID_REPORT_CATEGORY_IDS.has(category)) throw new SocialError(400, 'INVALID_CATEGORY', 'Invalid report category.');
    if (!targetId) throw new SocialError(400, 'INVALID_TARGET', 'Report target ID is required.');

    const created = await this.repo.createReport({
      reporterId: actor.uid,
      targetType,
      targetId,
      category,
      details
    });
    return {
      id: created.id,
      targetType: created.targetType,
      targetId: created.targetId,
      category: created.category,
      details: created.details,
      status: created.status,
      resolutionNote: created.resolutionNote,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt
    };
  }

  async listModerationQueue(actor: SocialActor, status?: SocialReportStatus): Promise<SocialReport[]> {
    await this.requireModerator(actor);
    return this.repo.listReports(status);
  }

  async takeModerationAction(actor: SocialActor, input: Record<string, unknown>) {
    await this.requireModerator(actor);
    const actionType = input.actionType as SocialModerationActionType;
    const targetType = sanitizePlainText(input.targetType, 32, false);
    const targetId = sanitizePlainText(input.targetId, 128, false);
    const reason = sanitizePlainText(input.reason, 500, true);
    const reportId = typeof input.reportId === 'string' && input.reportId.trim() ? input.reportId.trim() : null;
    const expiresAt = typeof input.expiresAt === 'string' && isValidIsoUtcTimestamp(input.expiresAt) ? input.expiresAt : null;

    if (!VALID_MOD_ACTIONS.includes(actionType)) throw new SocialError(400, 'INVALID_ACTION', 'Unsupported moderation action.');
    if (!targetId || reason.length < 3) {
      throw new SocialError(400, 'INVALID_REASON', 'A target and human review reason (min 3 chars) are required.');
    }

    if (actionType === 'remove_content' || actionType === 'hide_content') {
      const nextStatus = actionType === 'remove_content' ? 'removed' : 'hidden';
      if (targetType === 'post') await this.repo.updatePost(targetId, { moderationStatus: nextStatus });
      if (targetType === 'comment') await this.repo.updateComment(targetId, { moderationStatus: nextStatus });
      if (targetType === 'story' && actionType === 'remove_content') await this.repo.deleteStory(targetId);
      if (targetType === 'community' && this.repo.updateCommunity) {
        await this.repo.updateCommunity(targetId, { moderationStatus: nextStatus });
      }
      if (targetType === 'event' && this.repo.updateEvent) {
        await this.repo.updateEvent(targetId, { moderationStatus: 'removed' });
      }
    } else if (actionType === 'restore_content') {
      if (targetType === 'post') await this.repo.updatePost(targetId, { moderationStatus: 'active' });
      if (targetType === 'comment') await this.repo.updateComment(targetId, { moderationStatus: 'active' });
      if (targetType === 'community' && this.repo.updateCommunity) {
        await this.repo.updateCommunity(targetId, { moderationStatus: 'active' });
      }
    } else if (actionType === 'restrict_account') {
      await this.repo.updateProfileStatus(targetId, 'restricted', expiresAt, reason);
    } else if (actionType === 'suspend_account') {
      await this.repo.updateProfileStatus(targetId, 'suspended', expiresAt, reason);
    } else if (actionType === 'reinstate_account') {
      await this.repo.updateProfileStatus(targetId, 'active', null, null);
    }

    if (reportId) {
      const nextReportStatus: SocialReportStatus =
        actionType === 'dismiss_report' ? 'dismissed' : actionType === 'escalate' ? 'escalated' : 'actioned';
      await this.repo.updateReport(reportId, { status: nextReportStatus, resolutionNote: reason });
    }

    const action = await this.repo.addModerationAction({
      moderatorId: actor.uid,
      reportId,
      targetType,
      targetId,
      actionType,
      reason,
      expiresAt
    });

    await this.repo.addAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `MOD_${actionType.toUpperCase()}`,
      targetType,
      targetId,
      reason,
      beforeState: null,
      afterState: { actionType, reportId, expiresAt }
    });

    return action;
  }

  async listModerationActions(actor: SocialActor) {
    await this.requireModerator(actor);
    return this.repo.listModerationActions(50);
  }

  async submitAppeal(actor: SocialActor, input: Record<string, unknown>): Promise<SocialModerationAppeal> {
    await this.requireActiveSocialProfile(actor, true);
    if (!this.repo.createAppeal) throw new SocialError(501, 'APPEALS_UNAVAILABLE', 'Appeals require Community 2.0 schema.');
    const targetType = input.targetType as SocialModerationAppeal['targetType'];
    const validTargets = new Set(['account', 'post', 'comment', 'story', 'community', 'event']);
    if (!validTargets.has(targetType)) throw new SocialError(400, 'INVALID_TARGET', 'Invalid appeal target type.');
    const targetId = sanitizePlainText(input.targetId, 128, false);
    const reason = sanitizePlainText(input.reason, 1000, true);
    const actionId = typeof input.actionId === 'string' && input.actionId.trim() ? input.actionId.trim() : null;
    if (!targetId || reason.length < 5) {
      throw new SocialError(400, 'INVALID_APPEAL', 'Provide a target and explanation (minimum 5 characters).');
    }
    return this.repo.createAppeal({ appellantId: actor.uid, actionId, targetType, targetId, reason });
  }

  async listMyAppeals(actor: SocialActor): Promise<SocialModerationAppeal[]> {
    if (!this.repo.listAppeals) return [];
    return this.repo.listAppeals({ appellantId: actor.uid });
  }

  async listModerationAppeals(actor: SocialActor, status?: SocialModerationAppeal['status']): Promise<SocialModerationAppeal[]> {
    await this.requireModerator(actor);
    if (!this.repo.listAppeals) return [];
    const list = await this.repo.listAppeals({ status });
    const profiles = await this.repo.getProfilesByIds(list.map((a) => a.appellantId));
    return list.map((a) => ({
      ...a,
      appellant: profiles.get(a.appellantId) ? toProfileSummary(profiles.get(a.appellantId)!) : this.fallbackSummary(a.appellantId)
    }));
  }

  async resolveModerationAppeal(
    actor: SocialActor,
    appealId: string,
    input: { decision: 'approved' | 'denied'; resolutionNote: string }
  ): Promise<SocialModerationAppeal> {
    await this.requireModerator(actor);
    if (!this.repo.getAppeal || !this.repo.updateAppeal) throw new SocialError(501, 'APPEALS_UNAVAILABLE', 'Unavailable.');
    const appeal = await this.repo.getAppeal(appealId);
    if (!appeal) throw new SocialError(404, 'APPEAL_NOT_FOUND', 'Appeal not found.');
    const note = sanitizePlainText(input.resolutionNote, 500, true);
    if (note.length < 3) throw new SocialError(400, 'INVALID_NOTE', 'Provide a resolution note.');
    const updated = await this.repo.updateAppeal(appealId, {
      status: input.decision,
      reviewerId: actor.uid,
      resolutionNote: note
    });
    if (input.decision === 'approved') {
      if (appeal.targetType === 'account') {
        await this.repo.updateProfileStatus(appeal.targetId, 'active', null, null);
      } else if (appeal.targetType === 'post') {
        await this.repo.updatePost(appeal.targetId, { moderationStatus: 'active' });
      } else if (appeal.targetType === 'comment') {
        await this.repo.updateComment(appeal.targetId, { moderationStatus: 'active' });
      }
    }
    const appellant = await this.repo.getProfile(appeal.appellantId);
    if (appellant) {
      await this.notify(
        appellant,
        actor.uid,
        'appeal_update',
        'appeal',
        appeal.id,
        `Your moderation appeal was ${input.decision}: ${note.slice(0, 120)}`,
        `appeal:${appeal.id}:${input.decision}`
      );
    }
    await this.repo.addAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: `APPEAL_${input.decision.toUpperCase()}`,
      targetType: appeal.targetType,
      targetId: appeal.targetId,
      reason: note,
      beforeState: { status: appeal.status },
      afterState: { status: input.decision }
    });
    return updated!;
  }

  // ---------------------------------------------------------------------------
  // COMMUNITY LIKE / NOT LIKE FEEDBACK (Privacy-preserving, never auto-cancels)
  // ---------------------------------------------------------------------------

  async getFeedbackSummary(actor: SocialActor | null): Promise<SocialFeedbackSummary> {
    const config = await this.repo.getReleaseConfig();
    const { role } = await this.resolveRole(actor);
    const isAdmin = role === 'admin';
    const viewerVoteRow = actor ? await this.repo.getFeedbackVote(actor.uid) : null;
    const totalsVisible = config.feedbackPublicResults || isAdmin;

    let likeCount: number | null = null;
    let notLikeCount: number | null = null;
    let totalCount: number | null = null;
    let likePercent: number | null = null;
    let notLikePercent: number | null = null;
    let recommendation: SocialFeedbackSummary['recommendation'] = null;

    if (totalsVisible) {
      const totals = await this.repo.getFeedbackTotals();
      likeCount = totals.likeCount;
      notLikeCount = totals.notLikeCount;
      totalCount = totals.totalCount;
      likePercent = totals.likePercent;
      notLikePercent = totals.notLikePercent;

      if (totals.totalCount < config.feedbackMinVotes) {
        recommendation = 'insufficient_votes';
      } else if (totals.likePercent >= config.feedbackPositiveThreshold) {
        recommendation = 'positive_signal';
      } else if (totals.notLikePercent >= config.feedbackNegativeThreshold) {
        recommendation = 'concern_signal';
      } else {
        recommendation = 'mixed_signal';
      }
    }

    return {
      feedbackOpen: config.feedbackOpen && config.featureFlags.feedback,
      feedbackPublicResults: config.feedbackPublicResults,
      viewerVote: viewerVoteRow?.vote ?? null,
      viewerComment: viewerVoteRow?.comment ?? null,
      totalsVisible,
      likeCount,
      notLikeCount,
      totalCount,
      likePercent,
      notLikePercent,
      minVotes: config.feedbackMinVotes,
      positiveThreshold: config.feedbackPositiveThreshold,
      negativeThreshold: config.feedbackNegativeThreshold,
      recommendation,
      decisionNote: config.decisionNote
    };
  }

  async submitFeedbackVote(
    actor: SocialActor,
    vote: SocialFeedbackVote,
    commentRaw?: unknown
  ): Promise<SocialFeedbackSummary> {
    const config = await this.repo.getReleaseConfig();
    if (!config.feedbackOpen || !config.featureFlags.feedback) {
      throw new SocialError(403, 'FEEDBACK_CLOSED', 'Community release feedback voting is currently closed.');
    }
    if (vote !== 'like' && vote !== 'not_like') {
      throw new SocialError(400, 'INVALID_VOTE', 'Vote must be either "like" or "not_like".');
    }
    const comment = commentRaw ? sanitizePlainText(commentRaw, SOCIAL_LIMITS.feedbackCommentMax, true) || null : null;
    await this.repo.upsertFeedbackVote(actor.uid, vote, comment);
    return this.getFeedbackSummary(actor);
  }

  // ---------------------------------------------------------------------------
  // ADMIN CONTROL CENTER & RELEASE GOVERNANCE
  // ---------------------------------------------------------------------------

  async getAdminOverview(actor: SocialActor) {
    await this.requireAdmin(actor);
    const [health, config, testers, auditLogs, reports, feedback] = await Promise.all([
      this.repo.getHealth(),
      this.repo.getReleaseConfig(),
      this.repo.listBetaTesters(),
      this.repo.listAuditLogs(50),
      this.repo.listReports('open'),
      this.getFeedbackSummary(actor)
    ]);
    return {
      health,
      config,
      effectiveState: evaluateEffectiveLaunchState(config, this.nowMs()),
      serverNow: this.nowIso(),
      openReportCount: reports.length,
      testers,
      feedback,
      auditLogs,
      callingInfra: getCallingInfraStatus(health.serviceRoleConfigured && health.schemaReady)
    };
  }

  async updateReleaseConfigAdmin(actor: SocialActor, input: Record<string, unknown>, reasonRaw?: unknown) {
    await this.requireAdmin(actor);
    const before = await this.repo.getReleaseConfig();
    const patch: Partial<SocialReleaseConfig> = {};

    if (input.releaseState !== undefined) {
      if (!VALID_RELEASE_STATES.includes(input.releaseState as SocialReleaseState)) {
        throw new SocialError(400, 'INVALID_STATE', 'Invalid release state.');
      }
      patch.releaseState = input.releaseState as SocialReleaseState;
    }
    if (typeof input.socialEnabled === 'boolean') patch.socialEnabled = input.socialEnabled;
    if (typeof input.betaEnabled === 'boolean') patch.betaEnabled = input.betaEnabled;
    if (typeof input.maintenanceMode === 'boolean') patch.maintenanceMode = input.maintenanceMode;
    if (typeof input.launchApproved === 'boolean') patch.launchApproved = input.launchApproved;
    if (typeof input.scheduledLaunchAt === 'string') {
      if (!isValidIsoUtcTimestamp(input.scheduledLaunchAt)) {
        throw new SocialError(400, 'INVALID_DATE', 'Launch timestamp must be a valid ISO-8601 UTC date.');
      }
      patch.scheduledLaunchAt = new Date(Date.parse(input.scheduledLaunchAt)).toISOString();
    }
    if (typeof input.launchTimezone === 'string') {
      patch.launchTimezone = sanitizePlainText(input.launchTimezone, 64, false) || 'UTC';
    }
    if (typeof input.rolloutPercent === 'number' && Number.isFinite(input.rolloutPercent)) {
      patch.rolloutPercent = Math.max(0, Math.min(100, Math.round(input.rolloutPercent)));
    }
    if (typeof input.liveAnnouncementEnabled === 'boolean') patch.liveAnnouncementEnabled = input.liveAnnouncementEnabled;
    if (typeof input.liveAnnouncementText === 'string') {
      patch.liveAnnouncementText = sanitizePlainText(input.liveAnnouncementText, 240, false);
    }
    if (input.featureFlags && typeof input.featureFlags === 'object') {
      const merged = { ...before.featureFlags };
      for (const [k, v] of Object.entries(input.featureFlags as Record<string, unknown>)) {
        if (k in merged && typeof v === 'boolean') {
          (merged as Record<string, boolean>)[k] = v;
        }
      }
      patch.featureFlags = merged;
    }
    if (typeof input.feedbackOpen === 'boolean') patch.feedbackOpen = input.feedbackOpen;
    if (typeof input.feedbackPublicResults === 'boolean') patch.feedbackPublicResults = input.feedbackPublicResults;
    if (typeof input.feedbackMinVotes === 'number' && Number.isInteger(input.feedbackMinVotes) && input.feedbackMinVotes >= 1) {
      patch.feedbackMinVotes = input.feedbackMinVotes;
    }
    if (
      typeof input.feedbackPositiveThreshold === 'number' &&
      input.feedbackPositiveThreshold >= 0 &&
      input.feedbackPositiveThreshold <= 100
    ) {
      patch.feedbackPositiveThreshold = input.feedbackPositiveThreshold;
    }
    if (
      typeof input.feedbackNegativeThreshold === 'number' &&
      input.feedbackNegativeThreshold >= 0 &&
      input.feedbackNegativeThreshold <= 100
    ) {
      patch.feedbackNegativeThreshold = input.feedbackNegativeThreshold;
    }
    if (input.decisionNote !== undefined) {
      patch.decisionNote = input.decisionNote === null ? null : sanitizePlainText(input.decisionNote, 500, true);
    }
    if (input.delayReason !== undefined) {
      patch.delayReason = input.delayReason === null ? null : sanitizePlainText(input.delayReason, 500, true);
    }

    const after = await this.repo.updateReleaseConfig(patch, actor.uid);
    const reason = sanitizePlainText(reasonRaw || 'Admin release configuration update', 500, true);

    await this.repo.addAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'UPDATE_RELEASE_CONFIG',
      targetType: 'release_config',
      targetId: '1',
      reason,
      beforeState: {
        releaseState: before.releaseState,
        launchApproved: before.launchApproved,
        scheduledLaunchAt: before.scheduledLaunchAt,
        socialEnabled: before.socialEnabled,
        maintenanceMode: before.maintenanceMode
      },
      afterState: {
        releaseState: after.releaseState,
        launchApproved: after.launchApproved,
        scheduledLaunchAt: after.scheduledLaunchAt,
        socialEnabled: after.socialEnabled,
        maintenanceMode: after.maintenanceMode
      }
    });

    return { config: after, effectiveState: evaluateEffectiveLaunchState(after, this.nowMs()) };
  }

  async upsertBetaTesterAdmin(actor: SocialActor, input: Record<string, unknown>) {
    await this.requireAdmin(actor);
    const userId = sanitizePlainText(input.userId, 128, false);
    const role = input.role === 'moderator' || input.role === 'admin' ? input.role : 'tester';
    const status = input.status === 'invited' || input.status === 'revoked' ? input.status : 'active';
    const notes = input.notes ? sanitizePlainText(input.notes, 300, true) : null;
    if (!userId) throw new SocialError(400, 'INVALID_USER', 'User ID is required.');

    const saved = await this.repo.upsertBetaTester({ userId, role, status, notes, grantedBy: actor.uid });
    await this.repo.addAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'UPSERT_BETA_TESTER',
      targetType: 'beta_tester',
      targetId: userId,
      reason: notes || `Set ${role}/${status}`,
      beforeState: null,
      afterState: { role, status }
    });
    return saved;
  }

  async runStoryCleanupAdmin(actor: SocialActor) {
    await this.requireAdmin(actor);
    const result = await this.repo.cleanupExpiredStoriesAndSignals(this.nowIso());
    await this.repo.addAuditLog({
      actorId: actor.uid,
      actorEmail: actor.email,
      action: 'CLEANUP_EXPIRED_ARTIFACTS',
      targetType: 'stories',
      targetId: null,
      reason: 'Scheduled/manual cleanup of expired Stories and old WebRTC signals',
      beforeState: null,
      afterState: result
    });
    return result;
  }

  async listAuditLogsAdmin(actor: SocialActor): Promise<SocialAuditLog[]> {
    await this.requireAdmin(actor);
    return this.repo.listAuditLogs(100);
  }
}
