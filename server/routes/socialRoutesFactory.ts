// Shared ULTRA+ Community 2.0 Express Route Mounting Factory
// Mounted by both /server/routes/socialApi.ts (main app) and /community/server/router.ts (standalone SPA).
// Contains zero Firebase or streaming-engine dependencies so standalone Community server remains strictly isolated.

import express, { NextFunction, Request, Response } from 'express';
import { SocialError } from '../services/socialDb';
import { hashClientIp, SocialRateLimiter } from '../services/socialRateLimiter';
import { SocialActor, SocialService } from '../services/socialService';

export interface SocialAuthenticatedRequest extends Request {
  communityUser?: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    role: 'user' | 'moderator' | 'admin';
  };
}

export interface MountSocialRoutesOptions {
  socialService: SocialService;
  rateLimiter: SocialRateLimiter;
  requireCommunityUser: express.RequestHandler;
  optionalCommunityUser: express.RequestHandler;
}

function toActor(req: SocialAuthenticatedRequest): SocialActor | null {
  const u = req.communityUser;
  if (!u) return null;
  return {
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    photoURL: u.photoURL,
    isPlatformAdmin: u.role === 'admin'
  };
}

function sendOk<T>(res: Response, data: T, statusCode = 200) {
  return res.status(statusCode).json({
    success: true,
    data,
    timestamp: new Date().toISOString()
  });
}

function handleError(res: Response, err: unknown) {
  if (err instanceof SocialError) {
    return res.status(err.statusCode).json({
      success: false,
      error: { code: err.code, message: err.message },
      timestamp: new Date().toISOString()
    });
  }
  const msg = err instanceof Error ? err.message : 'Unexpected Social server error.';
  console.error('[ULTRA+ Social API Error]', msg);
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred while processing your Social request.' },
    timestamp: new Date().toISOString()
  });
}

const ALLOWED_BUCKETS = new Set([
  'social-avatars',
  'social-post-media',
  'social-story-media',
  'social-community-media'
]);

