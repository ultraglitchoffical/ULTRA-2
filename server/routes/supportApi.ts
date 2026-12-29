// ULTRA+ Support Desk Secured Express Router (/api/support)
// Enforces real Supabase/Firebase JWT verification, RBAC, IDOR checks, guest token lookup,
// per-IP rate limiting, popup-safe Gmail OAuth 2.0 callback, and zero mock data fallbacks.

import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  DEFAULT_SUPPORT_CATEGORIES,
  SUPPORT_GMAIL_CALLBACK_PATH,
  type SupportTicketLinkType,
  type SupportTicketPriority,
  type SupportTicketSource,
  type SupportTicketStatus
} from '../../src/types/support';
import {
  optionalCommunityUser,
  requireCommunityAdmin,
  requireCommunityUser,
  type CommunityAuthenticatedRequest
} from '../middleware/authTokenVerifier';
import {
  GMAIL_OAUTH_NONCE_COOKIE,
  completeGmailOAuthCallback,
  createGmailOAuthLaunchTicket,
  consumeGmailOAuthLaunchTicket,
  disconnectGmailAccount,
  getGmailRedirectUri,
  getSupportGmailAddress,
  isGmailOAuthConfigured,
  syncGmailInbox,
  toPublicEmailAccount
} from '../services/gmailOAuthService';
import {
  FERO_SUGGESTED_QUESTIONS,
  generateFeroSupportReply,
  getFeroSupportModel,
  isFeroSupportConfigured,
  type FeroAiChatFn
} from '../services/feroSupportService';
import { buildDefaultSuggestedRules, runAutomationRules } from '../services/supportAutomation';
import { escapeHtml, generateOpaqueToken, getCanonicalAppUrl, hashTokenSha256, parseCookieHeader } from '../services/supportCrypto';
import { defaultSupportRepository, type SupportRepository } from '../services/supportRepository';
import { canActorAccessFeroConversation, createSupportDomainService, type SupportActor } from '../services/supportService';

// Lightweight in-memory rate limiter for public & sensitive endpoints
function createRateLimiter(windowMs: number, maxHits: number, keyPrefix: string) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip =
      ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const cur = buckets.get(key);
    if (!cur || now > cur.resetAt) {
      if (buckets.size > 5000) buckets.clear();
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (cur.count >= maxHits) {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment and try again.'
        }
      });
      return;
    }
    cur.count += 1;
    next();
  };
}

function sendOk(res: Response, data: unknown, status = 200) {
  return res.status(status).json({ success: true, data });
}

function sendErr(res: Response, err: any, fallbackCode = 'SUPPORT_ERROR') {
  const status = Number(err?.statusCode) || (err?.code === 'SUPPORT_DB_NOT_CONFIGURED' ? 503 : 500);
  const code = err?.code || fallbackCode;
  const message = err?.message || 'Unexpected Support Desk error.';
  return res.status(status).json({ success: false, error: { code, message } });
}

