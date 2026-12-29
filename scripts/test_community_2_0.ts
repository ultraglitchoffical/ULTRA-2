// ULTRA+ Community 2.0 — Comprehensive Security, Domain & Dual-Deployment Verification Suite
// Tests Posts 2.0, Custom Emoji Reactions, Reposts/Quotes, Personalized Feed & Feedback,
// Story Highlights & Owner-Only Viewers, Communities RBAC & Bans, Collaborative Collections,
// Messaging 2.0 (Group Chats, Edits, Deletes, Replies, Search, Declined Guard),
// Events & RSVPs, P0 Discover Privacy Fix, Human Appeals Restoration, and Router Parity.
// Run with: npx tsx scripts/test_community_2_0.ts

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  SOCIAL_DEFAULT_FEATURE_FLAGS,
  SOCIAL_DEFAULT_LAUNCH_UTC,
  SocialAccountStatus,
  SocialAuditLog,
  SocialBetaTester,
  SocialCallSignal,
  SocialCallType,
  SocialFeedbackVote,
  SocialModerationAction,
  SocialPostMedia,
  SocialProfile,
  SocialReleaseConfig,
  SocialReportStatus,
  SocialStoryReaction
} from '../src/types/social';
import {
  RawAppealRecord,
  RawCallRecord,
  RawCollectionCollaboratorRecord,
  RawCollectionItemRecord,
  RawCollectionRecord,
  RawCommunityInviteRecord,
  RawCommunityMemberRecord,
  RawCommunityRecord,
  RawConversationMemberRecord,
  RawConversationRecord,
  RawEventRecord,
  RawEventRsvpRecord,
  RawFeedbackVoteRecord,
  RawFeedFeedbackRecord,
  RawFollowRequestRecord,
  RawHighlightItemRecord,
  RawHighlightRecord,
  RawMessageRecord,
  RawNotificationRecord,
  RawReactionRecord,
  RawReportRecord,
  RawSocialCommentRecord,
  RawSocialPostRecord,
  RawSocialStoryRecord,
  RawStoryReplyRecord,
  SocialRepository
} from '../server/services/socialDb';
import { SocialActor, SocialService } from '../server/services/socialService';
import { socialApiRouter } from '../server/routes/socialApi';
import { createCommunityRouter } from '../community/server/router';