export function mountSocialRoutes(router: express.Router, options: MountSocialRoutesOptions): express.Router {
  const { socialService, rateLimiter, requireCommunityUser, optionalCommunityUser } = options;

  function rateLimit(action: string) {
    return (req: SocialAuthenticatedRequest, res: Response, next: NextFunction) => {
      const ipHash = hashClientIp(req.ip || req.headers['x-forwarded-for']?.toString());
      const actorKey = req.communityUser?.uid || ipHash;
      const result = rateLimiter.check(action, actorKey);
      if (!result.allowed) {
        res.setHeader('Retry-After', String(result.retryAfterSec));
        return res.status(429).json({
          success: false,
          error: { code: 'RATE_LIMITED', message: `Too many requests. Please try again in ${result.retryAfterSec}s.` },
          timestamp: new Date().toISOString()
        });
      }
      return next();
    };
  }

  // -------------------------------------------------------------------------
  // HEALTH & RELEASE STATUS
  // -------------------------------------------------------------------------

  router.get('/health', async (_req: Request, res: Response) => {
    try {
      return sendOk(res, await socialService.getHealth());
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/status', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getStatus(toActor(req)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // COMMUNITY LIKE / NOT LIKE FEEDBACK
  // -------------------------------------------------------------------------

  router.get('/feedback', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getFeedbackSummary(toActor(req)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/feedback', requireCommunityUser, rateLimit('feedback_vote'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.submitFeedbackVote(toActor(req)!, req.body?.vote, req.body?.comment));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // PROFILES, CONNECTIONS & CREATOR STUDIO
  // -------------------------------------------------------------------------

  router.get('/me', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const actor = toActor(req)!;
      const [status, profile] = await Promise.all([
        socialService.getStatus(actor),
        socialService.getMyProfile(actor)
      ]);
      return sendOk(res, { status, profile });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.put('/me', requireCommunityUser, rateLimit('profile_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.upsertMyProfile(toActor(req)!, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/profiles/:handle', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getPublicProfileByHandle(toActor(req), req.params.handle));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/profiles/:handle/connections', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const kind = req.query.kind === 'following' ? 'following' : 'followers';
      return sendOk(res, await socialService.listProfileConnections(toActor(req), req.params.handle, kind));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/creator/analytics', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getCreatorAnalytics(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // PRIVATE MEDIA UPLOAD (DIRECT SIGNED + VALIDATED BASE64 FALLBACK)
  // -------------------------------------------------------------------------

  router.post('/media/upload', requireCommunityUser, rateLimit('media_upload'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const bucket = req.body?.bucket;
      if (!ALLOWED_BUCKETS.has(bucket)) {
        throw new SocialError(400, 'INVALID_BUCKET', 'Unsupported media bucket.');
      }
      const uploaded = await socialService.uploadMediaBase64(
        toActor(req)!,
        bucket,
        String(req.body?.dataBase64 || ''),
        String(req.body?.fileName || 'upload')
      );
      return sendOk(res, uploaded, 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/media/sign-upload', requireCommunityUser, rateLimit('media_upload'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const bucket = req.body?.bucket;
      if (!ALLOWED_BUCKETS.has(bucket)) {
        throw new SocialError(400, 'INVALID_BUCKET', 'Unsupported media bucket.');
      }
      const signed = await socialService.signMediaUpload(
        toActor(req)!,
        bucket,
        String(req.body?.mimeType || ''),
        Number(req.body?.byteSize || 0),
        String(req.body?.fileName || 'upload')
      );
      return sendOk(res, signed, 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // RELATIONSHIPS: FOLLOWS, REQUESTS, BLOCKS & MUTES
  // -------------------------------------------------------------------------

  router.post('/follows/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.followOrRequest(toActor(req)!, req.params.targetUserId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/follows/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.unfollow(toActor(req)!, req.params.targetUserId);
      return sendOk(res, { unfollowed: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/followers/:followerUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.removeFollower(toActor(req)!, req.params.followerUserId);
      return sendOk(res, { removed: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/follow-requests', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listIncomingFollowRequests(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/follow-requests/:requestId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const decision = req.body?.decision === 'accept' ? 'accept' : req.body?.decision === 'reject' ? 'reject' : null;
      if (!decision) throw new SocialError(400, 'INVALID_DECISION', 'Decision must be accept or reject.');
      await socialService.respondToFollowRequest(toActor(req)!, req.params.requestId, decision);
      return sendOk(res, { decision });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/blocks', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listBlockedUsers(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/blocks/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.blockUser(toActor(req)!, req.params.targetUserId);
      return sendOk(res, { blocked: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/blocks/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.unblockUser(toActor(req)!, req.params.targetUserId);
      return sendOk(res, { blocked: false });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/mutes', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listMutedUsers(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/mutes/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.muteUser(toActor(req)!, req.params.targetUserId);
      return sendOk(res, { muted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/mutes/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.unmuteUser(toActor(req)!, req.params.targetUserId);
      return sendOk(res, { muted: false });
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // POSTS 2.0, POLLS, REACTIONS, REPOSTS, FEED FEEDBACK & COMMENTS
  // -------------------------------------------------------------------------

  router.get('/feed', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const result = await socialService.listFeed(toActor(req), {
        tab: typeof req.query.tab === 'string' ? req.query.tab : 'home',
        handle: typeof req.query.handle === 'string' ? req.query.handle : undefined,
        communityId: typeof req.query.communityId === 'string' ? req.query.communityId : undefined,
        hashtag: typeof req.query.hashtag === 'string' ? req.query.hashtag : undefined,
        profileTab: typeof req.query.profileTab === 'string' ? req.query.profileTab : undefined,
        limit: req.query.limit ? Number(req.query.limit) : undefined,
        before: typeof req.query.before === 'string' ? req.query.before : undefined
      });
      return sendOk(res, result);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/feed/feedback', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.submitFeedFeedback(toActor(req)!, {
          postId: typeof req.body?.postId === 'string' ? req.body.postId : null,
          topic: typeof req.body?.topic === 'string' ? req.body.topic : null,
          feedbackType: req.body?.feedbackType
        }),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/trending-topics', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listTrendingTopics(toActor(req)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts', requireCommunityUser, rateLimit('post_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createPost(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/posts/:postId', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getPostById(toActor(req), req.params.postId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/posts/:postId', requireCommunityUser, rateLimit('post_edit'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.editPost(toActor(req)!, req.params.postId, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/posts/:postId', requireCommunityUser, rateLimit('post_edit'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deletePost(toActor(req)!, req.params.postId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/like', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const liked = Boolean(req.body?.liked ?? true);
      return sendOk(res, await socialService.togglePostLike(toActor(req)!, req.params.postId, liked));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/react', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.togglePostReaction(toActor(req)!, req.params.postId, {
          reactionKey: String(req.body?.reactionKey || ''),
          isCustom: Boolean(req.body?.isCustom),
          customEmojiUrl: req.body?.customEmojiUrl ?? null
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/repost', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const reposted = Boolean(req.body?.reposted ?? true);
      return sendOk(res, await socialService.togglePostRepost(toActor(req)!, req.params.postId, reposted));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/save', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const saved = Boolean(req.body?.saved ?? true);
      return sendOk(res, await socialService.togglePostSave(toActor(req)!, req.params.postId, saved));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/hide', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.hidePost(toActor(req)!, req.params.postId);
      return sendOk(res, { hidden: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/vote', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.votePoll(toActor(req)!, req.params.postId, String(req.body?.optionId || '')));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/posts/:postId/comments', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listComments(toActor(req), req.params.postId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/posts/:postId/comments', requireCommunityUser, rateLimit('comment_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.addComment(toActor(req)!, req.params.postId, req.body?.body, req.body?.parentCommentId), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/comments/:commentId', requireCommunityUser, rateLimit('comment_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.editComment(toActor(req)!, req.params.commentId, req.body?.body));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/comments/:commentId', requireCommunityUser, rateLimit('comment_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deleteComment(toActor(req)!, req.params.commentId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/comments/:commentId/like', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.toggleCommentLike(toActor(req)!, req.params.commentId, Boolean(req.body?.liked ?? true)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/comments/:commentId/hide', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.hideComment(toActor(req)!, req.params.commentId);
      return sendOk(res, { hidden: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // STORIES (24-HOUR DISAPPEARING) & STORY HIGHLIGHTS
  // -------------------------------------------------------------------------

  router.get('/stories', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const handle = typeof req.query.handle === 'string' ? req.query.handle : undefined;
      return sendOk(res, await socialService.listActiveStories(toActor(req)!, handle));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/stories', requireCommunityUser, rateLimit('story_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createStory(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/stories/:storyId', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.viewStory(toActor(req)!, req.params.storyId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/stories/:storyId/viewers', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getStoryViewers(toActor(req)!, req.params.storyId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/stories/:storyId', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deleteStory(toActor(req)!, req.params.storyId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/stories/:storyId/react', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.reactToStory(toActor(req)!, req.params.storyId, req.body?.reaction ?? null));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/stories/:storyId/reply', requireCommunityUser, rateLimit('story_reply'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.replyToStory(toActor(req)!, req.params.storyId, req.body?.body), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/stories/mute/:targetUserId', requireCommunityUser, rateLimit('follow_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.setStoryMute(toActor(req)!, req.params.targetUserId, Boolean(req.body?.muted ?? true));
      return sendOk(res, { muted: Boolean(req.body?.muted ?? true) });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/highlights', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const handle = typeof req.query.handle === 'string' ? req.query.handle : undefined;
      return sendOk(res, await socialService.listHighlights(toActor(req), handle));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/highlights', requireCommunityUser, rateLimit('story_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.createHighlight(toActor(req)!, {
          title: String(req.body?.title || ''),
          coverUrl: req.body?.coverUrl ?? null,
          storyId: typeof req.body?.storyId === 'string' ? req.body.storyId : undefined
        }),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/highlights/:highlightId/items', requireCommunityUser, rateLimit('story_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.addStoryToHighlight(toActor(req)!, req.params.highlightId, String(req.body?.storyId || '')),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/highlights/:highlightId/items/:itemId', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.removeHighlightItem(toActor(req)!, req.params.highlightId, req.params.itemId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/highlights/:highlightId', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deleteHighlight(toActor(req)!, req.params.highlightId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // COMMUNITIES & GROUPS
  // -------------------------------------------------------------------------

  router.get('/communities', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.listCommunities(toActor(req), {
          category: typeof req.query.category === 'string' ? req.query.category : undefined,
          q: typeof req.query.q === 'string' ? req.query.q : undefined,
          joinedOnly: req.query.joined === 'true'
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createCommunity(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/communities/invites', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listMyCommunityInvites(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities/invites/:inviteId/respond', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const decision = req.body?.decision === 'accept' ? 'accept' : 'decline';
      await socialService.respondToCommunityInvite(toActor(req)!, req.params.inviteId, decision);
      return sendOk(res, { decision });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/communities/:idOrSlug', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getCommunity(toActor(req), req.params.idOrSlug));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/communities/:communityId', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.updateCommunity(toActor(req)!, req.params.communityId, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities/:communityId/join', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.joinCommunity(toActor(req)!, req.params.communityId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities/:communityId/leave', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.leaveCommunity(toActor(req)!, req.params.communityId);
      return sendOk(res, { left: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/communities/:communityId/members', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const statusFilter =
        req.query.status === 'pending' || req.query.status === 'banned' ? req.query.status : 'active';
      return sendOk(res, await socialService.listCommunityMembers(toActor(req), req.params.communityId, statusFilter));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities/:communityId/members/:userId', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.manageCommunityMember(toActor(req)!, req.params.communityId, req.params.userId, {
          type: req.body?.type,
          role: req.body?.role,
          reason: req.body?.reason
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/communities/:communityId/invites', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.inviteToCommunity(toActor(req)!, req.params.communityId, String(req.body?.inviteeUserId || '')),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // COLLECTIONS & COLLABORATIVE WATCHLISTS
  // -------------------------------------------------------------------------

  router.get('/collections', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.listCollections(toActor(req), {
          handle: typeof req.query.handle === 'string' ? req.query.handle : undefined,
          mine: req.query.mine === 'true'
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/collections', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createCollection(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/collections/:collectionId', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getCollection(toActor(req), req.params.collectionId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/collections/:collectionId', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.updateCollection(toActor(req)!, req.params.collectionId, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/collections/:collectionId', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deleteCollection(toActor(req)!, req.params.collectionId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/collections/:collectionId/items', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.addCollectionItem(toActor(req)!, req.params.collectionId, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/collections/:collectionId/items/:itemId', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.removeCollectionItem(toActor(req)!, req.params.collectionId, req.params.itemId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/collections/:collectionId/collaborators', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.setCollectionCollaborator(
          toActor(req)!,
          req.params.collectionId,
          String(req.body?.userId || ''),
          { role: req.body?.role === 'viewer' ? 'viewer' : 'editor' }
        )
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/collections/:collectionId/collaborators/:userId', requireCommunityUser, rateLimit('collection_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.setCollectionCollaborator(toActor(req)!, req.params.collectionId, req.params.userId, { remove: true })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // DISCOVERY & SEARCH 2.0
  // -------------------------------------------------------------------------

  router.get('/discover', optionalCommunityUser, rateLimit('search'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      return sendOk(res, await socialService.discover(toActor(req), q));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // MESSAGING 2.0 (1:1 DMs + GROUP CHATS, REPLIES, EDITS, SEARCH, REACTIONS)
  // -------------------------------------------------------------------------

  router.get('/conversations', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listConversations(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/conversations/search', requireCommunityUser, rateLimit('search'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const conversationId = typeof req.query.conversationId === 'string' ? req.query.conversationId : undefined;
      return sendOk(res, await socialService.searchMessages(toActor(req)!, q, conversationId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.startOrGetConversation(toActor(req)!, String(req.body?.targetUserId || '')));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations/group', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.createGroupConversation(toActor(req)!, {
          title: String(req.body?.title || ''),
          description: typeof req.body?.description === 'string' ? req.body.description : undefined,
          avatarUrl: req.body?.avatarUrl ?? null,
          memberIds: Array.isArray(req.body?.memberIds) ? req.body.memberIds : []
        }),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/conversations/:conversationId', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.updateGroupConversation(toActor(req)!, req.params.conversationId, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations/:conversationId/mute', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.setConversationMuted(toActor(req)!, req.params.conversationId, Boolean(req.body?.muted ?? true)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations/:conversationId/request', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const decision = req.body?.decision === 'accept' ? 'accept' : 'decline';
      await socialService.respondToMessageRequest(toActor(req)!, req.params.conversationId, decision);
      return sendOk(res, { decision });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/conversations/:conversationId/messages', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listMessages(toActor(req)!, req.params.conversationId));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations/:conversationId/messages', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.sendMessage(toActor(req)!, req.params.conversationId, req.body?.body, {
          replyToMessageId: req.body?.replyToMessageId ?? null,
          attachments: req.body?.attachments,
          linkPreview: req.body?.linkPreview
        }),
        201
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.patch('/conversations/:conversationId/messages/:messageId', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.editMessage(toActor(req)!, req.params.conversationId, req.params.messageId, req.body?.body)
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.delete('/conversations/:conversationId/messages/:messageId', requireCommunityUser, rateLimit('message_send'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.deleteMessage(toActor(req)!, req.params.conversationId, req.params.messageId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/conversations/:conversationId/messages/:messageId/react', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.toggleMessageReaction(toActor(req)!, req.params.conversationId, req.params.messageId, {
          reactionKey: String(req.body?.reactionKey || ''),
          isCustom: Boolean(req.body?.isCustom),
          customEmojiUrl: req.body?.customEmojiUrl ?? null
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // COMMUNITY EVENTS & RSVPS
  // -------------------------------------------------------------------------

  router.get('/events', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.listEvents(toActor(req), {
          communityId: typeof req.query.communityId === 'string' ? req.query.communityId : undefined,
          upcomingOnly: req.query.upcoming !== 'false',
          myRsvpsOnly: req.query.mine === 'true'
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/events', requireCommunityUser, rateLimit('event_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createEvent(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/events/:eventId/cancel', requireCommunityUser, rateLimit('event_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.cancelEvent(toActor(req)!, req.params.eventId);
      return sendOk(res, { cancelled: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/events/:eventId/rsvp', requireCommunityUser, rateLimit('event_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(
        res,
        await socialService.rsvpEvent(toActor(req)!, req.params.eventId, {
          status: req.body?.status,
          reminderEnabled: req.body?.reminderEnabled
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // CUSTOM EMOJIS & STICKERS LIBRARY
  // -------------------------------------------------------------------------

  router.get('/emojis/library', optionalCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      return sendOk(res, await socialService.getCustomEmojiLibrary(toActor(req), q));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/emojis/packs', requireCommunityUser, rateLimit('community_write'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.createCustomEmojiPack(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/emojis/packs/:packId/install', requireCommunityUser, rateLimit('reaction_toggle'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.toggleInstallEmojiPack(toActor(req)!, req.params.packId, Boolean(req.body?.install ?? true)));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // VOICE & VIDEO CALLING (AUTHENTICATED WEBRTC SIGNALING)
  // -------------------------------------------------------------------------

  router.get('/calls/ice-config', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getCallingIceConfig(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/calls', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listCalls(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/calls', requireCommunityUser, rateLimit('call_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const callType = req.body?.callType === 'video' ? 'video' : 'voice';
      return sendOk(res, await socialService.startCall(toActor(req)!, String(req.body?.calleeId || ''), callType), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/calls/:callId/state', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const action = req.body?.action;
      if (action !== 'accept' && action !== 'decline' && action !== 'end' && action !== 'miss') {
        throw new SocialError(400, 'INVALID_ACTION', 'Action must be accept, decline, end, or miss.');
      }
      return sendOk(res, await socialService.updateCallState(toActor(req)!, req.params.callId, action));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/calls/:callId/signals', requireCommunityUser, rateLimit('call_signal'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.sendCallSignal(toActor(req)!, req.params.callId, req.body?.signalType, req.body?.payload), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/calls/:callId/signals', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const since = typeof req.query.since === 'string' ? req.query.since : undefined;
      return sendOk(res, await socialService.listCallSignals(toActor(req)!, req.params.callId, since));
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // NOTIFICATIONS
  // -------------------------------------------------------------------------

  router.get('/notifications', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listNotifications(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/notifications/:notificationId/read', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.markNotificationRead(toActor(req)!, req.params.notificationId);
      return sendOk(res, { read: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/notifications/read-all', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      await socialService.markAllNotificationsRead(toActor(req)!);
      return sendOk(res, { readAll: true });
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // REPORTING, HUMAN MODERATION & APPEALS
  // -------------------------------------------------------------------------

  router.post('/reports', requireCommunityUser, rateLimit('report_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.submitReport(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/moderation/reports', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const status = typeof req.query.status === 'string' ? (req.query.status as any) : undefined;
      return sendOk(res, await socialService.listModerationQueue(toActor(req)!, status));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/moderation/actions', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listModerationActions(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/moderation/actions', requireCommunityUser, rateLimit('admin_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.takeModerationAction(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/appeals', requireCommunityUser, rateLimit('appeal_create'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.submitAppeal(toActor(req)!, req.body || {}), 201);
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/appeals/mine', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listMyAppeals(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/moderation/appeals', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const status = typeof req.query.status === 'string' ? (req.query.status as any) : undefined;
      return sendOk(res, await socialService.listModerationAppeals(toActor(req)!, status));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/moderation/appeals/:appealId/resolve', requireCommunityUser, rateLimit('admin_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      const decision = req.body?.decision === 'approved' ? 'approved' : 'denied';
      return sendOk(
        res,
        await socialService.resolveModerationAppeal(toActor(req)!, req.params.appealId, {
          decision,
          resolutionNote: String(req.body?.resolutionNote || '')
        })
      );
    } catch (err) {
      return handleError(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // ADMIN CONTROL CENTER & RELEASE GOVERNANCE
  // -------------------------------------------------------------------------

  router.get('/admin/overview', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.getAdminOverview(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.put('/admin/config', requireCommunityUser, rateLimit('admin_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.updateReleaseConfigAdmin(toActor(req)!, req.body?.config || req.body || {}, req.body?.reason));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/admin/testers', requireCommunityUser, rateLimit('admin_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.upsertBetaTesterAdmin(toActor(req)!, req.body || {}));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.post('/admin/cleanup', requireCommunityUser, rateLimit('admin_action'), async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.runStoryCleanupAdmin(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  router.get('/admin/audit-logs', requireCommunityUser, async (req: SocialAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await socialService.listAuditLogsAdmin(toActor(req)!));
    } catch (err) {
      return handleError(res, err);
    }
  });

  return router;
}
