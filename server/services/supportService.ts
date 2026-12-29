// Core ULTRA+ Support Desk Domain Service
// Enforces authorization, IDOR protection, internal note isolation, guest token hashing,
// deterministic automation, attachment validation, merge/link, CSAT, and CSV safety.

import crypto from 'crypto';
import {
  SUPPORT_INBOX_EMAIL,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  type FeroEscalationPreviewResult,
  type FeroEscalationRecord,
  type FeroSupportConversation,
  type SupportMessage,
  type SupportTicket,
  type SupportTicketDetailResult,
  type SupportTicketLinkType,
  type SupportTicketPriority,
  type SupportTicketSource,
  type SupportTicketStatus
} from '../../src/types/support';
import {
  generateFeroEscalationSummary,
  type FeroAiChatFn
} from './feroSupportService';
import { runAutomationRules } from './supportAutomation';
import {
  escapeCsvCell,
  generateOpaqueToken,
  hashTokenSha256,
  isValidEmail,
  normalizeEmail,
  normalizeEmailSubject,
  validateAttachmentBuffer
} from './supportCrypto';
import { attachSignedUrls, getSupportGmailAddress, sendGmailReply } from './gmailOAuthService';
import type { SupportRepository } from './supportRepository';

export interface SupportActor {
  kind: 'admin' | 'customer' | 'guest';
  userId?: string;
  email: string;
  displayName: string;
  emailVerified?: boolean;
  guestTicketId?: string;
}

export interface IncomingAttachmentInput {
  filename: string;
  mimeType: string;
  base64Data: string;
}

function makeHttpError(statusCode: number, code: string, message: string): Error {
  const err = new Error(message);
  (err as any).statusCode = statusCode;
  (err as any).code = code;
  return err;
}

export function canActorAccessTicket(actor: SupportActor, ticket: SupportTicket): boolean {
  if (actor.kind === 'admin') return true;
  if (actor.kind === 'guest') {
    return Boolean(actor.guestTicketId && actor.guestTicketId === ticket.id);
  }
  if (actor.kind === 'customer') {
    if (ticket.userId && actor.userId && ticket.userId === actor.userId) return true;
    if (actor.emailVerified && ticket.requesterEmail === normalizeEmail(actor.email)) return true;
  }
  return false;
}

export function canActorAccessFeroConversation(
  actor: { kind: 'admin' | 'customer' | 'guest'; userId?: string; guestTokenHash?: string },
  conv: FeroSupportConversation
): boolean {
  if (actor.kind === 'admin' && conv.escalatedTicketId) return true;
  if (actor.kind === 'customer' && actor.userId && conv.userId === actor.userId) return true;
  if (actor.kind === 'guest' && actor.guestTokenHash && conv.guestTokenHash === actor.guestTokenHash) return true;
  return false;
}