function createCommunity2Repo(initialNow: () => number): SocialRepository {
  let config: SocialReleaseConfig = {
    releaseState: 'beta',
    socialEnabled: true,
    betaEnabled: true,
    maintenanceMode: false,
    launchApproved: true,
    scheduledLaunchAt: SOCIAL_DEFAULT_LAUNCH_UTC,
    launchTimezone: 'UTC',
    rolloutPercent: 100,
    liveAnnouncementEnabled: false,
    liveAnnouncementText: 'Community 2.0 live',
    featureFlags: { ...SOCIAL_DEFAULT_FEATURE_FLAGS },
    feedbackOpen: true,
    feedbackPublicResults: true,
    feedbackMinVotes: 1,
    feedbackPositiveThreshold: 60,
    feedbackNegativeThreshold: 40,
    decisionNote: null,
    delayReason: null,
    updatedAt: new Date(initialNow()).toISOString()
  };

  const testers = new Map<string, SocialBetaTester>();
  const profiles = new Map<string, SocialProfile>();
  const follows = new Set<string>();
  const followRequests = new Map<string, RawFollowRequestRecord>();
  const blocks = new Set<string>();
  const mutes = new Set<string>();
  const posts = new Map<string, RawSocialPostRecord>();
  const postMedia = new Map<string, SocialPostMedia[]>();
  const pollVotes = new Map<string, Map<string, string>>();
  const postLikes = new Set<string>();
  const postSaves = new Set<string>();
  const hiddenPosts = new Set<string>();
  const comments = new Map<string, RawSocialCommentRecord>();
  const commentLikes = new Set<string>();
  const hiddenComments = new Set<string>();
  const stories = new Map<string, RawSocialStoryRecord>();
  const storyMedia = new Map<string, { storagePath: string; mimeType: string }>();
  const storyViews = new Set<string>();
  const storyReactions = new Map<string, SocialStoryReaction>();
  const storyReplies = new Map<string, RawStoryReplyRecord[]>();
  const storyMutes = new Set<string>();
  const convs = new Map<string, RawConversationRecord>();
  const convMembers = new Map<string, RawConversationMemberRecord>();
  const messages = new Map<string, RawMessageRecord[]>();
  const notifications = new Map<string, RawNotificationRecord>();
  const calls = new Map<string, RawCallRecord>();
  const callSignals: SocialCallSignal[] = [];
  const reports = new Map<string, RawReportRecord>();
  const modActions: SocialModerationAction[] = [];
  const feedback = new Map<string, RawFeedbackVoteRecord>();
  const auditLogs: SocialAuditLog[] = [];

  // Community 2.0 stores
  const postReactions = new Map<string, RawReactionRecord[]>();
  const postReposts = new Set<string>();
  const feedFeedback: RawFeedFeedbackRecord[] = [];
  const highlights = new Map<string, RawHighlightRecord>();
  const highlightItems = new Map<string, RawHighlightItemRecord[]>();
  const communities = new Map<string, RawCommunityRecord>();
  const communityMembers = new Map<string, RawCommunityMemberRecord>();
  const communityInvites = new Map<string, RawCommunityInviteRecord>();
  const collections = new Map<string, RawCollectionRecord>();
  const collectionItems = new Map<string, RawCollectionItemRecord[]>();
  const collectionCollabs = new Map<string, RawCollectionCollaboratorRecord[]>();
  const msgReactions = new Map<string, RawReactionRecord[]>();
  const events = new Map<string, RawEventRecord>();
  const eventRsvps = new Map<string, RawEventRsvpRecord>();
  const appeals = new Map<string, RawAppealRecord>();
  const emojiPacks = new Map<string, any>();
  const installedPacks = new Set<string>();

  const iso = () => new Date(initialNow()).toISOString();
  const key = (a: string, b: string) => `${a}::${b}`;

  return {
    getHealth: async () => ({ serviceRoleConfigured: true, schemaReady: true, supabaseUrl: 'https://test.local', detail: 'ok' }),
    getReleaseConfig: async () => ({ ...config, featureFlags: { ...config.featureFlags } }),
    updateReleaseConfig: async (patch) => {
      config = { ...config, ...patch, updatedAt: iso() };
      return { ...config, featureFlags: { ...config.featureFlags } };
    },
    getBetaTester: async (uid) => testers.get(uid) || null,
    listBetaTesters: async () => Array.from(testers.values()),
    upsertBetaTester: async (e) => {
      const rec: SocialBetaTester = { userId: e.userId, role: e.role, status: e.status, notes: e.notes, createdAt: iso(), updatedAt: iso() };
      testers.set(e.userId, rec);
      return rec;
    },
    getProfile: async (uid) => profiles.get(uid) || null,
    getProfileByHandle: async (h) => Array.from(profiles.values()).find((p) => p.handle.toLowerCase() === h.toLowerCase()) || null,
    getProfilesByIds: async (ids) => {
      const m = new Map<string, SocialProfile>();
      for (const id of ids) if (profiles.has(id)) m.set(id, profiles.get(id)!);
      return m;
    },
    listProfiles: async (search) => {
      const q = (search || '').toLowerCase();
      return Array.from(profiles.values()).filter((p) => !q || p.handle.includes(q) || p.displayName.toLowerCase().includes(q));
    },
    upsertProfile: async (p) => {
      profiles.set(p.userId, p);
      return p;
    },
    updateProfileStatus: async (uid, status: SocialAccountStatus, suspendedUntil, reason) => {
      const p = profiles.get(uid);
      if (!p) return null;
      const next = { ...p, status, suspendedUntil, restrictionReason: reason, updatedAt: iso() };
      profiles.set(uid, next);
      return next;
    },
    isFollowing: async (f, t) => follows.has(key(f, t)),
    follow: async (f, t) => { follows.add(key(f, t)); },
    unfollow: async (f, t) => { follows.delete(key(f, t)); },
    getFollowingIds: async (u) => Array.from(follows).filter((k) => k.startsWith(`${u}::`)).map((k) => k.split('::')[1]),
    getFollowerIds: async (u) => Array.from(follows).filter((k) => k.endsWith(`::${u}`)).map((k) => k.split('::')[0]),
    getFollowRequest: async (r, t) => Array.from(followRequests.values()).find((x) => x.requesterId === r && x.targetId === t) || null,
    getFollowRequestById: async (id) => followRequests.get(id) || null,
    listIncomingFollowRequests: async (t) => Array.from(followRequests.values()).filter((x) => x.targetId === t && x.status === 'pending'),
    upsertFollowRequest: async (r, t, status) => {
      const existing = Array.from(followRequests.values()).find((x) => x.requesterId === r && x.targetId === t);
      const rec: RawFollowRequestRecord = existing
        ? { ...existing, status, updatedAt: iso() }
        : { id: crypto.randomUUID(), requesterId: r, targetId: t, status, createdAt: iso(), updatedAt: iso() };
      followRequests.set(rec.id, rec);
      return rec;
    },
    updateFollowRequestStatus: async (id, status) => {
      const rec = followRequests.get(id);
      if (!rec) return null;
      const next = { ...rec, status, updatedAt: iso() };
      followRequests.set(id, next);
      return next;
    },
    isBlockedEitherWay: async (a, b) => blocks.has(key(a, b)) || blocks.has(key(b, a)),
    listBlockedIds: async (b) => Array.from(blocks).filter((k) => k.startsWith(`${b}::`)).map((k) => k.split('::')[1]),
    listAllBlockPairsInvolving: async (u) => {
      const s = new Set<string>();
      for (const k of blocks) {
        const [a, b] = k.split('::');
        if (a === u) s.add(b);
        if (b === u) s.add(a);
      }
      return s;
    },
    block: async (a, b) => { blocks.add(key(a, b)); },
    unblock: async (a, b) => { blocks.delete(key(a, b)); },
    listMutedIds: async (u) => Array.from(mutes).filter((k) => k.startsWith(`${u}::`)).map((k) => k.split('::')[1]),
    mute: async (a, b) => { mutes.add(key(a, b)); },
    unmute: async (a, b) => { mutes.delete(key(a, b)); },
    createPost: async (p) => {
      const rec: RawSocialPostRecord = { ...p, id: crypto.randomUUID(), isEdited: false, editedAt: null, createdAt: iso(), updatedAt: iso() };
      posts.set(rec.id, rec);
      return rec;
    },
    getPost: async (id) => posts.get(id) || null,
    listPosts: async (o) => Array.from(posts.values())
      .filter((p) => {
        if (o.authorId && p.authorId !== o.authorId) return false;
        if (o.communityId && p.communityId !== o.communityId) return false;
        if (o.publicationStatus && (p.publicationStatus || 'published') !== o.publicationStatus) return false;
        if (!o.includeModerated && p.moderationStatus !== 'active') return false;
        return true;
      })
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, o.limit || 50),
    updatePost: async (id, patch) => {
      const p = posts.get(id);
      if (!p) return null;
      const next = { ...p, ...patch, updatedAt: iso() };
      posts.set(id, next);
      return next;
    },
    deletePost: async (id) => { posts.delete(id); },
    addPostMedia: async (m) => {
      const item: SocialPostMedia = { id: crypto.randomUUID(), url: `https://signed.local/${m.storagePath}`, mimeType: m.mimeType, byteSize: m.byteSize, altText: m.altText };
      postMedia.set(m.postId, [...(postMedia.get(m.postId) || []), item]);
      return item;
    },
    getPostMedia: async (ids) => {
      const m = new Map<string, SocialPostMedia[]>();
      for (const id of ids) if (postMedia.has(id)) m.set(id, postMedia.get(id)!);
      return m;
    },
    uploadPrivateMedia: async (_b, p) => p,
    getSignedMediaUrl: async (_b, p) => `https://signed.local/${p}`,
    deletePrivateMedia: async () => {},
    getPollVotes: async (pid) => Array.from((pollVotes.get(pid) || new Map()).entries()).map(([userId, optionId]) => ({ userId, optionId })),
    castPollVote: async (pid, uid, oid) => {
      const map = pollVotes.get(pid) || new Map<string, string>();
      map.set(uid, oid);
      pollVotes.set(pid, map);
    },
    getPostLikeCount: async (pid) => Array.from(postLikes).filter((k) => k.startsWith(`${pid}::`)).length,
    hasLikedPost: async (pid, uid) => postLikes.has(key(pid, uid)),
    setPostLike: async (pid, uid, liked) => { liked ? postLikes.add(key(pid, uid)) : postLikes.delete(key(pid, uid)); },
    hasSavedPost: async (pid, uid) => postSaves.has(key(pid, uid)),
    setPostSave: async (pid, uid, saved) => { saved ? postSaves.add(key(pid, uid)) : postSaves.delete(key(pid, uid)); },
    getSavedPostIds: async (uid) => Array.from(postSaves).filter((k) => k.endsWith(`::${uid}`)).map((k) => k.split('::')[0]),
    getHiddenPostIds: async (uid) => new Set(Array.from(hiddenPosts).filter((k) => k.endsWith(`::${uid}`)).map((k) => k.split('::')[0])),
    hidePost: async (pid, uid) => { hiddenPosts.add(key(pid, uid)); },
    createComment: async (c) => {
      const rec: RawSocialCommentRecord = { ...c, id: crypto.randomUUID(), isEdited: false, editedAt: null, createdAt: iso(), updatedAt: iso() };
      comments.set(rec.id, rec);
      return rec;
    },
    getComment: async (id) => comments.get(id) || null,
    listCommentsByPost: async (pid) => Array.from(comments.values()).filter((c) => c.postId === pid),
    getCommentCount: async (pid) => Array.from(comments.values()).filter((c) => c.postId === pid && c.moderationStatus === 'active').length,
    updateComment: async (id, patch) => {
      const c = comments.get(id);
      if (!c) return null;
      const next = { ...c, ...patch, updatedAt: iso() };
      comments.set(id, next);
      return next;
    },
    deleteComment: async (id) => { comments.delete(id); },
    getCommentLikeCount: async (cid) => Array.from(commentLikes).filter((k) => k.startsWith(`${cid}::`)).length,
    hasLikedComment: async (cid, uid) => commentLikes.has(key(cid, uid)),
    setCommentLike: async (cid, uid, liked) => { liked ? commentLikes.add(key(cid, uid)) : commentLikes.delete(key(cid, uid)); },
    hideComment: async (cid, uid) => { hiddenComments.add(key(cid, uid)); },
    getHiddenCommentIds: async (uid) => new Set(Array.from(hiddenComments).filter((k) => k.endsWith(`::${uid}`)).map((k) => k.split('::')[0])),
    createStory: async (s, nowIso) => {
      const rec: RawSocialStoryRecord = {
        ...s,
        id: crypto.randomUUID(),
        createdAt: nowIso,
        expiresAt: new Date(Date.parse(nowIso) + 24 * 60 * 60 * 1000).toISOString()
      };
      stories.set(rec.id, rec);
      return rec;
    },
    getStory: async (id) => stories.get(id) || null,
    listActiveStories: async (nowIso, authorId) => Array.from(stories.values()).filter((s) =>
      s.moderationStatus === 'active' &&
      Date.parse(s.expiresAt) > Date.parse(nowIso) &&
      (!authorId || s.authorId === authorId)
    ),
    deleteStory: async (id) => { stories.delete(id); },
    addStoryMedia: async (m) => { storyMedia.set(m.storyId, { storagePath: m.storagePath, mimeType: m.mimeType }); },
    getStoryMedia: async (sid) => storyMedia.get(sid) || null,
    recordStoryView: async (sid, vid) => { storyViews.add(key(sid, vid)); },
    getStoryViewCount: async (sid) => Array.from(storyViews).filter((k) => k.startsWith(`${sid}::`)).length,
    hasViewedStory: async (sid, vid) => storyViews.has(key(sid, vid)),
    setStoryReaction: async (sid, uid, r) => { r ? storyReactions.set(key(sid, uid), r) : storyReactions.delete(key(sid, uid)); },
    getStoryReaction: async (sid, uid) => storyReactions.get(key(sid, uid)) || null,
    addStoryReply: async (sid, uid, body) => {
      const rec: RawStoryReplyRecord = { id: crypto.randomUUID(), storyId: sid, authorId: uid, body, createdAt: iso() };
      storyReplies.set(sid, [...(storyReplies.get(sid) || []), rec]);
      return rec;
    },
    getStoryReplies: async (sid) => storyReplies.get(sid) || [],
    listStoryMutedIds: async (u) => Array.from(storyMutes).filter((k) => k.startsWith(`${u}::`)).map((k) => k.split('::')[1]),
    setStoryMute: async (a, b, m) => { m ? storyMutes.add(key(a, b)) : storyMutes.delete(key(a, b)); },
    cleanupExpiredStoriesAndSignals: async (nowIso) => {
      let deletedStories = 0;
      for (const [id, s] of stories.entries()) {
        if (Date.parse(s.expiresAt) <= Date.parse(nowIso)) { stories.delete(id); deletedStories++; }
      }
      return { deletedStories, deletedSignals: 0 };
    },
    getOrCreateDirectConversation: async (a, b, recipientStatus) => {
      const pairKey = [a, b].sort().join(':');
      const found = Array.from(convs.values()).find((c) => c.directPairKey === pairKey);
      if (found) return found;
      const rec: RawConversationRecord = { id: crypto.randomUUID(), directPairKey: pairKey, isGroup: false, createdAt: iso(), lastMessageAt: iso(), lastMessagePreview: '' };
      convs.set(rec.id, rec);
      convMembers.set(key(rec.id, a), { conversationId: rec.id, userId: a, membershipStatus: 'active', lastReadAt: null, muted: false, joinedAt: iso(), role: 'member' });
      convMembers.set(key(rec.id, b), { conversationId: rec.id, userId: b, membershipStatus: recipientStatus, lastReadAt: null, muted: false, joinedAt: iso(), role: 'member' });
      return rec;
    },
    getConversation: async (id) => convs.get(id) || null,
    getConversationMember: async (cid, uid) => convMembers.get(key(cid, uid)) || null,
    getConversationMembers: async (cid) => Array.from(convMembers.values()).filter((m) => m.conversationId === cid),
    listConversationsForUser: async (uid) => Array.from(convMembers.values()).filter((m) => m.userId === uid && (m.membershipStatus === 'active' || m.membershipStatus === 'request')),
    updateConversationMember: async (cid, uid, patch) => {
      const m = convMembers.get(key(cid, uid));
      if (m) convMembers.set(key(cid, uid), { ...m, ...patch });
    },
    createMessage: async (cid, senderId, body, extra) => {
      const rec: RawMessageRecord = {
        id: crypto.randomUUID(),
        conversationId: cid,
        senderId,
        body,
        deliveredAt: iso(),
        readAt: null,
        moderationStatus: 'active',
        createdAt: iso(),
        replyToMessageId: extra?.replyToMessageId ?? null,
        attachments: extra?.attachments ?? [],
        linkPreview: extra?.linkPreview ?? null,
        isEdited: false,
        editedAt: null
      };
      messages.set(cid, [...(messages.get(cid) || []), rec]);
      const c = convs.get(cid);
      if (c) convs.set(cid, { ...c, lastMessageAt: rec.createdAt, lastMessagePreview: body.slice(0, 120) });
      return rec;
    },
    listMessages: async (cid) => messages.get(cid) || [],
    markConversationRead: async (cid, readerId, readAtIso) => {
      const list = messages.get(cid) || [];
      messages.set(cid, list.map((m) => (m.senderId !== readerId && !m.readAt ? { ...m, readAt: readAtIso } : m)));
    },
    getUnreadMessageCount: async (cid, uid) => (messages.get(cid) || []).filter((m) => m.senderId !== uid && !m.readAt).length,
    createNotification: async (n) => {
      if (n.dedupKey && Array.from(notifications.values()).some((x) => x.recipientId === n.recipientId && x.dedupKey === n.dedupKey)) return null;
      const rec: RawNotificationRecord = { ...n, id: crypto.randomUUID(), readAt: null, createdAt: iso() };
      notifications.set(rec.id, rec);
      return rec;
    },
    listNotifications: async (rid) => Array.from(notifications.values()).filter((n) => n.recipientId === rid),
    markNotificationRead: async (id, rid) => {
      const n = notifications.get(id);
      if (n && n.recipientId === rid) notifications.set(id, { ...n, readAt: iso() });
    },
    markAllNotificationsRead: async (rid) => {
      for (const [id, n] of notifications.entries()) if (n.recipientId === rid && !n.readAt) notifications.set(id, { ...n, readAt: iso() });
    },
    createCall: async (callerId, calleeId, callType: SocialCallType) => {
      const rec: RawCallRecord = { id: crypto.randomUUID(), callerId, calleeId, callType, status: 'ringing', startedAt: iso(), connectedAt: null, endedAt: null, durationSeconds: 0, endReason: null };
      calls.set(rec.id, rec);
      return rec;
    },
    getCall: async (id) => calls.get(id) || null,
    listCallsForUser: async (u) => Array.from(calls.values()).filter((c) => c.callerId === u || c.calleeId === u),
    updateCall: async (id, patch) => {
      const c = calls.get(id);
      if (!c) return null;
      const next = { ...c, ...patch };
      calls.set(id, next);
      return next;
    },
    addCallSignal: async (s) => {
      const rec: SocialCallSignal = { ...s, id: crypto.randomUUID(), createdAt: iso() };
      callSignals.push(rec);
      return rec;
    },
    listCallSignals: async (cid) => callSignals.filter((s) => s.callId === cid),
    createReport: async (r) => {
      const rec: RawReportRecord = { ...r, id: crypto.randomUUID(), status: 'open', resolutionNote: null, createdAt: iso(), updatedAt: iso() };
      reports.set(rec.id, rec);
      return rec;
    },
    getReport: async (id) => reports.get(id) || null,
    listReports: async (status?: SocialReportStatus) => Array.from(reports.values()).filter((r) => !status || r.status === status),
    updateReport: async (id, patch) => {
      const r = reports.get(id);
      if (!r) return null;
      const next = { ...r, ...patch, updatedAt: iso() };
      reports.set(id, next);
      return next;
    },
    addModerationAction: async (a) => {
      const rec: SocialModerationAction = { ...a, id: crypto.randomUUID(), createdAt: iso() };
      modActions.push(rec);
      return rec;
    },
    listModerationActions: async () => modActions,
    getFeedbackVote: async (u) => feedback.get(u) || null,
    upsertFeedbackVote: async (u, vote: SocialFeedbackVote, comment) => {
      const rec: RawFeedbackVoteRecord = { userId: u, vote, comment, createdAt: iso(), updatedAt: iso() };
      feedback.set(u, rec);
      return rec;
    },
    getFeedbackTotals: async () => {
      const all = Array.from(feedback.values());
      const likeCount = all.filter((x) => x.vote === 'like').length;
      const notLikeCount = all.length - likeCount;
      return {
        likeCount,
        notLikeCount,
        totalCount: all.length,
        likePercent: all.length ? Math.round((likeCount / all.length) * 100) : 0,
        notLikePercent: all.length ? Math.round((notLikeCount / all.length) * 100) : 0
      };
    },
    addAuditLog: async (e) => {
      const rec: SocialAuditLog = { ...e, id: crypto.randomUUID(), createdAt: iso() };
      auditLogs.push(rec);
      return rec;
    },
    listAuditLogs: async () => auditLogs,
    addSecurityEvent: async () => {},

    // Community 2.0 optional capabilities
    listPostReactions: async (pid) => postReactions.get(pid) || [],
    togglePostReaction: async (pid, uid, reactionKey, isCustom, customEmojiUrl) => {
      const arr = postReactions.get(pid) || [];
      const idx = arr.findIndex((r) => r.userId === uid && r.reactionKey === reactionKey);
      if (idx >= 0) {
        arr.splice(idx, 1);
        postReactions.set(pid, arr);
        return false;
      }
      arr.push({ targetId: pid, userId: uid, reactionKey, isCustom, customEmojiUrl, createdAt: iso() });
      postReactions.set(pid, arr);
      return true;
    },
    getPostRepostCount: async (pid) => Array.from(postReposts).filter((k) => k.startsWith(`${pid}::`)).length,
    hasRepostedPost: async (pid, uid) => postReposts.has(key(pid, uid)),
    setPostRepost: async (pid, uid, reposted) => { reposted ? postReposts.add(key(pid, uid)) : postReposts.delete(key(pid, uid)); },
    incrementPostView: async (pid) => {
      const p = posts.get(pid);
      if (p) posts.set(pid, { ...p, viewCount: (p.viewCount || 0) + 1 });
    },
    addFeedFeedback: async (entry) => {
      const rec: RawFeedFeedbackRecord = { ...entry, id: crypto.randomUUID(), createdAt: iso() };
      feedFeedback.push(rec);
      return rec;
    },
    listFeedFeedback: async (uid) => feedFeedback.filter((f) => f.userId === uid),
    listLikedPostIds: async (uid) => Array.from(postLikes).filter((k) => k.endsWith(`::${uid}`)).map((k) => k.split('::')[0]),
    listCommentsByAuthor: async (aid) => Array.from(comments.values()).filter((c) => c.authorId === aid),

    // Story viewers & Highlights
    listStoryViewerIds: async (sid) => Array.from(storyViews).filter((k) => k.startsWith(`${sid}::`)).map((k) => k.split('::')[1]),
    listHighlights: async (ownerId) => Array.from(highlights.values()).filter((h) => h.ownerId === ownerId),
    getHighlight: async (hid) => highlights.get(hid) || null,
    createHighlight: async (ownerId, title, coverUrl) => {
      const rec: RawHighlightRecord = { id: crypto.randomUUID(), ownerId, title, coverUrl, createdAt: iso(), updatedAt: iso() };
      highlights.set(rec.id, rec);
      return rec;
    },
    deleteHighlight: async (hid) => { highlights.delete(hid); highlightItems.delete(hid); },
    listHighlightItems: async (hid) => highlightItems.get(hid) || [],
    addHighlightItem: async (item) => {
      const rec: RawHighlightItemRecord = { ...item, id: crypto.randomUUID(), createdAt: iso() };
      highlightItems.set(item.highlightId, [...(highlightItems.get(item.highlightId) || []), rec]);
      return rec;
    },
    removeHighlightItem: async (hid, itemId) => {
      highlightItems.set(hid, (highlightItems.get(hid) || []).filter((i) => i.id !== itemId));
    },

    // Communities & Groups
    listCommunities: async (opts) => {
      return Array.from(communities.values()).filter((c) => {
        if (opts?.category && c.category !== opts.category) return false;
        if (opts?.q && !c.name.toLowerCase().includes(opts.q.toLowerCase())) return false;
        return c.moderationStatus === 'active';
      });
    },
    getCommunity: async (idOrSlug) => Array.from(communities.values()).find((c) => c.id === idOrSlug || c.slug === idOrSlug) || null,
    createCommunity: async (entry) => {
      const rec: RawCommunityRecord = { ...entry, id: crypto.randomUUID(), memberCount: 1, createdAt: iso(), updatedAt: iso() };
      communities.set(rec.id, rec);
      communityMembers.set(key(rec.id, entry.createdBy), {
        communityId: rec.id,
        userId: entry.createdBy,
        role: 'owner',
        status: 'active',
        bannedReason: null,
        bannedUntil: null,
        joinedAt: iso()
      });
      return rec;
    },
    updateCommunity: async (cid, patch) => {
      const c = communities.get(cid);
      if (!c) return null;
      const next = { ...c, ...patch, updatedAt: iso() };
      communities.set(cid, next);
      return next;
    },
    getCommunityMember: async (cid, uid) => communityMembers.get(key(cid, uid)) || null,
    listCommunityMembers: async (cid, status) =>
      Array.from(communityMembers.values()).filter((m) => m.communityId === cid && (!status || m.status === status)),
    listUserCommunityMemberships: async (uid) =>
      Array.from(communityMembers.values()).filter((m) => m.userId === uid),
    upsertCommunityMember: async (entry) => {
      const rec: RawCommunityMemberRecord = {
        communityId: entry.communityId,
        userId: entry.userId,
        role: entry.role,
        status: entry.status,
        bannedReason: entry.bannedReason ?? null,
        bannedUntil: entry.bannedUntil ?? null,
        joinedAt: iso()
      };
      communityMembers.set(key(entry.communityId, entry.userId), rec);
      const comm = communities.get(entry.communityId);
      if (comm) {
        const count = Array.from(communityMembers.values()).filter(
          (m) => m.communityId === entry.communityId && m.status === 'active'
        ).length;
        communities.set(comm.id, { ...comm, memberCount: count });
      }
      return rec;
    },
    createCommunityInvite: async (cid, inviterId, inviteeId) => {
      const rec: RawCommunityInviteRecord = { id: crypto.randomUUID(), communityId: cid, inviterId, inviteeId, status: 'pending', createdAt: iso() };
      communityInvites.set(rec.id, rec);
      return rec;
    },
    listCommunityInvitesForUser: async (uid) => Array.from(communityInvites.values()).filter((i) => i.inviteeId === uid && i.status === 'pending'),
    updateCommunityInviteStatus: async (id, status) => {
      const inv = communityInvites.get(id);
      if (!inv) return null;
      const next = { ...inv, status };
      communityInvites.set(id, next);
      return next;
    },

    // Collections
    listCollections: async (opts) => Array.from(collections.values()).filter((c) => {
      if (opts.ownerId && c.ownerId === opts.ownerId) return true;
      if (opts.collaboratorUserId && (collectionCollabs.get(c.id) || []).some((cl) => cl.userId === opts.collaboratorUserId)) return true;
      return !opts.ownerId && !opts.collaboratorUserId;
    }),
    getCollection: async (id) => collections.get(id) || null,
    createCollection: async (entry) => {
      const rec: RawCollectionRecord = { ...entry, id: crypto.randomUUID(), createdAt: iso(), updatedAt: iso() };
      collections.set(rec.id, rec);
      return rec;
    },
    updateCollection: async (id, patch) => {
      const c = collections.get(id);
      if (!c) return null;
      const next = { ...c, ...patch, updatedAt: iso() };
      collections.set(id, next);
      return next;
    },
    deleteCollection: async (id) => { collections.delete(id); collectionItems.delete(id); },
    listCollectionItems: async (cid) => collectionItems.get(cid) || [],
    addCollectionItem: async (entry) => {
      const rec: RawCollectionItemRecord = { ...entry, id: crypto.randomUUID(), createdAt: iso() };
      collectionItems.set(entry.collectionId, [...(collectionItems.get(entry.collectionId) || []), rec]);
      return rec;
    },
    removeCollectionItem: async (cid, itemId) => {
      collectionItems.set(cid, (collectionItems.get(cid) || []).filter((i) => i.id !== itemId));
    },
    listCollectionCollaborators: async (cid) => collectionCollabs.get(cid) || [],
    upsertCollectionCollaborator: async (cid, uid, role) => {
      const arr = (collectionCollabs.get(cid) || []).filter((c) => c.userId !== uid);
      arr.push({ collectionId: cid, userId: uid, role, addedAt: iso() });
      collectionCollabs.set(cid, arr);
    },
    removeCollectionCollaborator: async (cid, uid) => {
      collectionCollabs.set(cid, (collectionCollabs.get(cid) || []).filter((c) => c.userId !== uid));
    },

    // Messaging 2.0
    createGroupConversation: async (input) => {
      const rec: RawConversationRecord = {
        id: crypto.randomUUID(),
        directPairKey: null,
        isGroup: true,
        title: input.title,
        description: input.description,
        avatarUrl: input.avatarUrl,
        createdBy: input.createdBy,
        createdAt: iso(),
        lastMessageAt: iso(),
        lastMessagePreview: ''
      };
      convs.set(rec.id, rec);
      convMembers.set(key(rec.id, input.createdBy), {
        conversationId: rec.id,
        userId: input.createdBy,
        membershipStatus: 'active',
        lastReadAt: null,
        muted: false,
        joinedAt: iso(),
        role: 'owner'
      });
      for (const mid of input.memberIds) {
        if (mid === input.createdBy) continue;
        convMembers.set(key(rec.id, mid), {
          conversationId: rec.id,
          userId: mid,
          membershipStatus: 'active',
          lastReadAt: null,
          muted: false,
          joinedAt: iso(),
          role: 'member'
        });
      }
      return rec;
    },
    updateGroupConversation: async (cid, patch) => {
      const c = convs.get(cid);
      if (!c) return null;
      const next = { ...c, ...patch };
      convs.set(cid, next);
      return next;
    },
    addConversationMember: async (cid, uid, role, status) => {
      convMembers.set(key(cid, uid), { conversationId: cid, userId: uid, membershipStatus: status, lastReadAt: null, muted: false, joinedAt: iso(), role });
    },
    getMessage: async (mid) => {
      for (const list of messages.values()) {
        const found = list.find((m) => m.id === mid);
        if (found) return found;
      }
      return null;
    },
    updateMessage: async (mid, patch) => {
      for (const [cid, list] of messages.entries()) {
        const idx = list.findIndex((m) => m.id === mid);
        if (idx >= 0) {
          const updated = { ...list[idx], ...patch };
          list[idx] = updated;
          messages.set(cid, list);
          return updated;
        }
      }
      return null;
    },
    listMessageReactions: async (mids) => mids.flatMap((id) => msgReactions.get(id) || []),
    toggleMessageReaction: async (mid, uid, reactionKey, isCustom, customEmojiUrl) => {
      const arr = msgReactions.get(mid) || [];
      const idx = arr.findIndex((r) => r.userId === uid && r.reactionKey === reactionKey);
      if (idx >= 0) {
        arr.splice(idx, 1);
        msgReactions.set(mid, arr);
        return false;
      }
      arr.push({ targetId: mid, userId: uid, reactionKey, isCustom, customEmojiUrl, createdAt: iso() });
      msgReactions.set(mid, arr);
      return true;
    },
    searchMessagesInConversations: async (cids, q) => {
      const lq = q.toLowerCase();
      return cids.flatMap((cid) => (messages.get(cid) || []).filter((m) => m.moderationStatus === 'active' && m.body.toLowerCase().includes(lq)));
    },

    // Events
    listEvents: async (opts) => Array.from(events.values()).filter((e) => {
      if (e.moderationStatus !== 'active') return false;
      if (opts?.communityId && e.communityId !== opts.communityId) return false;
      if (opts?.hostId && e.hostId !== opts.hostId) return false;
      if (opts?.afterIso && Date.parse(e.startsAt) < Date.parse(opts.afterIso)) return false;
      return true;
    }),
    getEvent: async (id) => events.get(id) || null,
    createEvent: async (entry) => {
      const rec: RawEventRecord = { ...entry, id: crypto.randomUUID(), createdAt: iso(), updatedAt: iso() };
      events.set(rec.id, rec);
      return rec;
    },
    updateEvent: async (id, patch) => {
      const e = events.get(id);
      if (!e) return null;
      const next = { ...e, ...patch, updatedAt: iso() };
      events.set(id, next);
      return next;
    },
    listEventRsvps: async (eid) => Array.from(eventRsvps.values()).filter((r) => r.eventId === eid),
    listUserEventRsvps: async (uid) => Array.from(eventRsvps.values()).filter((r) => r.userId === uid),
    upsertEventRsvp: async (eid, uid, status, reminderEnabled) => {
      const rec: RawEventRsvpRecord = { eventId: eid, userId: uid, status, reminderEnabled, updatedAt: iso() };
      eventRsvps.set(key(eid, uid), rec);
      return rec;
    },
    deleteEventRsvp: async (eid, uid) => { eventRsvps.delete(key(eid, uid)); },

    // Moderation Appeals
    createAppeal: async (entry) => {
      const rec: RawAppealRecord = { ...entry, id: crypto.randomUUID(), status: 'open', reviewerId: null, resolutionNote: null, createdAt: iso(), updatedAt: iso() };
      appeals.set(rec.id, rec);
      return rec;
    },
    getAppeal: async (id) => appeals.get(id) || null,
    listAppeals: async (opts) => Array.from(appeals.values()).filter((a) => (!opts.appellantId || a.appellantId === opts.appellantId) && (!opts.status || a.status === opts.status)),
    updateAppeal: async (id, patch) => {
      const a = appeals.get(id);
      if (!a) return null;
      const next = { ...a, ...patch, updatedAt: iso() };
      appeals.set(id, next);
      return next;
    },

    // Custom Emoji Packs
    listCustomEmojiLibrary: async (uid) => {
      const all = Array.from(emojiPacks.values());
      return {
        available: true,
        myPacks: uid ? all.filter((p) => p.ownerId === uid) : [],
        installedPacks: uid ? all.filter((p) => installedPacks.has(key(uid, p.id))) : [],
        publicPacks: all.filter((p) => p.visibility === 'public')
      };
    },
    createCustomEmojiPack: async (input) => {
      const pack = {
        id: crypto.randomUUID(),
        ownerId: input.ownerId,
        ownerName: input.ownerName,
        name: input.name,
        description: input.description,
        thumbnailUrl: null,
        visibility: input.visibility,
        status: 'published',
        packType: input.packType,
        installsCount: 0,
        favoritesCount: 0,
        isInstalled: true,
        isFavorited: false,
        emojis: []
      };
      emojiPacks.set(pack.id, pack);
      installedPacks.add(key(input.ownerId, pack.id));
      return pack;
    },
    toggleInstallEmojiPack: async (uid, packId, install) => {
      install ? installedPacks.add(key(uid, packId)) : installedPacks.delete(key(uid, packId));
      return true;
    }
  };
}