function isSameOriginHeaderValid(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;

  // OAuth callback URL and the browser-facing app origin can differ when the
  // app is served on a custom domain but its API runs on Cloud Run.
  const configuredOrigins = (process.env.SUPPORT_ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const allowedOrigins = configuredOrigins.length ? configuredOrigins : [getCanonicalAppUrl()].filter(Boolean);
  if (!allowedOrigins.length) return true;

  try {
    const requestOrigin = new URL(String(origin)).origin;
    return allowedOrigins.some((allowed) => {
      try {
        return new URL(allowed).origin === requestOrigin;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

export interface SupportApiRouterOptions {
  feroAiCall?: FeroAiChatFn;
}

export function createSupportApiRouter(
  repo: SupportRepository = defaultSupportRepository,
  options: SupportApiRouterOptions = {}
): Router {
  const router = Router();
  const service = createSupportDomainService(repo);

  const publicCreateLimit = createRateLimiter(60_000, 10, 'sup_create');
  const guestLookupLimit = createRateLimiter(60_000, 20, 'sup_guest');
  const replyLimit = createRateLimiter(60_000, 30, 'sup_reply');
  const kbFeedbackLimit = createRateLimiter(60_000, 30, 'sup_kb_fb');
  const feroChatLimit = createRateLimiter(60_000, 20, 'sup_fero_chat');

  function actorFromAdmin(req: CommunityAuthenticatedRequest): SupportActor {
    const u = req.communityUser!;
    return {
      kind: 'admin',
      userId: u.uid,
      email: u.email,
      displayName: u.displayName,
      emailVerified: true
    };
  }

  function actorFromUser(req: CommunityAuthenticatedRequest): SupportActor {
    const u = req.communityUser!;
    return {
      kind: u.role === 'admin' ? 'admin' : 'customer',
      userId: u.uid,
      email: u.email,
      displayName: u.displayName,
      emailVerified: true
    };
  }

  // -------------------------------------------------------------------------
  // Public Health / Config Status (non-secret)
  // -------------------------------------------------------------------------
  router.get('/status', async (_req: Request, res: Response) => {
    try {
      const dbConfigured = repo.isConfigured();
      let emailAccount = toPublicEmailAccount(null);
      if (dbConfigured) {
        try {
          emailAccount = toPublicEmailAccount(await repo.getEmailAccount(getSupportGmailAddress()));
        } catch {
          // Table may not yet be migrated; surface cleanly
        }
      }
      return sendOk(res, {
        dbConfigured,
        storageMode: repo.mode,
        supportInboxEmail: getSupportGmailAddress(),
        gmailOAuthConfigured: isGmailOAuthConfigured(),
        gmailRedirectUri: getGmailRedirectUri(),
        gmailStatus: emailAccount.status,
        migrationFile: 'supabase/migrations/2026_ultra_support_desk_overhaul.sql'
      });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // Public Categories & Help Centre / Knowledge Base
  // -------------------------------------------------------------------------
  router.get('/categories', async (_req: Request, res: Response) => {
    try {
      if (!repo.isConfigured()) {
        return sendOk(
          res,
          DEFAULT_SUPPORT_CATEGORIES.map((c, idx) => ({
            id: `default-${idx}`,
            ...c,
            isActive: true,
            isCustomerVisible: true,
            createdAt: new Date(0).toISOString(),
            updatedAt: new Date(0).toISOString()
          }))
        );
      }
      const categories = await repo.listCategories(false);
      return sendOk(res, categories);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/kb', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const isAdmin = req.communityUser?.role === 'admin';
      const category = typeof req.query.category === 'string' && req.query.category !== 'ALL' ? req.query.category.toLowerCase() : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const articles = await repo.listKbArticles({
        publishedOnly: !isAdmin,
        category,
        search
      });
      return sendOk(res, articles);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/kb/:idOrSlug', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const isAdmin = req.communityUser?.role === 'admin';
      const article = await repo.getKbArticleByIdOrSlug(req.params.idOrSlug, !isAdmin);
      if (!article) return res.status(404).json({ success: false, error: { code: 'KB_NOT_FOUND', message: 'Article not found.' } });
      await repo.incrementKbView(article.id);
      const related = article.relatedSlugs?.length
        ? (await Promise.all(article.relatedSlugs.map((s) => repo.getKbArticleByIdOrSlug(s, true)))).filter(Boolean)
        : [];
      return sendOk(res, { article, related });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/kb/:id/feedback', kbFeedbackLimit, optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const isHelpful = Boolean(req.body?.isHelpful);
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.slice(0, 500) : undefined;
      const ip = ((req.headers['x-forwarded-for'] as string) || '').split(',')[0].trim() || req.socket?.remoteAddress || 'anon';
      const voterKey = req.communityUser?.uid ? `user:${req.communityUser.uid}` : `ip:${ip}`;
      const result = await repo.recordKbFeedback(req.params.id, voterKey, isHelpful, comment);
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // Public / Authenticated Ticket Submission
  // -------------------------------------------------------------------------
  router.post('/tickets', publicCreateLimit, optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const body = req.body || {};
      const user = req.communityUser;
      const requesterEmail = user?.email || body.email;
      const requesterName = body.name || user?.displayName || 'ULTRA+ User';
      const messageText = body.message || body.bodyText || '';
      const result = await service.createTicket({
        requesterEmail,
        requesterName,
        requesterUserId: user?.uid || null,
        requesterVerified: Boolean(user),
        subject: body.subject,
        bodyText: messageText,
        categorySlug: body.categorySlug || body.category,
        priority: body.priority as SupportTicketPriority | undefined,
        source: (body.source as SupportTicketSource) || 'support_centre',
        contentRef: body.contentRef || null,
        pageUrl: body.pageUrl || null,
        emailOptIn: typeof body.emailOptIn === 'boolean' ? body.emailOptIn : undefined,
        attachments: Array.isArray(body.attachments) ? body.attachments : []
      });
      return sendOk(res, result, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // Customer Portal: Authenticated My Requests
  // -------------------------------------------------------------------------
  router.get('/my/tickets', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const user = req.communityUser!;
      const result = await repo.listTickets({
        userId: user.uid,
        page: Number(req.query.page || 1),
        pageSize: Number(req.query.pageSize || 25),
        status: typeof req.query.status === 'string' ? req.query.status : undefined
      });
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/my/tickets/:idOrNumber', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const detail = await service.getTicketDetail(actorFromUser(req), req.params.idOrNumber);
      return sendOk(res, detail);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/my/tickets/:id/reply', replyLimit, requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const result = await service.addReply({
        actor: actorFromUser(req),
        ticketId: req.params.id,
        bodyText: req.body?.message || req.body?.bodyText,
        visibility: 'public',
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : []
      });
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/my/tickets/:id/reopen', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const ticket = await service.reopenTicketCustomer(actorFromUser(req), req.params.id, req.body?.reason);
      return sendOk(res, ticket);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/my/tickets/:id/csat', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const ticket = await service.submitCsat(actorFromUser(req), req.params.id, req.body?.score, req.body?.comment);
      return sendOk(res, ticket);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/my/notifications', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const u = req.communityUser!;
      const list = await repo.listNotifications(u.email, 'customer', u.uid);
      return sendOk(res, list);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/my/notifications/read-all', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const u = req.communityUser!;
      const count = await repo.markAllNotificationsRead(u.email, 'customer', u.uid);
      return sendOk(res, { markedRead: count });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Customer communication preferences (explicit email opt-in)
  router.get('/my/preferences', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const u = req.communityUser!;
      const existing = await repo.getCustomerPreferences(u.uid);
      return sendOk(
        res,
        existing || {
          userId: u.uid,
          email: u.email,
          emailOptIn: false,
          notifyTicketCreated: true,
          notifyHumanReply: true,
          notifyStatusChange: true,
          updatedAt: new Date(0).toISOString()
        }
      );
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/my/preferences', requireCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const u = req.communityUser!;
      const b = req.body || {};
      const updated = await repo.upsertCustomerPreferences({
        userId: u.uid,
        email: u.email,
        emailOptIn: Boolean(b.emailOptIn),
        notifyTicketCreated: b.notifyTicketCreated !== false,
        notifyHumanReply: b.notifyHumanReply !== false,
        notifyStatusChange: b.notifyStatusChange !== false
      });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // FERO AI Support Channel (Gemini-backed; strict ownership + rate limiting)
  // -------------------------------------------------------------------------
  function resolveFeroActor(req: CommunityAuthenticatedRequest): {
    kind: 'customer' | 'guest';
    userId?: string;
    email: string;
    displayName: string;
    emailVerified?: boolean;
    guestTokenHash?: string;
  } {
    if (req.communityUser) {
      return {
        kind: 'customer',
        userId: req.communityUser.uid,
        email: req.communityUser.email,
        displayName: req.communityUser.displayName,
        emailVerified: true
      };
    }
    const rawGuestToken = String(req.headers['x-fero-guest-token'] || req.query.guestToken || '').trim();
    return {
      kind: 'guest',
      email: '',
      displayName: 'Guest',
      guestTokenHash: rawGuestToken.length >= 20 ? hashTokenSha256(rawGuestToken) : undefined
    };
  }

  router.get('/fero/status', (_req: Request, res: Response) => {
    const available = Boolean(options.feroAiCall) || isFeroSupportConfigured();
    return sendOk(res, {
      available,
      provider: 'gemini',
      model: getFeroSupportModel(),
      reason: available ? undefined : 'FERO AI is temporarily unavailable. Human Support is always available directly.',
      suggestedQuestions: FERO_SUGGESTED_QUESTIONS
    });
  });

  router.get('/fero/conversations', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      if (actor.kind === 'guest' && !actor.guestTokenHash) {
        return sendOk(res, []);
      }
      const list = await repo.listFeroConversations({
        userId: actor.userId,
        guestTokenHash: actor.guestTokenHash,
        limit: 30
      });
      return sendOk(res, list);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/fero/conversations', feroChatLimit, optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      let guestToken: string | undefined;
      let guestTokenHash = actor.guestTokenHash;
      if (actor.kind === 'guest' && !guestTokenHash) {
        guestToken = generateOpaqueToken(32);
        guestTokenHash = hashTokenSha256(guestToken);
      }
      const titleRaw = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const conv = await repo.createFeroConversation({
        userId: actor.userId || null,
        guestTokenHash: actor.kind === 'guest' ? guestTokenHash || null : null,
        requesterEmail: actor.email || null,
        requesterName: actor.displayName || null,
        title: titleRaw.slice(0, 80) || 'FERO Support Chat',
        status: 'active',
        lastMessagePreview: null,
        lastMessageAt: new Date().toISOString()
      });
      return sendOk(res, { conversation: conv, guestToken }, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/fero/conversations/:id', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      const conv = await repo.getFeroConversationById(req.params.id);
      if (!conv) return res.status(404).json({ success: false, error: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' } });
      if (!canActorAccessFeroConversation(actor, conv)) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied.' } });
      }
      const messages = await repo.listFeroMessages(conv.id, 150);
      const linkedTicket = conv.escalatedTicketId ? await repo.getTicketById(conv.escalatedTicketId) : null;
      return sendOk(res, { conversation: conv, messages, linkedTicket });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/fero/conversations/:id/messages', feroChatLimit, optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      const conv = await repo.getFeroConversationById(req.params.id);
      if (!conv) return res.status(404).json({ success: false, error: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' } });
      if (!canActorAccessFeroConversation(actor, conv)) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied.' } });
      }
      const content = String(req.body?.message || req.body?.content || '').trim();
      if (!content) {
        return res.status(400).json({ success: false, error: { code: 'EMPTY_MESSAGE', message: 'Please enter a message.' } });
      }
      if (content.length > 4000) {
        return res.status(400).json({ success: false, error: { code: 'MESSAGE_TOO_LONG', message: 'Message must be 4,000 characters or fewer.' } });
      }

      const historyBefore = await repo.listFeroMessages(conv.id, 30);
      const customerMsg = await repo.addFeroMessage({
        conversationId: conv.id,
        senderType: 'customer',
        content,
        metadata: {}
      });

      // Update conversation title from first user message
      const nowIso = new Date().toISOString();
      const nextTitle =
        historyBefore.length === 0 && (conv.title === 'FERO Support Chat' || !conv.title)
          ? content.replace(/\s+/g, ' ').slice(0, 60)
          : conv.title;

      await repo.updateFeroConversation(conv.id, {
        title: nextTitle,
        status: conv.status === 'escalated' ? 'escalated' : 'active',
        lastMessagePreview: content.slice(0, 160),
        lastMessageAt: nowIso
      });

      const kbArticles = await repo.listKbArticles({ publishedOnly: true }).catch(() => []);
      try {
        const ai = await generateFeroSupportReply({
          userMessage: content,
          history: historyBefore,
          kbArticles,
          aiCall: options.feroAiCall
        });
        const aiMsg = await repo.addFeroMessage({
          conversationId: conv.id,
          senderType: 'fero_ai',
          content: ai.reply,
          metadata: {
            confidence: ai.confidence,
            suggestEscalation: ai.suggestEscalation,
            escalationReason: ai.escalationReason,
            detectedFrustration: ai.detectedFrustration,
            statusVerified: ai.statusVerified,
            modelProvider: ai.modelProvider
          }
        });
        const updatedConv = await repo.updateFeroConversation(conv.id, {
          lastMessagePreview: ai.reply.slice(0, 160),
          lastMessageAt: new Date().toISOString()
        });
        return sendOk(res, {
          conversation: updatedConv || conv,
          customerMessage: customerMsg,
          aiMessage: aiMsg
        });
      } catch (aiErr: any) {
        return res.status(aiErr?.statusCode || 503).json({
          success: false,
          error: {
            code: aiErr?.code || 'FERO_UNAVAILABLE',
            message:
              aiErr?.message ||
              'FERO AI is temporarily unavailable. Your message was saved—you can retry or contact Human Support directly.'
          },
          data: {
            customerMessage: customerMsg,
            humanSupportAvailable: true
          }
        });
      }
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/fero/conversations/:id/end', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      const conv = await repo.getFeroConversationById(req.params.id);
      if (!conv) return res.status(404).json({ success: false, error: { code: 'CONVERSATION_NOT_FOUND', message: 'Conversation not found.' } });
      if (!canActorAccessFeroConversation(actor, conv)) {
        return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Access denied.' } });
      }
      const outcome = typeof req.body?.outcome === 'string' && req.body.outcome.trim()
        ? req.body.outcome.trim().slice(0, 120)
        : 'Ended by customer';
      const updated = await repo.updateFeroConversation(conv.id, {
        status: conv.status === 'escalated' ? 'escalated' : 'ended',
        outcome: conv.status === 'escalated' ? conv.outcome : outcome,
        endedAt: new Date().toISOString()
      });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/fero/conversations/:id/escalate/preview', optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      const emailHint = actor.email || (typeof req.body?.email === 'string' ? req.body.email : undefined);
      const preview = await service.previewFeroEscalation({
        conversationId: req.params.id,
        actor: {
          kind: actor.kind,
          userId: actor.userId,
          email: emailHint,
          guestTokenHash: actor.guestTokenHash
        },
        reason: typeof req.body?.reason === 'string' ? req.body.reason : undefined,
        aiCall: options.feroAiCall
      });
      return sendOk(res, preview);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/fero/conversations/:id/escalate', publicCreateLimit, optionalCommunityUser, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const actor = resolveFeroActor(req);
      const b = req.body || {};
      const email = actor.email || String(b.email || '').trim();
      const displayName = actor.kind === 'customer' ? actor.displayName : String(b.name || 'ULTRA+ Guest').trim();
      const result = await service.escalateFeroConversation({
        conversationId: req.params.id,
        actor: {
          kind: actor.kind,
          userId: actor.userId,
          email,
          displayName,
          emailVerified: actor.emailVerified,
          guestTokenHash: actor.guestTokenHash
        },
        consentConfirmed: Boolean(b.consentConfirmed),
        reason: typeof b.reason === 'string' ? b.reason : undefined,
        emailOptIn: typeof b.emailOptIn === 'boolean' ? b.emailOptIn : undefined,
        continueExistingTicketId: typeof b.continueExistingTicketId === 'string' && b.continueExistingTicketId.trim() ? b.continueExistingTicketId.trim() : null,
        overrideSubject: typeof b.subject === 'string' ? b.subject : undefined,
        overrideCategorySlug: typeof b.categorySlug === 'string' ? b.categorySlug : undefined,
        aiCall: options.feroAiCall
      });
      return sendOk(res, result, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // Guest Lookup (Strictly requires valid expiring SHA-256 hashed token)
  // -------------------------------------------------------------------------
  router.get('/guest/tickets/:ticketNumber', guestLookupLimit, async (req: Request, res: Response) => {
    try {
      const token = String(req.headers['x-support-guest-token'] || req.query.token || '').trim();
      const { ticket } = await service.verifyGuestAccess(req.params.ticketNumber, token);
      const guestActor: SupportActor = {
        kind: 'guest',
        email: ticket.requesterEmail,
        displayName: ticket.requesterName,
        guestTicketId: ticket.id
      };
      const detail = await service.getTicketDetail(guestActor, ticket.id);
      return sendOk(res, detail);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/guest/tickets/:ticketNumber/reply', guestLookupLimit, async (req: Request, res: Response) => {
    try {
      const token = String(req.headers['x-support-guest-token'] || req.body?.token || '').trim();
      const { ticket } = await service.verifyGuestAccess(req.params.ticketNumber, token);
      const guestActor: SupportActor = {
        kind: 'guest',
        email: ticket.requesterEmail,
        displayName: ticket.requesterName,
        guestTicketId: ticket.id
      };
      const result = await service.addReply({
        actor: guestActor,
        ticketId: ticket.id,
        bodyText: req.body?.message || req.body?.bodyText,
        visibility: 'public',
        attachments: Array.isArray(req.body?.attachments) ? req.body.attachments : []
      });
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/guest/tickets/:ticketNumber/csat', guestLookupLimit, async (req: Request, res: Response) => {
    try {
      const token = String(req.headers['x-support-guest-token'] || req.body?.token || '').trim();
      const { ticket } = await service.verifyGuestAccess(req.params.ticketNumber, token);
      const guestActor: SupportActor = {
        kind: 'guest',
        email: ticket.requesterEmail,
        displayName: ticket.requesterName,
        guestTicketId: ticket.id
      };
      const updated = await service.submitCsat(guestActor, ticket.id, req.body?.score, req.body?.comment);
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // -------------------------------------------------------------------------
  // Gmail OAuth Callback (browser popup redirect — authenticated via CSRF state + HttpOnly nonce cookie)
  // Register BOTH without and with trailing slash.
  // -------------------------------------------------------------------------
  const handleGmailCallback = async (req: Request, res: Response) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const nonceCookie = cookies[GMAIL_OAUTH_NONCE_COOKIE];
    const clearCookie = `${GMAIL_OAUTH_NONCE_COOKIE}=; Path=${SUPPORT_GMAIL_CALLBACK_PATH}; Max-Age=0; HttpOnly; Secure; SameSite=None`;
    res.setHeader('Set-Cookie', clearCookie);

    const renderPopupPage = (ok: boolean, message: string, account?: unknown) => {
      const payload = JSON.stringify({
        type: 'ULTRA_GMAIL_OAUTH_COMPLETE',
        success: ok,
        message,
        account: account || null
      }).replace(/</g, '\\u003c');
      const safeMsg = escapeHtml(message);
      const targetOrigin = getCanonicalAppUrl() || '';
      const originLiteral = JSON.stringify(targetOrigin);
      res
        .status(ok ? 200 : 400)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .send(`<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>ULTRA+ Gmail Authorization</title>
<style>body{background:#090C12;color:#E5E7EB;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;}
.card{max-width:420px;border:1px solid #262B36;background:#0F131A;border-radius:12px;padding:24px;text-align:center;}
h1{font-size:16px;margin:0 0 8px;}p{font-size:13px;color:#9CA3AF;line-height:1.5;margin:0 0 16px;}
button{background:#E5E7EB;color:#090C12;border:none;border-radius:8px;padding:8px 16px;font-weight:600;cursor:pointer;}</style>
</head>
<body><div class="card"><h1>${ok ? 'Gmail Connected' : 'Authorization Failed'}</h1><p>${safeMsg}</p><button onclick="window.close()">Close window</button></div>
<script>
try {
  var origin = ${originLiteral} || window.location.origin;
  if (window.opener && !window.opener.closed) {
    window.opener.postMessage(${payload}, origin);
  }
} catch (e) {}
setTimeout(function(){ window.close(); }, ${ok ? 900 : 4000});
</script></body></html>`);
    };

    try {
      const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
      if (oauthError) {
        return renderPopupPage(false, `Google authorization was cancelled or denied (${oauthError}).`);
      }
      const code = typeof req.query.code === 'string' ? req.query.code : '';
      const state = typeof req.query.state === 'string' ? req.query.state : '';
      if (!code || !state) {
        return renderPopupPage(false, 'Missing authorization code or state parameter.');
      }
      const account = await completeGmailOAuthCallback(repo, { code, state, cookieNonce: nonceCookie });
      return renderPopupPage(true, `Connected ${account.emailAddress} successfully.`, account);
    } catch (err: any) {
      const raw = String(err?.message || 'OAuth callback failed');
      let friendly = raw;
      if (raw.startsWith('WRONG_MAILBOX:')) {
        const [, actual, , expected] = raw.split(':');
        friendly = `You signed in with ${actual}, but this Support Desk requires ${expected}. Please authorize the dedicated support mailbox.`;
      } else if (raw === 'OAUTH_STATE_NONCE_MISMATCH' || raw === 'INVALID_OR_EXPIRED_OAUTH_STATE') {
        friendly = 'Security verification failed or the authorization session expired. Please click Connect Gmail again.';
      }
      return renderPopupPage(false, friendly);
    }
  };

  router.get('/gmail/callback', handleGmailCallback);
  router.get('/gmail/callback/', handleGmailCallback);

  // Public only in the sense that the popup carries no ULTRA+ bearer header.
  // A short-lived HMAC-signed ticket, issued by the authenticated start endpoint,
  // is mandatory; the endpoint sets the nonce cookie first-party before redirecting.
  // The launch URL is opened as a top-level popup so the nonce cookie is first-party.
  // The short-lived signed ticket is created only after admin authentication.
  router.get('/gmail/connect/launch', (req: Request, res: Response) => {
    try {
      const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
      const launch = consumeGmailOAuthLaunchTicket(ticket);
      res.setHeader(
        'Set-Cookie',
        `${GMAIL_OAUTH_NONCE_COOKIE}=${encodeURIComponent(launch.nonce)}; Path=${SUPPORT_GMAIL_CALLBACK_PATH}; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
      );
      return res.redirect(302, launch.authorizationUrl);
    } catch {
      return res.status(400).type('text/plain').send('This Gmail connection link has expired. Close this window and try Connect Gmail again.');
    }
  });

  // -------------------------------------------------------------------------
  // ADMIN-ONLY ROUTES (Strictly verified JWT + admin role)
  // -------------------------------------------------------------------------
  router.use(requireCommunityUser, requireCommunityAdmin);

  // Reject cross-origin state-changing requests
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isSameOriginHeaderValid(req)) {
      res.status(403).json({
        success: false,
        error: { code: 'INVALID_ORIGIN', message: 'Cross-origin mutation blocked.' }
      });
      return;
    }
    next();
  });

  // Tickets
  router.get('/tickets', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const view = (typeof req.query.view === 'string' ? req.query.view : 'all') as 'inbox' | 'my' | 'all' | 'unassigned';
      const result = await repo.listTickets({
        view,
        assigneeEmail: view === 'my' ? req.communityUser!.email : (req.query.assigneeEmail as string | undefined),
        status: req.query.status as string | undefined,
        priority: req.query.priority as string | undefined,
        category: req.query.category as string | undefined,
        source: req.query.source as string | undefined,
        tag: req.query.tag as string | undefined,
        search: req.query.search as string | undefined,
        includeMerged: req.query.includeMerged === 'true',
        page: Number(req.query.page || 1),
        pageSize: Number(req.query.pageSize || 25),
        sortBy: (req.query.sortBy as any) || 'last_message_at',
        sortDir: (req.query.sortDir as any) || 'desc'
      });
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/tickets/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const detail = await service.getTicketDetail(actorFromAdmin(req), req.params.id);
      return sendOk(res, detail);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/:id/reply', replyLimit, async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const body = req.body || {};
      const result = await service.addReply({
        actor: actorFromAdmin(req),
        ticketId: req.params.id,
        bodyText: body.message || body.bodyText,
        visibility: body.isInternalNote || body.visibility === 'internal' ? 'internal' : 'public',
        sendEmail: Boolean(body.sendEmail),
        ccEmail: typeof body.ccEmail === 'string' ? body.ccEmail : undefined,
        idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : undefined,
        attachments: Array.isArray(body.attachments) ? body.attachments : [],
        savedReplyId: typeof body.savedReplyId === 'string' ? body.savedReplyId : undefined
      });
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.patch('/tickets/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      const updated = await service.updateTicketAdmin(actorFromAdmin(req), req.params.id, {
        status: b.status as SupportTicketStatus | undefined,
        priority: b.priority as SupportTicketPriority | undefined,
        categorySlug: b.categorySlug || b.category,
        assigneeEmail: b.assigneeEmail === undefined ? undefined : b.assigneeEmail,
        assigneeName: b.assigneeName,
        tags: Array.isArray(b.tags) ? b.tags : undefined
      });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/:id/close', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await service.closeTicketAdmin(
        actorFromAdmin(req),
        req.params.id,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined
      );
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/:id/reopen', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await service.reopenTicketAdmin(
        actorFromAdmin(req),
        req.params.id,
        typeof req.body?.reason === 'string' ? req.body.reason : undefined
      );
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/tickets/:id/escalation', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const escalation = await repo.getFeroEscalationByTicketId(req.params.id);
      return sendOk(res, escalation);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/:id/merge', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const targetTicketId = String(req.body?.targetTicketId || '').trim();
      if (!targetTicketId) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_TARGET', message: 'targetTicketId is required.' } });
      }
      const result = await service.mergeTickets(actorFromAdmin(req), req.params.id, targetTicketId);
      return sendOk(res, result);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/:id/links', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const linkedTicketId = String(req.body?.linkedTicketId || '').trim();
      const linkType = (req.body?.linkType || 'related') as SupportTicketLinkType;
      const link = await service.linkTickets(actorFromAdmin(req), req.params.id, linkedTicketId, linkType);
      return sendOk(res, link, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/tickets/:id/links/:linkId', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.deleteTicketLink(_req.params.linkId);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/tickets/bulk', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const ids: string[] = Array.isArray(req.body?.ticketIds) ? req.body.ticketIds.slice(0, 50) : [];
      const patch = req.body?.patch || {};
      const actor = actorFromAdmin(req);
      const updated = [];
      for (const id of ids) {
        try {
          updated.push(await service.updateTicketAdmin(actor, id, patch));
        } catch {
          // continue best effort per ticket
        }
      }
      return sendOk(res, { updatedCount: updated.length, items: updated });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Analytics & CSV Export
  router.get('/analytics', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const rangeDays = Number(req.query.rangeDays || 30);
      const analytics = await repo.getAnalytics(rangeDays);
      return sendOk(res, analytics);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/stats', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const analytics = await repo.getAnalytics(30);
      return sendOk(res, {
        ...analytics,
        inboxEmail: getSupportGmailAddress()
      });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/reports/export.csv', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const rangeDays = Number(req.query.rangeDays || 90);
      const csv = await service.exportTicketsCsv(rangeDays);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="ultra-support-report-${rangeDays}d.csv"`);
      return res.status(200).send(csv);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Real Gmail OAuth Management
  router.get('/gmail/status', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const account = repo.isConfigured() ? await repo.getEmailAccount(getSupportGmailAddress()) : null;
      const syncLogs = repo.isConfigured() ? await repo.listEmailSyncLogs(25) : [];
      return sendOk(res, {
        account: toPublicEmailAccount(account),
        redirectUri: getGmailRedirectUri(),
        syncLogs
      });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/gmail/connect/start', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const user = req.communityUser!;
      const ticket = createGmailOAuthLaunchTicket({ adminUserId: user.uid, adminEmail: user.email });
      const launchUrl = `${getCanonicalAppUrl()}/api/support/gmail/connect/launch?ticket=${encodeURIComponent(ticket)}`;
      return sendOk(res, { launchUrl, redirectUri: getGmailRedirectUri() });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/gmail/sync', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const log = await syncGmailInbox(repo, 'manual');
      return sendOk(res, log);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/gmail/disconnect', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const account = await disconnectGmailAccount(repo);
      return sendOk(res, account);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Customers
  router.get('/customers', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const customers = await repo.listCustomers(typeof req.query.search === 'string' ? req.query.search : undefined);
      return sendOk(res, customers);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.get('/customers/:email', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const email = decodeURIComponent(req.params.email);
      const profile = await repo.getCustomerProfile(email);
      const tickets = await repo.listTickets({ requesterEmail: email, page: 1, pageSize: 50, includeMerged: true });
      return sendOk(res, { profile, tickets: tickets.items });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/customers/:email/notes', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const email = decodeURIComponent(req.params.email);
      const noteText = String(req.body?.noteText || '').trim();
      if (!noteText) return res.status(400).json({ success: false, error: { code: 'EMPTY_NOTE', message: 'Note cannot be empty.' } });
      const note = await repo.addCustomerNote(email, noteText.slice(0, 2000), req.communityUser!.email, req.body?.customerUserId || null);
      return sendOk(res, note, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/customers/:email/tags', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const email = decodeURIComponent(req.params.email);
      const tags = await repo.setCustomerTags(email, Array.isArray(req.body?.tags) ? req.body.tags : [], req.communityUser!.email);
      return sendOk(res, { tags });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Knowledge Base Admin CRUD
  router.post('/kb', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.title || !b.content) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'Title and content are required.' } });
      }
      const article = await repo.createKbArticle({
        slug: b.slug || b.title,
        title: String(b.title).trim(),
        category: String(b.category || 'general').toLowerCase(),
        summary: String(b.summary || b.title).trim(),
        content: String(b.content),
        tags: Array.isArray(b.tags) ? b.tags : [],
        isPublished: b.isPublished !== false,
        isFeatured: Boolean(b.isFeatured),
        relatedSlugs: Array.isArray(b.relatedSlugs) ? b.relatedSlugs : [],
        createdByEmail: req.communityUser!.email
      });
      return sendOk(res, article, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/kb/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await repo.updateKbArticle(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ success: false, error: { code: 'KB_NOT_FOUND', message: 'Article not found.' } });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/kb/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.deleteKbArticle(req.params.id);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Saved Replies CRUD
  router.get('/saved-replies', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await repo.listSavedReplies());
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/saved-replies', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.title || !b.bodyText) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'Title and reply text are required.' } });
      }
      const created = await repo.createSavedReply({
        title: String(b.title).trim(),
        shortcut: b.shortcut ? String(b.shortcut).trim().toLowerCase() : null,
        categorySlug: b.categorySlug || null,
        bodyText: String(b.bodyText),
        isActive: b.isActive !== false,
        createdByEmail: req.communityUser!.email
      });
      return sendOk(res, created, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/saved-replies/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await repo.updateSavedReply(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Saved reply not found.' } });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/saved-replies/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.deleteSavedReply(req.params.id);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Automation Rules CRUD + Dry-Run + Suggested Templates
  router.get('/automation', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await repo.listAutomationRules());
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/automation/seed-defaults', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const existing = await repo.listAutomationRules();
      const existingNames = new Set(existing.map((r) => r.name.toLowerCase()));
      const templates = buildDefaultSuggestedRules(req.communityUser!.email);
      const created = [];
      for (const tpl of templates) {
        if (!existingNames.has(tpl.name.toLowerCase())) {
          created.push(await repo.createAutomationRule(tpl));
        }
      }
      return sendOk(res, { added: created.length, rules: await repo.listAutomationRules() });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/automation', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.name || !b.trigger) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'Rule name and trigger are required.' } });
      }
      const created = await repo.createAutomationRule({
        name: String(b.name).trim(),
        description: String(b.description || '').trim(),
        isEnabled: b.isEnabled !== false,
        priorityOrder: Number(b.priorityOrder || 100),
        trigger: b.trigger,
        matchMode: b.matchMode === 'any' ? 'any' : 'all',
        conditions: Array.isArray(b.conditions) ? b.conditions : [],
        actions: Array.isArray(b.actions) ? b.actions : [],
        createdByEmail: req.communityUser!.email
      });
      return sendOk(res, created, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/automation/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await repo.updateAutomationRule(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Rule not found.' } });
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/automation/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.deleteAutomationRule(req.params.id);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/automation/dry-run', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const rules = await repo.listAutomationRules();
      const b = req.body || {};
      const sampleTicket = {
        id: 'dry-run',
        ticketNumber: 'ULTRA-DRYRUN',
        requesterEmail: String(b.requesterEmail || 'customer@example.com'),
        requesterName: 'Sample Customer',
        requesterVerified: false,
        subject: String(b.subject || ''),
        categorySlug: String(b.categorySlug || 'general'),
        status: (b.status || 'new') as SupportTicketStatus,
        priority: (b.priority || 'normal') as SupportTicketPriority,
        riskLevel: 'low' as const,
        source: (b.source || 'support_centre') as SupportTicketSource,
        tags: [],
        reopenedCount: 0,
        lastMessageAt: new Date().toISOString(),
        unreadByAdmin: true,
        unreadByCustomer: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const plan = runAutomationRules(rules, {
        trigger: b.trigger || 'ticket_created',
        ticket: sampleTicket,
        messageBody: String(b.body || '')
      });
      return sendOk(res, plan);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Notifications (Admin)
  router.get('/notifications', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      return sendOk(res, await repo.listNotifications(req.communityUser!.email, 'admin', req.communityUser!.uid));
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/notifications/:id/read', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.markNotificationRead(req.params.id, req.communityUser!.email, 'admin', req.communityUser!.uid);
      return sendOk(res, { read: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/notifications/read-all', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const count = await repo.markAllNotificationsRead(req.communityUser!.email, 'admin', req.communityUser!.uid);
      return sendOk(res, { markedRead: count });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  // Settings, Categories CRUD & Admin Team Roster
  router.get('/settings', async (_req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const [settings, categories, admins] = await Promise.all([
        repo.getSettings(),
        repo.listCategories(true),
        repo.listAdmins()
      ]);
      return sendOk(res, { settings, categories, admins });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.put('/settings', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const updated = await repo.updateSettings(req.body || {}, req.communityUser!.email);
      return sendOk(res, updated);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/categories', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.name || !b.slug) {
        return res.status(400).json({ success: false, error: { code: 'MISSING_FIELDS', message: 'Category name and slug are required.' } });
      }
      const cat = await repo.upsertCategory(b);
      return sendOk(res, cat, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/categories/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      await repo.deleteCategory(req.params.id);
      return sendOk(res, { deleted: true });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.post('/admins', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const b = req.body || {};
      if (!b.email || !String(b.email).includes('@')) {
        return res.status(400).json({ success: false, error: { code: 'INVALID_EMAIL', message: 'Valid email is required.' } });
      }
      const admin = await repo.upsertAdmin({
        email: b.email,
        displayName: String(b.displayName || 'Support Admin'),
        role: ['owner', 'admin', 'agent'].includes(b.role) ? b.role : 'admin',
        isActive: b.isActive !== false
      });
      return sendOk(res, admin, 201);
    } catch (err) {
      return sendErr(res, err);
    }
  });

  router.delete('/admins/:id', async (req: CommunityAuthenticatedRequest, res: Response) => {
    try {
      const ok = await repo.deleteAdmin(req.params.id);
      return sendOk(res, { deleted: ok });
    } catch (err) {
      return sendErr(res, err);
    }
  });

  return router;
}

export const supportApiRouter = createSupportApiRouter(defaultSupportRepository);