export function createSupportDomainService(repo: SupportRepository) {
  async function saveAttachments(params: {
    ticketId: string;
    messageId: string;
    actor: SupportActor;
    isInternal: boolean;
    attachments: IncomingAttachmentInput[];
  }) {
    if (!params.attachments || params.attachments.length === 0) return [];
    const settings = await repo.getSettings();
    if (params.attachments.length > settings.maxAttachmentsPerMessage) {
      throw makeHttpError(
        400,
        'TOO_MANY_ATTACHMENTS',
        `Maximum ${settings.maxAttachmentsPerMessage} attachments per message.`
      );
    }

    const stored = [];
    for (const item of params.attachments) {
      const cleanedB64 = String(item.base64Data || '').replace(/^data:[^;]+;base64,/, '');
      const buf = Buffer.from(cleanedB64, 'base64');
      const check = validateAttachmentBuffer({
        filename: item.filename,
        mimeType: item.mimeType,
        buffer: buf,
        maxBytes: settings.maxAttachmentBytes,
        allowedMimes: settings.allowedAttachmentMimes
      });
      if (check.valid === false) {
        throw makeHttpError(400, 'INVALID_ATTACHMENT', check.reason);
      }
      const storagePath = `${params.ticketId}/${params.messageId}/${crypto.randomUUID()}_${check.safeFilename}`;
      await repo.uploadAttachmentObject(storagePath, check.detectedMime, buf);
      const saved = await repo.addAttachment({
        ticketId: params.ticketId,
        messageId: params.messageId,
        uploadedByUserId: params.actor.userId || null,
        uploaderEmail: params.actor.email,
        originalFilename: item.filename.slice(0, 200),
        safeFilename: check.safeFilename,
        storagePath,
        mimeType: check.detectedMime,
        sizeBytes: buf.length,
        isInternal: params.isInternal
      });
      stored.push(saved);
    }
    return stored;
  }

  return {
    async createTicket(params: {
      requesterEmail: string;
      requesterName: string;
      requesterUserId?: string | null;
      requesterVerified?: boolean;
      subject: string;
      bodyText: string;
      categorySlug?: string;
      priority?: SupportTicketPriority;
      source?: SupportTicketSource;
      contentRef?: string | null;
      pageUrl?: string | null;
      emailOptIn?: boolean;
      attachments?: IncomingAttachmentInput[];
    }) {
      const email = normalizeEmail(params.requesterEmail);
      if (!isValidEmail(email)) {
        throw makeHttpError(400, 'INVALID_EMAIL', 'Please enter a valid email address.');
      }
      const subject = String(params.subject || '').trim().slice(0, 200);
      const bodyText = String(params.bodyText || '').trim().slice(0, 20_000);
      if (!subject || subject.length < 3) {
        throw makeHttpError(400, 'INVALID_SUBJECT', 'Subject must be at least 3 characters.');
      }
      if (!bodyText || bodyText.length < 10) {
        throw makeHttpError(400, 'INVALID_MESSAGE', 'Please describe your issue in at least 10 characters.');
      }

      const settings = await repo.getSettings();
      const categories = await repo.listCategories(true);
      const requestedCategory = String(params.categorySlug || 'general').trim().toLowerCase();
      const cat = categories.find((c) => c.slug === requestedCategory);
      const categorySlug = cat ? cat.slug : 'general';
      const defaultPriority: SupportTicketPriority = params.priority && (SUPPORT_PRIORITIES as readonly string[]).includes(params.priority)
        ? params.priority
        : cat?.defaultPriority || 'normal';
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      let resolvedEmailOptIn = Boolean(params.emailOptIn);
      if (params.requesterUserId && params.emailOptIn === undefined) {
        const prefs = await repo.getCustomerPreferences(params.requesterUserId).catch(() => null);
        if (prefs) resolvedEmailOptIn = prefs.emailOptIn;
      }

      const recentDup = await repo.findRecentDuplicateTicket(email, normalizeEmailSubject(subject), 24);
      let ticket = await repo.createTicket({
        userId: params.requesterUserId || null,
        requesterEmail: email,
        requesterName: String(params.requesterName || email.split('@')[0]).trim().slice(0, 120),
        requesterVerified: Boolean(params.requesterVerified),
        subject,
        categorySlug,
        status: 'new',
        priority: defaultPriority,
        riskLevel: defaultPriority === 'critical' ? 'critical' : defaultPriority === 'urgent' ? 'high' : 'low',
        source: params.source || 'support_centre',
        assigneeEmail: cat?.defaultAssigneeEmail || null,
        assigneeName: cat?.defaultAssigneeEmail ? cat.defaultAssigneeEmail.split('@')[0] : null,
        tags: [],
        contentRef: params.contentRef ? String(params.contentRef).slice(0, 200) : null,
        pageUrl: params.pageUrl ? String(params.pageUrl).slice(0, 400) : null,
        emailSubjectNormalized: normalizeEmailSubject(subject),
        slaFirstResponseDue: new Date(nowMs + (settings.slaFirstResponseMinutes[defaultPriority] || 480) * 60_000).toISOString(),
        slaResolutionDue: new Date(nowMs + (settings.slaResolutionMinutes[defaultPriority] || 2880) * 60_000).toISOString(),
        reopenedCount: 0,
        lastMessagePreview: bodyText.slice(0, 180),
        lastMessageAt: nowIso,
        lastCustomerReplyAt: nowIso,
        unreadByAdmin: true,
        unreadByCustomer: false,
        emailOptIn: resolvedEmailOptIn
      });

      const msg = await repo.addMessage({
        ticketId: ticket.id,
        senderType: 'customer',
        senderUserId: params.requesterUserId || null,
        senderName: ticket.requesterName,
        senderEmail: email,
        bodyText,
        visibility: 'public',
        channel: 'web',
        deliveryStatus: 'stored'
      });

      if (params.attachments && params.attachments.length > 0) {
        await saveAttachments({
          ticketId: ticket.id,
          messageId: msg.id,
          actor: {
            kind: params.requesterUserId ? 'customer' : 'guest',
            userId: params.requesterUserId || undefined,
            email,
            displayName: ticket.requesterName
          },
          isInternal: false,
          attachments: params.attachments
        });
      }

      // Run deterministic automation rules
      const rules = await repo.listAutomationRules();
      const plan = runAutomationRules(rules, {
        trigger: 'ticket_created',
        ticket,
        messageBody: bodyText,
        recentDuplicateTicket: recentDup
      });
      if (Object.keys(plan.ticketPatch).length > 0) {
        ticket = (await repo.updateTicket(ticket.id, plan.ticketPatch)) || ticket;
      }
      for (const ruleId of plan.matchedRuleIds) await repo.recordRuleTriggered(ruleId);
      for (const ev of plan.events) {
        await repo.addEvent({
          ticketId: ticket.id,
          eventType: 'automation',
          actorEmail: 'system@ultraplus',
          actorRole: 'automation',
          summary: ev
        });
      }

      await repo.addEvent({
        ticketId: ticket.id,
        eventType: 'ticket_created',
        actorUserId: params.requesterUserId || null,
        actorEmail: email,
        actorRole: params.requesterUserId ? 'customer' : 'guest',
        summary: `Ticket created via ${ticket.source}`
      });

      if (settings.notifyAdminsOnNewTicket || (settings.notifyAdminsOnUrgentTicket && ['urgent', 'critical'].includes(ticket.priority)) || plan.notifyAdmins) {
        await repo.createNotification({
          recipientEmail: getSupportGmailAddress(),
          recipientRole: 'admin',
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          type: plan.notifyAdmins ? 'automation_alert' : 'new_ticket',
          title: `New ticket ${ticket.ticketNumber} (${ticket.priority})`,
          body: plan.notifyReason || `${ticket.requesterName}: ${ticket.subject}`.slice(0, 180),
          dedupeKey: `ticket_created:${ticket.id}`
        });
      }

      // Optional guest access token (stored as SHA-256 hash; raw token returned once to the creator)
      let guestAccessToken: string | undefined;
      if (!params.requesterUserId) {
        guestAccessToken = generateOpaqueToken(32);
        await repo.createGuestToken({
          ticketId: ticket.id,
          email,
          tokenHash: hashTokenSha256(guestAccessToken),
          expiresAt: new Date(nowMs + 30 * 86_400_000).toISOString()
        });
      }

      return { ticket, initialMessage: msg, guestAccessToken, inboxEmail: SUPPORT_INBOX_EMAIL };
    },

    async verifyGuestAccess(ticketNumberOrId: string, rawToken: string): Promise<{ ticket: SupportTicket; tokenHash: string }> {
      if (!rawToken || rawToken.length < 20) {
        throw makeHttpError(401, 'INVALID_GUEST_TOKEN', 'A valid guest access token is required.');
      }
      const tokenHash = hashTokenSha256(rawToken.trim());
      const rec = await repo.findGuestTokenByHash(tokenHash);
      if (!rec || rec.revokedAt) {
        throw makeHttpError(401, 'INVALID_GUEST_TOKEN', 'This support access link is invalid or revoked.');
      }
      if (new Date(rec.expiresAt).getTime() < Date.now()) {
        throw makeHttpError(401, 'GUEST_TOKEN_EXPIRED', 'This support access link has expired.');
      }
      const ticket =
        (await repo.getTicketById(rec.ticketId)) || (await repo.getTicketByNumber(ticketNumberOrId));
      if (!ticket || ticket.id !== rec.ticketId) {
        throw makeHttpError(403, 'FORBIDDEN', 'Token does not match this support ticket.');
      }
      await repo.touchGuestToken(rec.id);
      return { ticket, tokenHash };
    },

    async getTicketDetail(actor: SupportActor, idOrNumber: string): Promise<SupportTicketDetailResult> {
      const ticket =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNumber)
          ? await repo.getTicketById(idOrNumber)
          : (await repo.getTicketByNumber(idOrNumber)) || (await repo.getTicketById(idOrNumber));

      if (!ticket) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Support ticket not found.');
      if (!canActorAccessTicket(actor, ticket)) {
        throw makeHttpError(403, 'FORBIDDEN', 'You do not have permission to view this support ticket.');
      }

      const includeInternal = actor.kind === 'admin';
      const [messages, rawAttachments, events, links, customer, escalation] = await Promise.all([
        repo.listMessages(ticket.id, includeInternal),
        repo.listAttachments(ticket.id, includeInternal),
        includeInternal ? repo.listEvents(ticket.id) : Promise.resolve([]),
        includeInternal ? repo.listTicketLinks(ticket.id) : Promise.resolve([]),
        includeInternal ? repo.getCustomerProfile(ticket.requesterEmail) : Promise.resolve(null),
        includeInternal && (ticket.source === 'fero_ai_escalation' || ticket.feroConversationId)
          ? repo.getFeroEscalationByTicketId(ticket.id)
          : Promise.resolve(null)
      ]);
      const attachments = await attachSignedUrls(repo, rawAttachments);

      // Mark read for the viewing party
      if (actor.kind === 'admin' && ticket.unreadByAdmin) {
        await repo.updateTicket(ticket.id, { unreadByAdmin: false });
      } else if (actor.kind !== 'admin' && ticket.unreadByCustomer) {
        await repo.updateTicket(ticket.id, { unreadByCustomer: false });
      }

      return { ticket, messages, attachments, events, links, customer, escalation };
    },

    async addReply(params: {
      actor: SupportActor;
      ticketId: string;
      bodyText: string;
      visibility?: 'public' | 'internal';
      sendEmail?: boolean;
      ccEmail?: string;
      idempotencyKey?: string;
      attachments?: IncomingAttachmentInput[];
      savedReplyId?: string;
    }): Promise<{ message: SupportMessage; ticket: SupportTicket; emailWarning?: string | null }> {
      const ticket = await repo.getTicketById(params.ticketId);
      if (!ticket) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Support ticket not found.');
      if (!canActorAccessTicket(params.actor, ticket)) {
        throw makeHttpError(403, 'FORBIDDEN', 'You do not have permission to reply to this ticket.');
      }

      const bodyText = String(params.bodyText || '').trim().slice(0, 20_000);
      if (!bodyText) throw makeHttpError(400, 'EMPTY_MESSAGE', 'Reply message cannot be empty.');

      // Customers and guests can NEVER create internal notes
      const visibility: 'public' | 'internal' =
        params.actor.kind === 'admin' && params.visibility === 'internal' ? 'internal' : 'public';

      if (params.idempotencyKey) {
        const dup = await repo.findMessageByIdempotencyKey(ticket.id, params.idempotencyKey);
        if (dup) {
          return { message: dup, ticket, emailWarning: null };
        }
      }

      const wantEmail =
        params.actor.kind === 'admin' && visibility === 'public' && Boolean(params.sendEmail);

      let msg = await repo.addMessage({
        ticketId: ticket.id,
        senderType: params.actor.kind === 'admin' ? 'admin' : 'customer',
        senderUserId: params.actor.userId || null,
        senderName: params.actor.displayName,
        senderEmail: normalizeEmail(params.actor.email),
        bodyText,
        visibility,
        channel: wantEmail ? 'email' : 'web',
        emailTo: wantEmail ? ticket.requesterEmail : null,
        emailCc: wantEmail && params.ccEmail ? params.ccEmail : null,
        emailSubject: wantEmail
          ? ticket.subject.toLowerCase().startsWith('re:')
            ? ticket.subject
            : `Re: [${ticket.ticketNumber}] ${ticket.subject}`
          : null,
        deliveryStatus: wantEmail ? 'pending_email' : 'stored',
        idempotencyKey: params.idempotencyKey || null
      });

      const uploadedAttachments =
        params.attachments && params.attachments.length > 0
          ? await saveAttachments({
              ticketId: ticket.id,
              messageId: msg.id,
              actor: params.actor,
              isInternal: visibility === 'internal',
              attachments: params.attachments
            })
          : [];

      let emailWarning: string | null = null;
      let updatedTicket = ticket;

      if (wantEmail) {
        try {
          const allMsgs = await repo.listMessages(ticket.id, false);
          const lastEmailMsg = [...allMsgs]
            .reverse()
            .find((m) => m.id !== msg.id && m.rfcMessageId);
          const sendAttachments = (params.attachments || []).map((a) => ({
            filename: a.filename,
            mimeType: a.mimeType,
            buffer: Buffer.from(String(a.base64Data || '').replace(/^data:[^;]+;base64,/, ''), 'base64')
          }));
          const sent = await sendGmailReply(repo, {
            toEmail: ticket.requesterEmail,
            ccEmail: params.ccEmail,
            subject: msg.emailSubject || `Re: [${ticket.ticketNumber}] ${ticket.subject}`,
            bodyText,
            gmailThreadId: ticket.gmailThreadId,
            inReplyTo: lastEmailMsg?.rfcMessageId || null,
            referencesHeader: lastEmailMsg?.referencesHeader || lastEmailMsg?.rfcMessageId || null,
            attachments: sendAttachments,
            ticketId: ticket.id,
            messageRecord: msg
          });
          msg =
            (await repo.updateMessage(msg.id, {
              deliveryStatus: 'sent',
              gmailMessageId: sent.gmailMessageId,
              gmailThreadId: sent.gmailThreadId
            })) || msg;
          if (!ticket.gmailThreadId && sent.gmailThreadId) {
            updatedTicket = (await repo.updateTicket(ticket.id, { gmailThreadId: sent.gmailThreadId })) || updatedTicket;
          }
        } catch (err: any) {
          emailWarning = err?.message || 'Gmail send failed. Reply was saved internally in the ticket.';
          msg =
            (await repo.updateMessage(msg.id, {
              deliveryStatus: 'failed',
              deliveryError: emailWarning
            })) || msg;
        }
      }

      if (params.savedReplyId && params.actor.kind === 'admin') {
        await repo.incrementSavedReplyUsage(params.savedReplyId);
      }

      const nowIso = new Date().toISOString();
      if (params.actor.kind === 'admin') {
        if (visibility === 'public') {
          updatedTicket =
            (await repo.updateTicket(ticket.id, {
              status: ticket.status === 'new' ? 'waiting_customer' : ticket.status,
              firstRespondedAt: ticket.firstRespondedAt || nowIso,
              lastAdminReplyAt: nowIso,
              lastMessageAt: nowIso,
              lastMessagePreview: bodyText.slice(0, 180),
              unreadByAdmin: false,
              unreadByCustomer: true
            })) || updatedTicket;

          const settings = await repo.getSettings();
          if (settings.notifyCustomersOnReply) {
            await repo.createNotification({
              recipientUserId: ticket.userId || null,
              recipientEmail: ticket.requesterEmail,
              recipientRole: 'customer',
              ticketId: ticket.id,
              ticketNumber: ticket.ticketNumber,
              type: 'admin_reply',
              title: `New reply on ${ticket.ticketNumber}`,
              body: `${params.actor.displayName}: ${bodyText.slice(0, 160)}`,
              dedupeKey: `admin_reply:${msg.id}`
            });
          }
        }
        await repo.addEvent({
          ticketId: ticket.id,
          eventType: visibility === 'internal' ? 'internal_note_added' : wantEmail ? 'email_reply_sent' : 'admin_reply_sent',
          actorUserId: params.actor.userId || null,
          actorEmail: params.actor.email,
          actorRole: 'admin',
          summary:
            visibility === 'internal'
              ? `Internal note added by ${params.actor.displayName}`
              : emailWarning
                ? `Public reply saved (email failed: ${emailWarning})`
                : wantEmail
                  ? `Email reply sent to ${ticket.requesterEmail}`
                  : `Public reply sent by ${params.actor.displayName}`
        });
      } else {
        // Customer / guest reply triggers reopen automation
        const rules = await repo.listAutomationRules();
        const plan = runAutomationRules(rules, {
          trigger: 'customer_replied',
          ticket: updatedTicket,
          messageBody: bodyText
        });
        updatedTicket =
          (await repo.updateTicket(ticket.id, {
            ...plan.ticketPatch,
            lastCustomerReplyAt: nowIso,
            lastMessageAt: nowIso,
            lastMessagePreview: bodyText.slice(0, 180),
            unreadByAdmin: true,
            unreadByCustomer: false
          })) || updatedTicket;
        for (const rId of plan.matchedRuleIds) await repo.recordRuleTriggered(rId);
        await repo.addEvent({
          ticketId: ticket.id,
          eventType: 'customer_reply',
          actorUserId: params.actor.userId || null,
          actorEmail: params.actor.email,
          actorRole: params.actor.kind,
          summary: `Customer reply received (${ticket.ticketNumber})`
        });
        await repo.createNotification({
          recipientEmail: getSupportGmailAddress(),
          recipientRole: 'admin',
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
          type: 'customer_reply',
          title: `Customer replied on ${ticket.ticketNumber}`,
          body: `${params.actor.displayName}: ${bodyText.slice(0, 160)}`,
          dedupeKey: `customer_reply:${msg.id}`
        });
      }

      return {
        message: { ...msg, attachments: await attachSignedUrls(repo, uploadedAttachments) },
        ticket: updatedTicket,
        emailWarning
      };
    },

    async updateTicketAdmin(
      actor: SupportActor,
      ticketId: string,
      patch: {
        status?: SupportTicketStatus;
        priority?: SupportTicketPriority;
        categorySlug?: string;
        assigneeEmail?: string | null;
        assigneeName?: string | null;
        tags?: string[];
      }
    ): Promise<SupportTicket> {
      if (actor.kind !== 'admin') throw makeHttpError(403, 'FORBIDDEN', 'Administrator access required.');
      const cur = await repo.getTicketById(ticketId);
      if (!cur) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');

      const dbPatch: Partial<SupportTicket> = {};
      const changes: string[] = [];
      const nowIso = new Date().toISOString();

      if (patch.status && (SUPPORT_STATUSES as readonly string[]).includes(patch.status) && patch.status !== cur.status) {
        dbPatch.status = patch.status;
        if (patch.status === 'resolved') dbPatch.resolvedAt = cur.resolvedAt || nowIso;
        if (patch.status === 'closed') dbPatch.closedAt = cur.closedAt || nowIso;
        if ((cur.status === 'resolved' || cur.status === 'closed') && ['open', 'in_progress'].includes(patch.status)) {
          dbPatch.reopenedCount = (cur.reopenedCount || 0) + 1;
          dbPatch.resolvedAt = null;
          dbPatch.closedAt = null;
        }
        changes.push(`status ${cur.status} → ${patch.status}`);
      }
      if (patch.priority && (SUPPORT_PRIORITIES as readonly string[]).includes(patch.priority) && patch.priority !== cur.priority) {
        dbPatch.priority = patch.priority;
        dbPatch.riskLevel = patch.priority === 'critical' ? 'critical' : patch.priority === 'urgent' ? 'high' : 'low';
        changes.push(`priority ${cur.priority} → ${patch.priority}`);
      }
      if (patch.categorySlug && patch.categorySlug !== cur.categorySlug) {
        dbPatch.categorySlug = patch.categorySlug;
        changes.push(`category → ${patch.categorySlug}`);
      }
      if (patch.assigneeEmail !== undefined) {
        const nextEmail = patch.assigneeEmail ? normalizeEmail(patch.assigneeEmail) : null;
        if (nextEmail !== (cur.assigneeEmail || null)) {
          dbPatch.assigneeEmail = nextEmail;
          dbPatch.assigneeName = patch.assigneeName ?? (nextEmail ? nextEmail.split('@')[0] : null);
          changes.push(nextEmail ? `assigned to ${nextEmail}` : 'unassigned');
          if (nextEmail) {
            await repo.createNotification({
              recipientEmail: nextEmail,
              recipientRole: 'admin',
              ticketId: cur.id,
              ticketNumber: cur.ticketNumber,
              type: 'ticket_assigned',
              title: `Assigned ${cur.ticketNumber}`,
              body: `${actor.displayName} assigned "${cur.subject}" to you.`,
              dedupeKey: `assign:${cur.id}:${nextEmail}:${Date.now()}`
            });
          }
        }
      }
      if (Array.isArray(patch.tags)) {
        const cleanTags = Array.from(new Set(patch.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean))).slice(0, 20);
        dbPatch.tags = cleanTags;
        changes.push(`tags updated (${cleanTags.length})`);
      }

      const updated = (await repo.updateTicket(ticketId, dbPatch)) || cur;
      if (changes.length > 0) {
        await repo.addEvent({
          ticketId,
          eventType: 'ticket_updated',
          actorUserId: actor.userId || null,
          actorEmail: actor.email,
          actorRole: 'admin',
          summary: `Updated: ${changes.join(', ')}`
        });
      }
      return updated;
    },

    async mergeTickets(actor: SupportActor, sourceId: string, targetId: string) {
      if (actor.kind !== 'admin') throw makeHttpError(403, 'FORBIDDEN', 'Administrator access required.');
      if (sourceId === targetId) throw makeHttpError(400, 'SELF_MERGE', 'Cannot merge a ticket into itself.');
      const [source, target] = await Promise.all([repo.getTicketById(sourceId), repo.getTicketById(targetId)]);
      if (!source || !target) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'One or both tickets were not found.');
      if (source.mergedIntoTicketId) throw makeHttpError(409, 'ALREADY_MERGED', 'Source ticket is already merged.');

      await repo.updateTicket(source.id, {
        status: 'closed',
        mergedIntoTicketId: target.id,
        closedAt: new Date().toISOString()
      });
      await repo.addTicketLink({
        ticketId: target.id,
        linkedTicketId: source.id,
        linkType: 'duplicate',
        createdByEmail: actor.email
      });
      await repo.addMessage({
        ticketId: target.id,
        senderType: 'system',
        senderName: 'Support System',
        senderEmail: 'system@ultraplus',
        bodyText: `Merged duplicate ticket ${source.ticketNumber} ("${source.subject}") into this conversation.`,
        visibility: 'internal',
        channel: 'system',
        deliveryStatus: 'stored'
      });
      await repo.addEvent({
        ticketId: target.id,
        eventType: 'ticket_merged',
        actorEmail: actor.email,
        actorRole: 'admin',
        summary: `Merged ${source.ticketNumber} into ${target.ticketNumber}`
      });
      await repo.addEvent({
        ticketId: source.id,
        eventType: 'ticket_merged_into',
        actorEmail: actor.email,
        actorRole: 'admin',
        summary: `Closed and merged into ${target.ticketNumber}`
      });
      return { source: await repo.getTicketById(source.id), target: await repo.getTicketById(target.id) };
    },

    async linkTickets(actor: SupportActor, ticketId: string, linkedTicketId: string, linkType: SupportTicketLinkType) {
      if (actor.kind !== 'admin') throw makeHttpError(403, 'FORBIDDEN', 'Administrator access required.');
      if (ticketId === linkedTicketId) throw makeHttpError(400, 'SELF_LINK', 'Cannot link a ticket to itself.');
      const [a, b] = await Promise.all([repo.getTicketById(ticketId), repo.getTicketById(linkedTicketId)]);
      if (!a || !b) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
      const link = await repo.addTicketLink({
        ticketId: a.id,
        linkedTicketId: b.id,
        linkType,
        createdByEmail: actor.email
      });
      await repo.addEvent({
        ticketId: a.id,
        eventType: 'ticket_linked',
        actorEmail: actor.email,
        actorRole: 'admin',
        summary: `Linked ${b.ticketNumber} as ${linkType}`
      });
      return link;
    },

    async reopenTicketCustomer(actor: SupportActor, ticketId: string, reason?: string) {
      const ticket = await repo.getTicketById(ticketId);
      if (!ticket) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
      if (!canActorAccessTicket(actor, ticket)) throw makeHttpError(403, 'FORBIDDEN', 'Access denied.');
      const updated = await repo.updateTicket(ticket.id, {
        status: 'open',
        reopenedCount: (ticket.reopenedCount || 0) + 1,
        resolvedAt: null,
        closedAt: null,
        unreadByAdmin: true
      });
      await repo.addEvent({
        ticketId: ticket.id,
        eventType: 'ticket_reopened',
        actorEmail: actor.email,
        actorRole: actor.kind,
        summary: reason ? `Reopened by customer: ${reason.slice(0, 140)}` : 'Reopened by customer'
      });
      return updated!;
    },

    async submitCsat(actor: SupportActor, ticketId: string, score: number, comment?: string) {
      const ticket = await repo.getTicketById(ticketId);
      if (!ticket) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
      if (!canActorAccessTicket(actor, ticket)) throw makeHttpError(403, 'FORBIDDEN', 'Access denied.');
      const cleanScore = Math.round(Number(score));
      if (!Number.isFinite(cleanScore) || cleanScore < 1 || cleanScore > 5) {
        throw makeHttpError(400, 'INVALID_CSAT', 'Satisfaction rating must be between 1 and 5.');
      }
      const updated = await repo.updateTicket(ticket.id, {
        csatScore: cleanScore,
        csatComment: comment ? String(comment).trim().slice(0, 1000) : null,
        csatSubmittedAt: new Date().toISOString()
      });
      await repo.addEvent({
        ticketId: ticket.id,
        eventType: 'csat_submitted',
        actorEmail: actor.email,
        actorRole: actor.kind,
        summary: `Customer submitted satisfaction rating: ${cleanScore}/5`
      });
      return updated!;
    },

    async closeTicketAdmin(actor: SupportActor, ticketId: string, reason?: string): Promise<SupportTicket> {
      if (actor.kind !== 'admin') throw makeHttpError(403, 'FORBIDDEN', 'Administrator access required.');
      const cur = await repo.getTicketById(ticketId);
      if (!cur) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
      const nowIso = new Date().toISOString();
      const updated =
        (await repo.updateTicket(ticketId, {
          status: 'closed',
          closedAt: nowIso,
          unreadByCustomer: true,
          unreadByAdmin: false
        })) || cur;
      await repo.addEvent({
        ticketId,
        eventType: 'ticket_closed',
        actorUserId: actor.userId || null,
        actorEmail: actor.email,
        actorRole: 'admin',
        summary: reason ? `Ticket closed by ${actor.displayName}: ${reason.slice(0, 140)}` : `Ticket closed by ${actor.displayName}`
      });
      await repo.createNotification({
        recipientUserId: cur.userId || null,
        recipientEmail: cur.requesterEmail,
        recipientRole: 'customer',
        ticketId: cur.id,
        ticketNumber: cur.ticketNumber,
        type: 'status_changed',
        title: `Ticket ${cur.ticketNumber} closed`,
        body: reason ? `Closed by support: ${reason.slice(0, 140)}` : 'Your support ticket has been closed. You can reopen it if you still need help.',
        dedupeKey: `ticket_closed:${cur.id}:${nowIso}`
      });
      return updated;
    },

    async reopenTicketAdmin(actor: SupportActor, ticketId: string, reason?: string): Promise<SupportTicket> {
      if (actor.kind !== 'admin') throw makeHttpError(403, 'FORBIDDEN', 'Administrator access required.');
      const cur = await repo.getTicketById(ticketId);
      if (!cur) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Ticket not found.');
      const nowIso = new Date().toISOString();
      const updated =
        (await repo.updateTicket(ticketId, {
          status: 'open',
          reopenedCount: (cur.reopenedCount || 0) + 1,
          resolvedAt: null,
          closedAt: null,
          unreadByAdmin: false,
          unreadByCustomer: true
        })) || cur;
      await repo.addEvent({
        ticketId,
        eventType: 'ticket_reopened',
        actorUserId: actor.userId || null,
        actorEmail: actor.email,
        actorRole: 'admin',
        summary: reason ? `Ticket reopened by ${actor.displayName}: ${reason.slice(0, 140)}` : `Ticket reopened by ${actor.displayName}`
      });
      await repo.createNotification({
        recipientUserId: cur.userId || null,
        recipientEmail: cur.requesterEmail,
        recipientRole: 'customer',
        ticketId: cur.id,
        ticketNumber: cur.ticketNumber,
        type: 'status_changed',
        title: `Ticket ${cur.ticketNumber} reopened`,
        body: reason ? `Reopened by support: ${reason.slice(0, 140)}` : 'Your support ticket has been reopened for further follow-up.',
        dedupeKey: `ticket_reopened:${cur.id}:${nowIso}`
      });
      return updated;
    },

    async previewFeroEscalation(params: {
      conversationId: string;
      actor: { kind: 'admin' | 'customer' | 'guest'; userId?: string; email?: string; guestTokenHash?: string };
      reason?: string;
      aiCall?: FeroAiChatFn;
    }): Promise<FeroEscalationPreviewResult> {
      const conv = await repo.getFeroConversationById(params.conversationId);
      if (!conv) throw makeHttpError(404, 'CONVERSATION_NOT_FOUND', 'FERO conversation not found.');
      if (!canActorAccessFeroConversation(params.actor, conv)) {
        throw makeHttpError(403, 'FORBIDDEN', 'You do not have access to this conversation.');
      }
      const messages = await repo.listFeroMessages(conv.id, 100);
      const summary = await generateFeroEscalationSummary({
        messages,
        customReason: params.reason,
        aiCall: params.aiCall
      });
      const openTickets = await repo.findOpenTicketsForCustomer(
        params.actor.userId || conv.userId || null,
        params.actor.email || conv.requesterEmail || null
      );
      return {
        summary,
        existingOpenTickets: openTickets.map((t) => ({
          id: t.id,
          ticketNumber: t.ticketNumber,
          subject: t.subject,
          status: t.status,
          updatedAt: t.updatedAt
        }))
      };
    },

    async escalateFeroConversation(params: {
      conversationId: string;
      actor: { kind: 'customer' | 'guest'; userId?: string; email: string; displayName: string; emailVerified?: boolean; guestTokenHash?: string };
      consentConfirmed: boolean;
      reason?: string;
      emailOptIn?: boolean;
      continueExistingTicketId?: string | null;
      overrideSubject?: string;
      overrideCategorySlug?: string;
      aiCall?: FeroAiChatFn;
    }): Promise<{
      ticket: SupportTicket;
      escalation: FeroEscalationRecord;
      conversation: FeroSupportConversation;
      guestAccessToken?: string;
      continuedExisting: boolean;
    }> {
      if (!params.consentConfirmed) {
        throw makeHttpError(
          400,
          'CONSENT_REQUIRED',
          'Please confirm consent before sharing your FERO conversation summary with human support.'
        );
      }

      const conv = await repo.getFeroConversationById(params.conversationId);
      if (!conv) throw makeHttpError(404, 'CONVERSATION_NOT_FOUND', 'FERO conversation not found.');
      if (!canActorAccessFeroConversation(params.actor, conv)) {
        throw makeHttpError(403, 'FORBIDDEN', 'You do not have access to escalate this conversation.');
      }

      const email = normalizeEmail(params.actor.email || conv.requesterEmail || '');
      if (!isValidEmail(email)) {
        throw makeHttpError(400, 'INVALID_EMAIL', 'Please provide a valid email address so support can respond.');
      }

      const messages = await repo.listFeroMessages(conv.id, 100);
      const summary = await generateFeroEscalationSummary({
        messages,
        customReason: params.reason,
        aiCall: params.aiCall
      });
      const nowIso = new Date().toISOString();
      const summaryTextBlock = [
        `[FERO AI Escalation Summary]`,
        `Reason: ${summary.escalationReason}`,
        ``,
        `Customer problem:`,
        summary.customerProblem,
        ``,
        `FERO AI understanding:`,
        summary.aiUnderstanding,
        ``,
        `Troubleshooting steps attempted:`,
        ...summary.stepsAttempted.map((s) => `- ${s}`),
        ``,
        `Results: ${summary.stepResults}`,
        `Error / device details: ${summary.errorDetails}`
      ].join('\n');

      // Resolve customer's email opt-in preference honestly
      let resolvedEmailOptIn = Boolean(params.emailOptIn);
      if (params.actor.userId && params.emailOptIn === undefined) {
        const prefs = await repo.getCustomerPreferences(params.actor.userId).catch(() => null);
        if (prefs) resolvedEmailOptIn = prefs.emailOptIn;
      }

      let ticket: SupportTicket;
      let guestAccessToken: string | undefined;
      let continuedExisting = false;

      if (params.continueExistingTicketId) {
        const existing = await repo.getTicketById(params.continueExistingTicketId);
        if (!existing) throw makeHttpError(404, 'TICKET_NOT_FOUND', 'Selected existing ticket was not found.');
        const supportActor: SupportActor = {
          kind: params.actor.kind,
          userId: params.actor.userId,
          email,
          displayName: params.actor.displayName,
          emailVerified: params.actor.emailVerified
        };
        if (!canActorAccessTicket(supportActor, existing)) {
          throw makeHttpError(403, 'FORBIDDEN', 'You do not have permission to update that ticket.');
        }
        continuedExisting = true;
        ticket =
          (await repo.updateTicket(existing.id, {
            feroConversationId: conv.id,
            escalationSummary: summaryTextBlock.slice(0, 4000),
            escalationReason: summary.escalationReason,
            escalatedAt: nowIso,
            status: existing.status === 'resolved' || existing.status === 'closed' ? 'open' : existing.status,
            lastMessageAt: nowIso,
            lastMessagePreview: `FERO escalation added: ${summary.customerProblem.slice(0, 140)}`,
            unreadByAdmin: true
          })) || existing;
      } else {
        const settings = await repo.getSettings();
        const categories = await repo.listCategories(true);
        const requestedCat = (params.overrideCategorySlug || summary.suggestedCategorySlug || 'general').toLowerCase();
        const cat = categories.find((c) => c.slug === requestedCat);
        const categorySlug = cat ? cat.slug : 'general';
        const priority: SupportTicketPriority =
          cat?.defaultPriority === 'critical' || cat?.defaultPriority === 'urgent'
            ? cat.defaultPriority
            : 'high';
        const nowMs = Date.now();
        const subject = String(params.overrideSubject || summary.suggestedSubject || 'FERO AI Support Escalation')
          .trim()
          .slice(0, 200);

        ticket = await repo.createTicket({
          userId: params.actor.userId || null,
          requesterEmail: email,
          requesterName: String(params.actor.displayName || conv.requesterName || email.split('@')[0]).trim().slice(0, 120),
          requesterVerified: Boolean(params.actor.emailVerified || params.actor.userId),
          subject,
          categorySlug,
          status: 'open',
          priority,
          riskLevel: priority === 'critical' ? 'critical' : priority === 'urgent' ? 'high' : 'medium',
          source: 'fero_ai_escalation',
          assigneeEmail: cat?.defaultAssigneeEmail || null,
          assigneeName: cat?.defaultAssigneeEmail ? cat.defaultAssigneeEmail.split('@')[0] : null,
          tags: ['fero-escalation'],
          emailSubjectNormalized: normalizeEmailSubject(subject),
          slaFirstResponseDue: new Date(nowMs + (settings.slaFirstResponseMinutes[priority] || 180) * 60_000).toISOString(),
          slaResolutionDue: new Date(nowMs + (settings.slaResolutionMinutes[priority] || 1440) * 60_000).toISOString(),
          reopenedCount: 0,
          lastMessagePreview: summary.customerProblem.slice(0, 180),
          lastMessageAt: nowIso,
          lastCustomerReplyAt: nowIso,
          unreadByAdmin: true,
          unreadByCustomer: false,
          emailOptIn: resolvedEmailOptIn,
          feroConversationId: conv.id,
          escalationSummary: summaryTextBlock.slice(0, 4000),
          escalationReason: summary.escalationReason,
          escalatedAt: nowIso
        });

        if (!params.actor.userId) {
          guestAccessToken = generateOpaqueToken(32);
          await repo.createGuestToken({
            ticketId: ticket.id,
            email,
            tokenHash: hashTokenSha256(guestAccessToken),
            expiresAt: new Date(nowMs + 30 * 86_400_000).toISOString()
          });
        }
      }

      // Post the structured AI handoff summary clearly marked as senderType: 'fero_ai'
      await repo.addMessage({
        ticketId: ticket.id,
        senderType: 'fero_ai',
        senderName: 'FERO AI Assistant (Escalation Summary)',
        senderEmail: 'fero-ai@ultraplus',
        bodyText: summaryTextBlock,
        visibility: 'public',
        channel: 'system',
        deliveryStatus: 'stored'
      });

      const escalation = await repo.createFeroEscalation({
        conversationId: conv.id,
        ticketId: ticket.id,
        userId: params.actor.userId || null,
        requesterEmail: email,
        customerProblem: summary.customerProblem,
        aiUnderstanding: summary.aiUnderstanding,
        stepsAttempted: summary.stepsAttempted,
        stepResults: summary.stepResults,
        errorDetails: summary.errorDetails,
        conversationContext: summary.conversationContext,
        escalationReason: summary.escalationReason,
        consentGivenAt: nowIso
      });

      const updatedConv =
        (await repo.updateFeroConversation(conv.id, {
          status: 'escalated',
          outcome: `Escalated to ${ticket.ticketNumber}`,
          escalatedTicketId: ticket.id,
          requesterEmail: email,
          requesterName: params.actor.displayName || conv.requesterName || null,
          endedAt: nowIso
        })) || conv;

      await repo.addEvent({
        ticketId: ticket.id,
        eventType: 'fero_escalated',
        actorUserId: params.actor.userId || null,
        actorEmail: email,
        actorRole: params.actor.kind,
        summary: continuedExisting
          ? `FERO AI conversation escalated into existing ticket ${ticket.ticketNumber}`
          : `Ticket created via FERO AI Escalation (${ticket.ticketNumber})`
      });

      await repo.createNotification({
        recipientEmail: getSupportGmailAddress(),
        recipientRole: 'admin',
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        type: 'fero_escalation',
        title: `FERO escalation: ${ticket.ticketNumber}`,
        body: `${summary.escalationReason}: ${summary.customerProblem.slice(0, 140)}`,
        dedupeKey: `fero_escalation:${escalation.id}`
      });

      return {
        ticket,
        escalation,
        conversation: updatedConv,
        guestAccessToken,
        continuedExisting
      };
    },

    async exportTicketsCsv(rangeDays = 90): Promise<string> {
      const cutoff = Date.now() - Math.min(365, Math.max(1, rangeDays)) * 86_400_000;
      const result = await repo.listTickets({ page: 1, pageSize: 100, includeMerged: false });
      const rows = result.items.filter((t) => new Date(t.createdAt).getTime() >= cutoff);
      const header = [
        'Ticket Number',
        'Created At',
        'Status',
        'Priority',
        'Category',
        'Source',
        'Requester Name',
        'Requester Email',
        'Subject',
        'Assignee',
        'Tags',
        'CSAT',
        'First Responded At',
        'Resolved At'
      ].map(escapeCsvCell);

      const lines = [header.join(',')];
      for (const t of rows) {
        lines.push(
          [
            t.ticketNumber,
            t.createdAt,
            t.status,
            t.priority,
            t.categorySlug,
            t.source,
            t.requesterName,
            t.requesterEmail,
            t.subject,
            t.assigneeEmail || '',
            t.tags.join('; '),
            t.csatScore ?? '',
            t.firstRespondedAt || '',
            t.resolvedAt || ''
          ]
            .map(escapeCsvCell)
            .join(',')
        );
      }
      return lines.join('\r\n');
    }
  };
}