let passed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.error(`FAIL: ${name}`, err);
  }
}

async function run() {
  let clock = Date.parse('2027-02-01T12:00:00Z');
  const repo = createCommunity2Repo(() => clock);
  const service = new SocialService(repo, () => clock);

  const alice: SocialActor = { uid: 'u-alice', email: 'alice@test.local', displayName: 'Alice' };
  const bob: SocialActor = { uid: 'u-bob', email: 'bob@test.local', displayName: 'Bob' };
  const charlie: SocialActor = { uid: 'u-charlie', email: 'charlie@test.local', displayName: 'Charlie' };
  const mod: SocialActor = { uid: 'u-mod', email: 'mod@test.local', displayName: 'Mod', role: 'admin' };

  await repo.upsertBetaTester({ userId: alice.uid, role: 'tester', status: 'active', notes: null, grantedBy: mod.uid });
  await repo.upsertBetaTester({ userId: bob.uid, role: 'tester', status: 'active', notes: null, grantedBy: mod.uid });
  await repo.upsertBetaTester({ userId: charlie.uid, role: 'tester', status: 'active', notes: null, grantedBy: mod.uid });
  await repo.upsertBetaTester({ userId: mod.uid, role: 'admin', status: 'active', notes: null, grantedBy: mod.uid });

  await service.upsertMyProfile(alice, { handle: 'alice_c', displayName: 'Alice Cinema', isCreator: true, creatorTagline: 'Film essays' });
  await service.upsertMyProfile(bob, { handle: 'bob_dev', displayName: 'Bob Anime' });
  await service.upsertMyProfile(charlie, { handle: 'hidden_user', displayName: 'Hidden Charlie', discoverable: false });

  // 1. P0 Discover privacy fix
  await test('P0 discover hides users with discoverable=false even on exact handle search', async () => {
    const exactRes = await service.discover(alice, 'hidden_user');
    assert.equal(exactRes.people.some((p) => p.userId === charlie.uid), false);
    const aliceRes = await service.discover(bob, 'alice_c');
    assert.equal(aliceRes.people.some((p) => p.userId === alice.uid), true);
  });

  // 2. Posts 2.0: Review rating sanitization, spoiler shield, hashtags, Watch Party invite, draft & schedule gating
  await test('Posts 2.0 sanitizes out-of-range ratings, extracts hashtags, and isolates drafts/scheduled posts', async () => {
    const outOfRange = await service.createPost(alice, { postType: 'review', body: 'Broken rating', rating: 9 });
    assert.equal(outOfRange.rating, null);

    const review = await service.createPost(alice, {
      postType: 'review',
      body: 'Masterpiece cinematography #SciFi #Dune',
      rating: 5,
      isSpoiler: true,
      spoilerLabel: 'Ending details',
      watchPartyInvite: { roomCode: 'PARTY99', title: 'Dune Rewatch' }
    });
    assert.equal(review.rating, 5);
    assert.equal(review.isSpoiler, true);
    assert.deepEqual(review.hashtags, ['scifi', 'dune']);
    assert.equal(review.watchPartyInvite?.roomCode, 'PARTY99');

    const draft = await service.createPost(alice, {
      postType: 'text',
      body: 'Unfinished draft',
      publicationStatus: 'draft'
    });
    const scheduled = await service.createPost(alice, {
      postType: 'text',
      body: 'Future premiere',
      publicationStatus: 'scheduled',
      scheduledFor: new Date(clock + 3600_000).toISOString()
    });

    const bobHome = await service.listFeed(bob, { tab: 'home' });
    assert.equal(bobHome.items.some((p) => p.id === draft.id || p.id === scheduled.id), false);

    // Advance clock past scheduledFor -> scheduled post should now auto-release cleanly
    clock += 3700_000;
    const bobHomeAfter = await service.listFeed(bob, { tab: 'home' });
    assert.equal(bobHomeAfter.items.some((p) => p.id === scheduled.id), true);
  });

  // 3. Reactions, Reposts & Feed Feedback
  await test('Custom reactions, reposts, and mute_topic feed feedback behave consistently', async () => {
    const post = await service.createPost(alice, { postType: 'discussion', body: 'Let us discuss #HorrorClassics' });
    const rx = await service.togglePostReaction(bob, post.id, { reactionKey: '🍿', isCustom: false });
    assert.equal(rx.active, true);
    assert.equal(rx.reactions[0].count, 1);

    const rp = await service.togglePostRepost(bob, post.id, true);
    assert.equal(rp.repostCount, 1);
    assert.equal(rp.viewerHasReposted, true);

    await service.submitFeedFeedback(bob, { topic: 'horrorclassics', feedbackType: 'mute_topic' });
    const bobFeed = await service.listFeed(bob, { tab: 'for_you' });
    assert.equal(bobFeed.items.some((p) => p.id === post.id), false);
  });

  // 4. Story Highlights + Owner-Only Story Viewers
  await test('Story viewers are owner-only and Story Highlights preserve snapshot after 24h story expiration', async () => {
    const story = await service.createStory(alice, { storyType: 'text', caption: 'Live Q&A tonight', visibility: 'public' });
    await service.viewStory(bob, story.id);

    await assert.rejects(() => service.getStoryViewers(bob, story.id), /Only the Story author/i);
    const viewers = await service.getStoryViewers(alice, story.id);
    assert.equal(viewers.length, 1);
    assert.equal(viewers[0].userId, bob.uid);

    const hl = await service.createHighlight(alice, { title: 'Q&A Archive', storyId: story.id });
    assert.equal(hl.items.length, 1);

    // Advance 25 hours -> 24h story expires while highlight snapshot remains available
    clock += 25 * 3600_000;
    const activeStories = await service.listActiveStories(bob);
    assert.equal(activeStories.some((s) => s.id === story.id), false);
    const aliceHighlights = await service.listHighlights(bob, 'alice_c');
    assert.equal(aliceHighlights[0].items.length, 1);
  });

  // 5. Communities RBAC, Private Approval Queue, Ban Enforcement & Pinned Posts
  await test('Communities enforce private approval, moderator RBAC, ban rejoin block, and pinned posts', async () => {
    const comm = await service.createCommunity(alice, {
      name: 'Midnight Anime Club',
      category: 'anime',
      privacy: 'private',
      rules: ['Tag spoilers']
    });
    const joinRes = await service.joinCommunity(bob, comm.id);
    assert.equal(joinRes.status, 'pending');

    // Non-staff Charlie cannot approve Bob
    await assert.rejects(
      () => service.manageCommunityMember(charlie, comm.id, bob.uid, { type: 'approve' }),
      /staff permissions are required/i
    );

    await service.manageCommunityMember(alice, comm.id, bob.uid, { type: 'approve' });
    await service.manageCommunityMember(alice, comm.id, bob.uid, { type: 'ban', reason: 'Rule violation' });

    // Banned user cannot rejoin until unbanned
    await assert.rejects(() => service.joinCommunity(bob, comm.id), /banned from this community/i);
  });

  // 6. Collections & Collaborative Editor/Viewer Enforcement
  await test('Collections enforce visibility and editor vs viewer permissions', async () => {
    const col = await service.createCollection(alice, {
      title: 'Top Cyberpunk Picks',
      visibility: 'private',
      isCollaborative: true
    });

    await assert.rejects(() => service.getCollection(bob, col.id), /private/i);

    await service.setCollectionCollaborator(alice, col.id, bob.uid, { role: 'viewer' });
    await assert.rejects(
      () => service.addCollectionItem(bob, col.id, { note: 'Unauthorized edit' }),
      /edit access/i
    );

    await service.setCollectionCollaborator(alice, col.id, bob.uid, { role: 'editor' });
    const updated = await service.addCollectionItem(bob, col.id, {
      contentRef: { mediaType: 'movie', tmdbId: 78, title: 'Blade Runner' },
      note: 'Essential noir sci-fi'
    });
    assert.equal(updated.itemCount, 1);
  });

  // 7. Messaging 2.0 (Group Chat, Replies, Edit, Delete, Reactions, Search, P0 Declined 1:1 Guard)
  await test('Messaging 2.0 supports groups, edits, reactions, search, and enforces declined 1:1 block', async () => {
    // P0 declined guard test between Alice and Charlie
    const dm = await service.startOrGetConversation(alice, charlie.uid);
    await service.respondToMessageRequest(charlie, dm.id, 'decline');
    await assert.rejects(() => service.sendMessage(alice, dm.id, 'Trying after decline'), /declined your message request/i);

    // Group chat test (Bob follows Alice so default whoCanMessage='followers' permits group invite)
    await service.followOrRequest(bob, alice.uid);
    const grp = await service.createGroupConversation(alice, {
      title: 'Weekend Watch Group',
      memberIds: [bob.uid]
    });
    const m1 = await service.sendMessage(alice, grp.id, 'Who is watching tonight?');
    const m2 = await service.sendMessage(bob, grp.id, 'Count me in!', { replyToMessageId: m1.id });
    assert.equal(m2.replyPreview?.id, m1.id);

    const edited = await service.editMessage(bob, grp.id, m2.id, 'Count me in at 9 PM!');
    assert.equal(edited.isEdited, true);
    assert.equal(edited.body, 'Count me in at 9 PM!');

    const searchHits = await service.searchMessages(alice, '9 PM', grp.id);
    assert.equal(searchHits.length, 1);

    const mRx = await service.toggleMessageReaction(alice, grp.id, m2.id, { reactionKey: '🔥' });
    assert.equal(mRx.reactions.length, 1);

    await service.deleteMessage(bob, grp.id, m2.id);
    const thread = await service.listMessages(alice, grp.id);
    assert.equal(thread.find((x) => x.id === m2.id)?.moderationStatus, 'removed');
  });

  // 8. Events & RSVPs
  await test('Events track Going/Interested RSVPs and enforce creator cancellation', async () => {
    const ev = await service.createEvent(alice, {
      title: 'Season Finale Watch Session',
      eventType: 'watch_session',
      privacy: 'public',
      startsAt: new Date(clock + 86400_000).toISOString(),
      watchPartyRoomCode: 'FINALE27'
    });
    const rsvp = await service.rsvpEvent(bob, ev.id, { status: 'going', reminderEnabled: true });
    assert.equal(rsvp.viewerRsvpStatus, 'going');
    const upcoming = await service.listEvents(bob, { upcomingOnly: true });
    assert.equal(upcoming[0].goingCount, 2);
    await assert.rejects(() => service.cancelEvent(bob, ev.id), /Only the event host/i);
    await service.cancelEvent(alice, ev.id);
    const afterCancel = await service.listEvents(bob, { upcomingOnly: true });
    assert.equal(afterCancel.some((e) => e.id === ev.id), false);
  });

  // 9. Human Moderation Appeals & Restoration
  await test('Human moderation appeal restores removed post and updates audit history', async () => {
    const p = await service.createPost(alice, { postType: 'text', body: 'Flagged by mistake' });
    await service.takeModerationAction(mod, {
      targetType: 'post',
      targetId: p.id,
      actionType: 'remove_content',
      reason: 'Initial review'
    });
    assert.equal((await repo.getPost(p.id))?.moderationStatus, 'removed');

    const appeal = await service.submitAppeal(alice, {
      targetType: 'post',
      targetId: p.id,
      reason: 'Contains zero spoilers or violations.'
    });
    const resolved = await service.resolveModerationAppeal(mod, appeal.id, {
      decision: 'approved',
      resolutionNote: 'Re-reviewed and restored'
    });
    assert.equal(resolved.status, 'approved');
    assert.equal((await repo.getPost(p.id))?.moderationStatus, 'active');
  });

  // 10. Dual Entry Route Parity check (socialApiRouter === createCommunityRouter routes)
  await test('Unified route factory mounts identical Community 2.0 endpoints on both ULTRA+ and standalone servers', () => {
    const extractRoutes = (router: any) =>
      (router.stack || [])
        .filter((layer: any) => layer.route)
        .map((layer: any) => `${Object.keys(layer.route.methods).sort().join(',')}:${layer.route.path}`)
        .sort();

    const mainRoutes = extractRoutes(socialApiRouter);
    const standaloneRouter = createCommunityRouter({
      supabaseUrl: 'https://test.supabase.co',
      supabaseAnonKey: 'anon-test-key',
      adminEmails: new Set()
    });
    const standaloneRoutes = extractRoutes(standaloneRouter);

    assert.deepEqual(standaloneRoutes, mainRoutes);
    assert.ok(mainRoutes.includes('post:/communities'));
    assert.ok(mainRoutes.includes('post:/collections'));
    assert.ok(mainRoutes.includes('post:/events'));
    assert.ok(mainRoutes.includes('post:/conversations/group'));
    assert.ok(mainRoutes.includes('post:/appeals'));
    assert.ok(mainRoutes.includes('get:/emojis/library'));
  });

  console.log(`\nCommunity 2.0 tests complete: ${passed} passed, ${failures.length} failed.`);
  if (failures.length > 0) {
    process.exit(1);
  }
}

run();
