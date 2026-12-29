// ULTRA+ Support Desk Persistence Repository
// Production: SupabaseSupportRepository backed by service-role Supabase client (ZERO mock data).
// Testing: InMemorySupportRepository exported strictly for automated unit/integration tests.

import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_SUPPORT_CATEGORIES,
  DEFAULT_SUPPORT_SETTINGS,
  SUPPORT_INBOX_EMAIL,
  SUPPORT_OWNER_EMAIL,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  SUPPORT_STORAGE_BUCKET,
  type FeroEscalationRecord,
  type FeroSupportConversation,
  type FeroSupportMessage,
  type PaginatedTicketsResult,
  type SupportAdminMember,
  type SupportAnalyticsSummary,
  type SupportAttachment,
  type SupportAutomationRule,
  type SupportCategory,
  type SupportCustomerNote,
  type SupportCustomerPreferences,
  type SupportCustomerProfile,
  type SupportEmailAccountPublic,
  type SupportEmailSyncLog,
  type SupportKbArticle,
  type SupportMessage,
  type SupportNotification,
  type SupportSavedReply,
  type SupportSettings,
  type SupportTicket,
  type SupportTicketEvent,
  type SupportTicketLink,
  type SupportTicketPriority,
  type SupportTicketStatus
} from '../../src/types/support';
import { normalizeEmail, normalizeEmailSubject, slugify } from './supportCrypto';

export interface TicketListFilters {
  view?: 'inbox' | 'my' | 'all' | 'unassigned';
  assigneeEmail?: string;
  userId?: string;
  requesterEmail?: string;
  status?: string;
  priority?: string;
  category?: string;
  source?: string;
  tag?: string;
  search?: string;
  includeMerged?: boolean;
  page?: number;
  pageSize?: number;
  sortBy?: 'updated_at' | 'created_at' | 'priority' | 'last_message_at';
  sortDir?: 'asc' | 'desc';
}

export interface EmailAccountRecord extends SupportEmailAccountPublic {
  accessTokenEncrypted?: string | null;
  refreshTokenEncrypted?: string | null;
  tokenExpiresAt?: string | null;
}

export interface GuestTokenRecord {
  id: string;
  ticketId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedCount: number;
  lastUsedAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
}

export interface SupportRepository {
  readonly mode: 'supabase' | 'memory';
  isConfigured(): boolean;

  // Tickets
  createTicket(input: Omit<SupportTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & { ticketNumber?: string }): Promise<SupportTicket>;
  getTicketById(id: string): Promise<SupportTicket | null>;
  getTicketByNumber(ticketNumber: string): Promise<SupportTicket | null>;
  findTicketByGmailThread(threadId: string): Promise<SupportTicket | null>;
  findRecentDuplicateTicket(requesterEmail: string, normalizedSubject: string, withinHours?: number): Promise<SupportTicket | null>;
  listTickets(filters: TicketListFilters): Promise<PaginatedTicketsResult>;
  updateTicket(id: string, patch: Partial<SupportTicket>): Promise<SupportTicket | null>;
  deleteTicket(id: string): Promise<boolean>;

  // Messages
  addMessage(input: Omit<SupportMessage, 'id' | 'createdAt' | 'attachments'>): Promise<SupportMessage>;
  listMessages(ticketId: string, includeInternal: boolean): Promise<SupportMessage[]>;
  findMessageByGmailId(gmailMessageId: string): Promise<SupportMessage | null>;
  findMessageByIdempotencyKey(ticketId: string, key: string): Promise<SupportMessage | null>;
  updateMessage(id: string, patch: Partial<SupportMessage>): Promise<SupportMessage | null>;

  // Links & Events
  addTicketLink(input: Omit<SupportTicketLink, 'id' | 'createdAt'>): Promise<SupportTicketLink>;
  listTicketLinks(ticketId: string): Promise<SupportTicketLink[]>;
  deleteTicketLink(id: string): Promise<boolean>;
  addEvent(input: Omit<SupportTicketEvent, 'id' | 'createdAt'>): Promise<SupportTicketEvent>;
  listEvents(ticketId: string): Promise<SupportTicketEvent[]>;

  // Attachments & Storage
  addAttachment(input: Omit<SupportAttachment, 'id' | 'createdAt' | 'signedUrl'>): Promise<SupportAttachment>;
  getAttachmentById(id: string): Promise<SupportAttachment | null>;
  listAttachments(ticketId: string, includeInternal: boolean): Promise<SupportAttachment[]>;
  uploadAttachmentObject(storagePath: string, contentType: string, data: Buffer): Promise<void>;
  createAttachmentSignedUrl(storagePath: string, expiresInSec?: number): Promise<string | null>;

  // Guest tokens
  createGuestToken(input: { ticketId: string; email: string; tokenHash: string; expiresAt: string }): Promise<GuestTokenRecord>;
  findGuestTokenByHash(tokenHash: string): Promise<GuestTokenRecord | null>;
  touchGuestToken(id: string): Promise<void>;

  // Categories
  listCategories(includeInactive?: boolean): Promise<SupportCategory[]>;
  upsertCategory(input: Partial<SupportCategory> & { slug: string; name: string }): Promise<SupportCategory>;
  deleteCategory(id: string): Promise<boolean>;

  // Saved replies
  listSavedReplies(): Promise<SupportSavedReply[]>;
  createSavedReply(input: Omit<SupportSavedReply, 'id' | 'usageCount' | 'createdAt' | 'updatedAt'>): Promise<SupportSavedReply>;
  updateSavedReply(id: string, patch: Partial<SupportSavedReply>): Promise<SupportSavedReply | null>;
  deleteSavedReply(id: string): Promise<boolean>;
  incrementSavedReplyUsage(id: string): Promise<void>;

  // Automation rules
  listAutomationRules(): Promise<SupportAutomationRule[]>;
  createAutomationRule(input: Omit<SupportAutomationRule, 'id' | 'triggerCount' | 'lastTriggeredAt' | 'createdAt' | 'updatedAt'>): Promise<SupportAutomationRule>;
  updateAutomationRule(id: string, patch: Partial<SupportAutomationRule>): Promise<SupportAutomationRule | null>;
  deleteAutomationRule(id: string): Promise<boolean>;
  recordRuleTriggered(id: string): Promise<void>;

  // Notifications
  createNotification(input: Omit<SupportNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SupportNotification | null>;
  listNotifications(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<SupportNotification[]>;
  markNotificationRead(id: string, recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<boolean>;
  markAllNotificationsRead(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<number>;

  // Knowledge Base
  listKbArticles(options?: { publishedOnly?: boolean; category?: string; search?: string }): Promise<SupportKbArticle[]>;
  getKbArticleByIdOrSlug(idOrSlug: string, publishedOnly?: boolean): Promise<SupportKbArticle | null>;
  createKbArticle(input: Omit<SupportKbArticle, 'id' | 'viewCount' | 'helpfulCount' | 'unhelpfulCount' | 'createdAt' | 'updatedAt'>): Promise<SupportKbArticle>;
  updateKbArticle(id: string, patch: Partial<SupportKbArticle>): Promise<SupportKbArticle | null>;
  deleteKbArticle(id: string): Promise<boolean>;
  recordKbFeedback(articleId: string, voterKey: string, isHelpful: boolean, comment?: string): Promise<{ alreadyVoted: boolean; article: SupportKbArticle | null }>;
  incrementKbView(id: string): Promise<void>;

  // Customers
  listCustomers(search?: string): Promise<SupportCustomerProfile[]>;
  getCustomerProfile(email: string): Promise<SupportCustomerProfile | null>;
  addCustomerNote(email: string, noteText: string, createdByEmail: string, customerUserId?: string | null): Promise<SupportCustomerNote>;
  setCustomerTags(email: string, tags: string[], createdByEmail: string): Promise<string[]>;

  // Email accounts & sync logs
  getEmailAccount(emailAddress: string): Promise<EmailAccountRecord | null>;
  upsertEmailAccount(input: Partial<EmailAccountRecord> & { emailAddress: string }): Promise<EmailAccountRecord>;
  addEmailSyncLog(input: Omit<SupportEmailSyncLog, 'id'>): Promise<SupportEmailSyncLog>;
  listEmailSyncLogs(limit?: number): Promise<SupportEmailSyncLog[]>;
  recordEmailMessageMap(input: {
    gmailMessageId: string;
    gmailThreadId: string;
    ticketId: string;
    messageId: string;
    direction: 'inbound' | 'outbound';
    rfcMessageId?: string | null;
  }): Promise<void>;

  // Settings & admins
  getSettings(): Promise<SupportSettings>;
  updateSettings(patch: Partial<SupportSettings>, updatedByEmail: string): Promise<SupportSettings>;
  listAdmins(): Promise<SupportAdminMember[]>;
  upsertAdmin(input: { email: string; displayName: string; role: 'owner' | 'admin' | 'agent'; isActive: boolean }): Promise<SupportAdminMember>;
  deleteAdmin(id: string): Promise<boolean>;

  // Customer Preferences (optional email opt-in)
  getCustomerPreferences(userId: string): Promise<SupportCustomerPreferences | null>;
  upsertCustomerPreferences(input: {
    userId: string;
    email: string;
    emailOptIn: boolean;
    notifyTicketCreated?: boolean;
    notifyHumanReply?: boolean;
    notifyStatusChange?: boolean;
  }): Promise<SupportCustomerPreferences>;

  // FERO AI Support Conversations, Messages & Escalations
  createFeroConversation(input: Omit<FeroSupportConversation, 'id' | 'createdAt' | 'updatedAt'>): Promise<FeroSupportConversation>;
  getFeroConversationById(id: string): Promise<FeroSupportConversation | null>;
  listFeroConversations(options: { userId?: string; guestTokenHash?: string; limit?: number }): Promise<FeroSupportConversation[]>;
  updateFeroConversation(id: string, patch: Partial<FeroSupportConversation>): Promise<FeroSupportConversation | null>;
  addFeroMessage(input: Omit<FeroSupportMessage, 'id' | 'createdAt'>): Promise<FeroSupportMessage>;
  listFeroMessages(conversationId: string, limit?: number): Promise<FeroSupportMessage[]>;
  createFeroEscalation(input: Omit<FeroEscalationRecord, 'id' | 'createdAt'>): Promise<FeroEscalationRecord>;
  getFeroEscalationByTicketId(ticketId: string): Promise<FeroEscalationRecord | null>;
  findOpenTicketsForCustomer(userId?: string | null, email?: string | null): Promise<SupportTicket[]>;

  // Analytics
  getAnalytics(rangeDays: number): Promise<SupportAnalyticsSummary>;
}

const PRIORITY_RANK: Record<SupportTicketPriority, number> = {
  low: 1,
  normal: 2,
  high: 3,
  urgent: 4,
  critical: 5
};

function computeAnalytics(
  tickets: SupportTicket[],
  categories: SupportCategory[],
  rangeDays: number
): SupportAnalyticsSummary {
  const safeDays = Math.min(365, Math.max(1, Math.floor(rangeDays || 30)));
  const now = Date.now();
  const cutoffMs = now - safeDays * 86_400_000;
  const activeTickets = tickets.filter((t) => !t.mergedIntoTicketId);
  const inRange = activeTickets.filter((t) => new Date(t.createdAt).getTime() >= cutoffMs);

  const openSet = new Set<SupportTicketStatus>(['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
  const byStatusMap = new Map<SupportTicketStatus, number>();
  SUPPORT_STATUSES.forEach((s) => byStatusMap.set(s, 0));
  const byPriorityMap = new Map<SupportTicketPriority, number>();
  SUPPORT_PRIORITIES.forEach((p) => byPriorityMap.set(p, 0));
  const byCatMap = new Map<string, number>();
  const bySourceMap = new Map<string, number>();
  const agentMap = new Map<string, { email: string; name: string; assigned: number; resolved: number }>();

  let overdueSlaTickets = 0;
  let unassignedTickets = 0;
  let firstRespSum = 0;
  let firstRespCount = 0;
  let resHoursSum = 0;
  let resCount = 0;
  let csatSum = 0;
  let csatCount = 0;
  let reopenedTickets = 0;

  for (const t of activeTickets) {
    byStatusMap.set(t.status, (byStatusMap.get(t.status) || 0) + 1);
    byPriorityMap.set(t.priority, (byPriorityMap.get(t.priority) || 0) + 1);
    if (!t.assigneeEmail && openSet.has(t.status)) unassignedTickets++;
    if (
      openSet.has(t.status) &&
      !t.firstRespondedAt &&
      t.slaFirstResponseDue &&
      new Date(t.slaFirstResponseDue).getTime() < now
    ) {
      overdueSlaTickets++;
    }
  }

  for (const t of inRange) {
    byCatMap.set(t.categorySlug, (byCatMap.get(t.categorySlug) || 0) + 1);
    bySourceMap.set(t.source, (bySourceMap.get(t.source) || 0) + 1);

    if (t.firstRespondedAt) {
      const diffMin = (new Date(t.firstRespondedAt).getTime() - new Date(t.createdAt).getTime()) / 60_000;
      if (Number.isFinite(diffMin) && diffMin >= 0) {
        firstRespSum += diffMin;
        firstRespCount++;
      }
    }
    if (t.resolvedAt) {
      const diffHrs = (new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 3_600_000;
      if (Number.isFinite(diffHrs) && diffHrs >= 0) {
        resHoursSum += diffHrs;
        resCount++;
      }
    }
    if (typeof t.csatScore === 'number' && t.csatScore >= 1 && t.csatScore <= 5) {
      csatSum += t.csatScore;
      csatCount++;
    }
    if ((t.reopenedCount || 0) > 0) reopenedTickets++;
    if (t.assigneeEmail) {
      const cur = agentMap.get(t.assigneeEmail) || {
        email: t.assigneeEmail,
        name: t.assigneeName || t.assigneeEmail.split('@')[0],
        assigned: 0,
        resolved: 0
      };
      cur.assigned++;
      if (t.status === 'resolved' || t.status === 'closed') cur.resolved++;
      agentMap.set(t.assigneeEmail, cur);
    }
  }

  const catNameBySlug = new Map(categories.map((c) => [c.slug, c.name]));
  const bucketDays = Math.min(safeDays, 60);
  const dailyMap = new Map<string, { created: number; resolved: number }>();
  for (let i = bucketDays - 1; i >= 0; i--) {
    const key = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(key, { created: 0, resolved: 0 });
  }
  for (const t of activeTickets) {
    const cDay = t.createdAt.slice(0, 10);
    if (dailyMap.has(cDay)) dailyMap.get(cDay)!.created++;
    if (t.resolvedAt) {
      const rDay = t.resolvedAt.slice(0, 10);
      if (dailyMap.has(rDay)) dailyMap.get(rDay)!.resolved++;
    }
  }

  return {
    rangeDays: safeDays,
    generatedAt: new Date().toISOString(),
    totals: {
      totalTickets: activeTickets.length,
      openTickets: activeTickets.filter((t) => openSet.has(t.status)).length,
      newTickets: byStatusMap.get('new') || 0,
      unassignedTickets,
      waitingCustomerTickets: byStatusMap.get('waiting_customer') || 0,
      escalatedTickets: byStatusMap.get('escalated') || 0,
      resolvedTickets: byStatusMap.get('resolved') || 0,
      closedTickets: byStatusMap.get('closed') || 0,
      overdueSlaTickets
    },
    performance: {
      avgFirstResponseMinutes: firstRespCount > 0 ? Math.round((firstRespSum / firstRespCount) * 10) / 10 : null,
      avgResolutionHours: resCount > 0 ? Math.round((resHoursSum / resCount) * 10) / 10 : null,
      csatAverage: csatCount > 0 ? Math.round((csatSum / csatCount) * 100) / 100 : null,
      csatResponseCount: csatCount,
      reopenRatePct: inRange.length > 0 ? Math.round((reopenedTickets / inRange.length) * 1000) / 10 : null
    },
    byStatus: SUPPORT_STATUSES.map((status) => ({ status, count: byStatusMap.get(status) || 0 })),
    byPriority: SUPPORT_PRIORITIES.map((priority) => ({ priority, count: byPriorityMap.get(priority) || 0 })),
    byCategory: [...byCatMap.entries()]
      .map(([categorySlug, count]) => ({
        categorySlug,
        name: catNameBySlug.get(categorySlug) || categorySlug,
        count
      }))
      .sort((a, b) => b.count - a.count),
    bySource: [...bySourceMap.entries()]
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count),
    dailyVolume: [...dailyMap.entries()].map(([date, v]) => ({ date, created: v.created, resolved: v.resolved })),
    topAgents: [...agentMap.values()].sort((a, b) => b.resolved - a.resolved || b.assigned - a.assigned)
  };
}

// ---------------------------------------------------------------------------
// Row mappers for Supabase snake_case <-> camelCase
// ---------------------------------------------------------------------------
function mapTicketRow(r: any): SupportTicket {
  return {
    id: r.id,
    ticketNumber: r.ticket_number,
    userId: r.user_id,
    requesterEmail: r.requester_email,
    requesterName: r.requester_name,
    requesterVerified: Boolean(r.requester_verified),
    subject: r.subject,
    categorySlug: r.category_slug,
    status: r.status,
    priority: r.priority,
    riskLevel: r.risk_level,
    source: r.source,
    assigneeId: r.assignee_id,
    assigneeEmail: r.assignee_email,
    assigneeName: r.assignee_name,
    tags: Array.isArray(r.tags) ? r.tags : [],
    contentRef: r.content_ref,
    pageUrl: r.page_url,
    mergedIntoTicketId: r.merged_into_ticket_id,
    gmailThreadId: r.gmail_thread_id,
    emailSubjectNormalized: r.email_subject_normalized,
    slaFirstResponseDue: r.sla_first_response_due,
    slaResolutionDue: r.sla_resolution_due,
    firstRespondedAt: r.first_responded_at,
    resolvedAt: r.resolved_at,
    closedAt: r.closed_at,
    reopenedCount: Number(r.reopened_count || 0),
    csatScore: r.csat_score,
    csatComment: r.csat_comment,
    csatSubmittedAt: r.csat_submitted_at,
    lastMessagePreview: r.last_message_preview,
    lastMessageAt: r.last_message_at,
    lastCustomerReplyAt: r.last_customer_reply_at,
    lastAdminReplyAt: r.last_admin_reply_at,
    unreadByAdmin: Boolean(r.unread_by_admin),
    unreadByCustomer: Boolean(r.unread_by_customer),
    emailOptIn: Boolean(r.email_opt_in),
    feroConversationId: r.fero_conversation_id || null,
    escalationSummary: r.escalation_summary || null,
    escalationReason: r.escalation_reason || null,
    escalatedAt: r.escalated_at || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapFeroConversationRow(r: any): FeroSupportConversation {
  return {
    id: r.id,
    userId: r.user_id || null,
    guestTokenHash: r.guest_token_hash || null,
    requesterEmail: r.requester_email || null,
    requesterName: r.requester_name || null,
    title: r.title || 'FERO Support Chat',
    status: r.status || 'active',
    outcome: r.outcome || null,
    escalatedTicketId: r.escalated_ticket_id || null,
    lastMessagePreview: r.last_message_preview || null,
    lastMessageAt: r.last_message_at || r.created_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at || r.created_at,
    endedAt: r.ended_at || null
  };
}

function mapFeroMessageRow(r: any): FeroSupportMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    senderType: r.sender_type,
    content: r.content,
    metadata: r.metadata || {},
    createdAt: r.created_at
  };
}

function mapFeroEscalationRow(r: any): FeroEscalationRecord {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    ticketId: r.ticket_id,
    userId: r.user_id || null,
    requesterEmail: r.requester_email,
    customerProblem: r.customer_problem,
    aiUnderstanding: r.ai_understanding,
    stepsAttempted: Array.isArray(r.steps_attempted) ? r.steps_attempted : [],
    stepResults: r.step_results || null,
    errorDetails: r.error_details || null,
    conversationContext: r.conversation_context,
    escalationReason: r.escalation_reason,
    consentGivenAt: r.consent_given_at,
    createdAt: r.created_at
  };
}

function mapPreferencesRow(r: any): SupportCustomerPreferences {
  return {
    id: r.id,
    userId: r.user_id,
    email: r.email,
    emailOptIn: Boolean(r.email_opt_in),
    notifyTicketCreated: r.notify_ticket_created !== false,
    notifyHumanReply: r.notify_human_reply !== false,
    notifyStatusChange: r.notify_status_change !== false,
    updatedAt: r.updated_at
  };
}

function mapMessageRow(r: any): SupportMessage {
  return {
    id: r.id,
    ticketId: r.ticket_id,
    senderType: r.sender_type,
    senderUserId: r.sender_user_id,
    senderName: r.sender_name,
    senderEmail: r.sender_email,
    bodyText: r.body_text,
    bodyHtmlSafe: r.body_html_safe,
    visibility: r.visibility,
    channel: r.channel,
    gmailMessageId: r.gmail_message_id,
    gmailThreadId: r.gmail_thread_id,
    rfcMessageId: r.rfc_message_id,
    inReplyTo: r.in_reply_to,
    referencesHeader: r.references_header,
    emailFrom: r.email_from,
    emailTo: r.email_to,
    emailCc: r.email_cc,
    emailSubject: r.email_subject,
    deliveryStatus: r.delivery_status,
    deliveryError: r.delivery_error,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at
  };
}

function mapAttachmentRow(r: any): SupportAttachment {
  return {
    id: r.id,
    ticketId: r.ticket_id,
    messageId: r.message_id,
    uploadedByUserId: r.uploaded_by_user_id,
    uploaderEmail: r.uploader_email,
    originalFilename: r.original_filename,
    safeFilename: r.safe_filename,
    storagePath: r.storage_path,
    mimeType: r.mime_type,
    sizeBytes: Number(r.size_bytes),
    isInternal: Boolean(r.is_internal),
    gmailAttachmentId: r.gmail_attachment_id,
    createdAt: r.created_at
  };
}

function mapEventRow(r: any): SupportTicketEvent {
  return {
    id: r.id,
    ticketId: r.ticket_id,
    eventType: r.event_type,
    actorUserId: r.actor_user_id,
    actorEmail: r.actor_email,
    actorRole: r.actor_role,
    summary: r.summary,
    metadata: r.metadata || {},
    createdAt: r.created_at
  };
}

function mapCategoryRow(r: any): SupportCategory {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description || '',
    defaultPriority: r.default_priority,
    defaultAssigneeEmail: r.default_assignee_email,
    sortOrder: Number(r.sort_order || 100),
    isActive: Boolean(r.is_active),
    isCustomerVisible: Boolean(r.is_customer_visible),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapKbRow(r: any): SupportKbArticle {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    category: r.category,
    summary: r.summary || '',
    content: r.content,
    tags: Array.isArray(r.tags) ? r.tags : [],
    isPublished: Boolean(r.is_published),
    isFeatured: Boolean(r.is_featured),
    viewCount: Number(r.view_count || 0),
    helpfulCount: Number(r.helpful_count || 0),
    unhelpfulCount: Number(r.unhelpful_count || 0),
    relatedSlugs: Array.isArray(r.related_slugs) ? r.related_slugs : [],
    createdByEmail: r.created_by_email,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapEmailAccountRow(r: any): EmailAccountRecord {
  const oauthConfigured = Boolean(
    process.env.GMAIL_OAUTH_CLIENT_ID && process.env.GMAIL_OAUTH_CLIENT_SECRET
  );
  return {
    id: r.id,
    emailAddress: r.email_address,
    provider: 'gmail_oauth',
    status: r.status,
    oauthConfigured,
    accessTokenEncrypted: r.access_token_encrypted,
    refreshTokenEncrypted: r.refresh_token_encrypted,
    tokenExpiresAt: r.token_expires_at,
    grantedScopes: Array.isArray(r.granted_scopes) ? r.granted_scopes : [],
    lastHistoryId: r.last_history_id,
    lastSyncAt: r.last_sync_at,
    lastSuccessAt: r.last_success_at,
    lastError: r.last_error,
    connectedByEmail: r.connected_by_email,
    connectedAt: r.connected_at,
    updatedAt: r.updated_at
  };
}

function mapSyncLogRow(r: any): SupportEmailSyncLog {
  return {
    id: r.id,
    emailAddress: r.email_address,
    syncType: r.sync_type,
    status: r.status,
    messagesScanned: Number(r.messages_scanned || 0),
    messagesImported: Number(r.messages_imported || 0),
    ticketsCreated: Number(r.tickets_created || 0),
    ticketsUpdated: Number(r.tickets_updated || 0),
    duplicatesSkipped: Number(r.duplicates_skipped || 0),
    errorMessage: r.error_message,
    historyIdAfter: r.history_id_after,
    durationMs: Number(r.duration_ms || 0),
    startedAt: r.started_at,
    finishedAt: r.finished_at
  };
}

function assertNoError(err: any, context: string): void {
  if (!err) return;
  const msg = err.message || String(err);
  const error = new Error(`[SupportDB:${context}] ${msg}`);
  (error as any).code = err.code || 'SUPPORT_DB_ERROR';
  throw error;
}

// ---------------------------------------------------------------------------
// Production Repository: Supabase (service-role key ONLY, no mock fallbacks)
// ---------------------------------------------------------------------------
export class SupabaseSupportRepository implements SupportRepository {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient | null = null;

  isConfigured(): boolean {
    const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
    return Boolean(url && key);
  }

  private getClient(): SupabaseClient {
    if (!this.isConfigured()) {
      const err = new Error(
        'Support Desk database is not configured on this server. Set SUPABASE_SERVICE_ROLE_KEY and apply supabase/migrations/2026_ultra_support_desk_overhaul.sql.'
      );
      (err as any).statusCode = 503;
      (err as any).code = 'SUPPORT_DB_NOT_CONFIGURED';
      throw err;
    }
    if (!this.client) {
      const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
      const url = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
      const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
      this.client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
    }
    return this.client;
  }

  async createTicket(input: Omit<SupportTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & { ticketNumber?: string }): Promise<SupportTicket> {
    const db = this.getClient();
    const payload: Record<string, unknown> = {
      user_id: input.userId || null,
      requester_email: normalizeEmail(input.requesterEmail),
      requester_name: input.requesterName,
      requester_verified: input.requesterVerified,
      subject: input.subject,
      category_slug: input.categorySlug,
      status: input.status,
      priority: input.priority,
      risk_level: input.riskLevel,
      source: input.source,
      assignee_id: input.assigneeId || null,
      assignee_email: input.assigneeEmail ? normalizeEmail(input.assigneeEmail) : null,
      assignee_name: input.assigneeName || null,
      tags: input.tags || [],
      content_ref: input.contentRef || null,
      page_url: input.pageUrl || null,
      merged_into_ticket_id: input.mergedIntoTicketId || null,
      gmail_thread_id: input.gmailThreadId || null,
      email_subject_normalized: input.emailSubjectNormalized || normalizeEmailSubject(input.subject),
      sla_first_response_due: input.slaFirstResponseDue || null,
      sla_resolution_due: input.slaResolutionDue || null,
      first_responded_at: input.firstRespondedAt || null,
      resolved_at: input.resolvedAt || null,
      closed_at: input.closedAt || null,
      reopened_count: input.reopenedCount || 0,
      last_message_preview: input.lastMessagePreview || null,
      last_message_at: input.lastMessageAt || new Date().toISOString(),
      last_customer_reply_at: input.lastCustomerReplyAt || null,
      last_admin_reply_at: input.lastAdminReplyAt || null,
      unread_by_admin: input.unreadByAdmin,
      unread_by_customer: input.unreadByCustomer,
      email_opt_in: Boolean(input.emailOptIn),
      fero_conversation_id: input.feroConversationId || null,
      escalation_summary: input.escalationSummary || null,
      escalation_reason: input.escalationReason || null,
      escalated_at: input.escalatedAt || null
    };
    if (input.ticketNumber) payload.ticket_number = input.ticketNumber;

    const { data, error } = await db.from('support_tickets').insert(payload).select('*').single();
    assertNoError(error, 'createTicket');
    return mapTicketRow(data);
  }

  async getTicketById(id: string): Promise<SupportTicket | null> {
    const { data, error } = await this.getClient().from('support_tickets').select('*').eq('id', id).maybeSingle();
    assertNoError(error, 'getTicketById');
    return data ? mapTicketRow(data) : null;
  }

  async getTicketByNumber(ticketNumber: string): Promise<SupportTicket | null> {
    const { data, error } = await this.getClient()
      .from('support_tickets')
      .select('*')
      .ilike('ticket_number', ticketNumber.trim())
      .maybeSingle();
    assertNoError(error, 'getTicketByNumber');
    return data ? mapTicketRow(data) : null;
  }

  async findTicketByGmailThread(threadId: string): Promise<SupportTicket | null> {
    const { data, error } = await this.getClient()
      .from('support_tickets')
      .select('*')
      .eq('gmail_thread_id', threadId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    assertNoError(error, 'findTicketByGmailThread');
    return data ? mapTicketRow(data) : null;
  }

  async findRecentDuplicateTicket(requesterEmail: string, normalizedSubject: string, withinHours = 24): Promise<SupportTicket | null> {
    if (!normalizedSubject) return null;
    const cutoff = new Date(Date.now() - withinHours * 3_600_000).toISOString();
    const { data, error } = await this.getClient()
      .from('support_tickets')
      .select('*')
      .ilike('requester_email', normalizeEmail(requesterEmail))
      .eq('email_subject_normalized', normalizedSubject)
      .gte('created_at', cutoff)
      .is('merged_into_ticket_id', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    assertNoError(error, 'findRecentDuplicateTicket');
    return data ? mapTicketRow(data) : null;
  }

  async listTickets(filters: TicketListFilters): Promise<PaginatedTicketsResult> {
    const page = Math.max(1, Number(filters.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize || 25)));
    const sortCol = filters.sortBy || 'last_message_at';
    const ascending = filters.sortDir === 'asc';

    let query = this.getClient().from('support_tickets').select('*', { count: 'exact' });
    if (!filters.includeMerged) query = query.is('merged_into_ticket_id', null);
    if (filters.userId) query = query.eq('user_id', filters.userId);
    if (filters.requesterEmail) query = query.ilike('requester_email', normalizeEmail(filters.requesterEmail));
    if (filters.view === 'unassigned') query = query.is('assignee_email', null);
    if (filters.view === 'my' && filters.assigneeEmail) {
      query = query.ilike('assignee_email', normalizeEmail(filters.assigneeEmail));
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'active') {
        query = query.in('status', ['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
      } else if (filters.status === 'open_group') {
        query = query.in('status', ['new', 'open', 'in_progress', 'escalated']);
      } else if (filters.status === 'pending_group') {
        query = query.in('status', ['waiting_customer', 'waiting_internal']);
      } else {
        query = query.eq('status', filters.status);
      }
    }
    if (filters.priority && filters.priority !== 'all') {
      if (filters.priority === 'high_group') {
        query = query.in('priority', ['high', 'urgent', 'critical']);
      } else {
        query = query.eq('priority', filters.priority);
      }
    }
    if (filters.category && filters.category !== 'all') query = query.eq('category_slug', filters.category);
    if (filters.source && filters.source !== 'all') {
      if (filters.source === 'fero_escalations' || filters.source === 'fero_ai_escalation') {
        query = query.eq('source', 'fero_ai_escalation');
      } else if (filters.source === 'human_created') {
        query = query.neq('source', 'fero_ai_escalation');
      } else {
        query = query.eq('source', filters.source);
      }
    }
    if (filters.tag) query = query.contains('tags', [filters.tag]);
    if (filters.search && filters.search.trim()) {
      const s = filters.search.trim().replace(/[%,()]/g, '');
      query = query.or(
        `ticket_number.ilike.%${s}%,subject.ilike.%${s}%,requester_email.ilike.%${s}%,requester_name.ilike.%${s}%,last_message_preview.ilike.%${s}%`
      );
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const orderField = sortCol === 'priority' ? 'updated_at' : sortCol;
    const { data, count, error } = await query.order(orderField, { ascending }).range(from, to);
    assertNoError(error, 'listTickets');

    const items = (data || []).map(mapTicketRow);
    if (sortCol === 'priority') {
      items.sort((a, b) => (PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]) * (ascending ? -1 : 1));
    }
    const total = Number(count || 0);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    };
  }

  async updateTicket(id: string, patch: Partial<SupportTicket>): Promise<SupportTicket | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    const map: Array<[keyof SupportTicket, string]> = [
      ['subject', 'subject'],
      ['categorySlug', 'category_slug'],
      ['status', 'status'],
      ['priority', 'priority'],
      ['riskLevel', 'risk_level'],
      ['assigneeId', 'assignee_id'],
      ['assigneeEmail', 'assignee_email'],
      ['assigneeName', 'assignee_name'],
      ['tags', 'tags'],
      ['mergedIntoTicketId', 'merged_into_ticket_id'],
      ['gmailThreadId', 'gmail_thread_id'],
      ['slaFirstResponseDue', 'sla_first_response_due'],
      ['slaResolutionDue', 'sla_resolution_due'],
      ['firstRespondedAt', 'first_responded_at'],
      ['resolvedAt', 'resolved_at'],
      ['closedAt', 'closed_at'],
      ['reopenedCount', 'reopened_count'],
      ['csatScore', 'csat_score'],
      ['csatComment', 'csat_comment'],
      ['csatSubmittedAt', 'csat_submitted_at'],
      ['lastMessagePreview', 'last_message_preview'],
      ['lastMessageAt', 'last_message_at'],
      ['lastCustomerReplyAt', 'last_customer_reply_at'],
      ['lastAdminReplyAt', 'last_admin_reply_at'],
      ['unreadByAdmin', 'unread_by_admin'],
      ['unreadByCustomer', 'unread_by_customer'],
      ['emailOptIn', 'email_opt_in'],
      ['feroConversationId', 'fero_conversation_id'],
      ['escalationSummary', 'escalation_summary'],
      ['escalationReason', 'escalation_reason'],
      ['escalatedAt', 'escalated_at']
    ];
    for (const [k, col] of map) {
      if (patch[k] !== undefined) dbPatch[col] = patch[k];
    }

    const { data, error } = await this.getClient()
      .from('support_tickets')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    assertNoError(error, 'updateTicket');
    return data ? mapTicketRow(data) : null;
  }

  async deleteTicket(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_tickets').delete().eq('id', id);
    assertNoError(error, 'deleteTicket');
    return true;
  }

  async addMessage(input: Omit<SupportMessage, 'id' | 'createdAt' | 'attachments'>): Promise<SupportMessage> {
    const { data, error } = await this.getClient()
      .from('support_messages')
      .insert({
        ticket_id: input.ticketId,
        sender_type: input.senderType,
        sender_user_id: input.senderUserId || null,
        sender_name: input.senderName,
        sender_email: normalizeEmail(input.senderEmail),
        body_text: input.bodyText,
        body_html_safe: input.bodyHtmlSafe || null,
        visibility: input.visibility,
        channel: input.channel,
        gmail_message_id: input.gmailMessageId || null,
        gmail_thread_id: input.gmailThreadId || null,
        rfc_message_id: input.rfcMessageId || null,
        in_reply_to: input.inReplyTo || null,
        references_header: input.referencesHeader || null,
        email_from: input.emailFrom || null,
        email_to: input.emailTo || null,
        email_cc: input.emailCc || null,
        email_subject: input.emailSubject || null,
        delivery_status: input.deliveryStatus,
        delivery_error: input.deliveryError || null,
        idempotency_key: input.idempotencyKey || null
      })
      .select('*')
      .single();
    assertNoError(error, 'addMessage');
    return mapMessageRow(data);
  }

  async listMessages(ticketId: string, includeInternal: boolean): Promise<SupportMessage[]> {
    let q = this.getClient()
      .from('support_messages')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });
    if (!includeInternal) q = q.eq('visibility', 'public');
    const { data, error } = await q;
    assertNoError(error, 'listMessages');
    return (data || []).map(mapMessageRow);
  }

  async findMessageByGmailId(gmailMessageId: string): Promise<SupportMessage | null> {
    const { data, error } = await this.getClient()
      .from('support_messages')
      .select('*')
      .eq('gmail_message_id', gmailMessageId)
      .maybeSingle();
    assertNoError(error, 'findMessageByGmailId');
    return data ? mapMessageRow(data) : null;
  }

  async findMessageByIdempotencyKey(ticketId: string, key: string): Promise<SupportMessage | null> {
    const { data, error } = await this.getClient()
      .from('support_messages')
      .select('*')
      .eq('ticket_id', ticketId)
      .eq('idempotency_key', key)
      .maybeSingle();
    assertNoError(error, 'findMessageByIdempotencyKey');
    return data ? mapMessageRow(data) : null;
  }

  async updateMessage(id: string, patch: Partial<SupportMessage>): Promise<SupportMessage | null> {
    const dbPatch: Record<string, unknown> = {};
    if (patch.deliveryStatus !== undefined) dbPatch.delivery_status = patch.deliveryStatus;
    if (patch.deliveryError !== undefined) dbPatch.delivery_error = patch.deliveryError;
    if (patch.gmailMessageId !== undefined) dbPatch.gmail_message_id = patch.gmailMessageId;
    if (patch.gmailThreadId !== undefined) dbPatch.gmail_thread_id = patch.gmailThreadId;
    if (patch.rfcMessageId !== undefined) dbPatch.rfc_message_id = patch.rfcMessageId;
    const { data, error } = await this.getClient()
      .from('support_messages')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    assertNoError(error, 'updateMessage');
    return data ? mapMessageRow(data) : null;
  }

  async addTicketLink(input: Omit<SupportTicketLink, 'id' | 'createdAt'>): Promise<SupportTicketLink> {
    const { data, error } = await this.getClient()
      .from('support_ticket_links')
      .insert({
        ticket_id: input.ticketId,
        linked_ticket_id: input.linkedTicketId,
        link_type: input.linkType,
        created_by_email: normalizeEmail(input.createdByEmail)
      })
      .select('*')
      .single();
    assertNoError(error, 'addTicketLink');
    return {
      id: data.id,
      ticketId: data.ticket_id,
      linkedTicketId: data.linked_ticket_id,
      linkType: data.link_type,
      createdByEmail: data.created_by_email,
      createdAt: data.created_at
    };
  }

  async listTicketLinks(ticketId: string): Promise<SupportTicketLink[]> {
    const { data, error } = await this.getClient()
      .from('support_ticket_links')
      .select('*')
      .or(`ticket_id.eq.${ticketId},linked_ticket_id.eq.${ticketId}`)
      .order('created_at', { ascending: false });
    assertNoError(error, 'listTicketLinks');
    const links: SupportTicketLink[] = [];
    for (const r of data || []) {
      const otherId = r.ticket_id === ticketId ? r.linked_ticket_id : r.ticket_id;
      const other = await this.getTicketById(otherId);
      links.push({
        id: r.id,
        ticketId: r.ticket_id,
        linkedTicketId: otherId,
        linkType: r.link_type,
        createdByEmail: r.created_by_email,
        createdAt: r.created_at,
        linkedTicketNumber: other?.ticketNumber,
        linkedSubject: other?.subject,
        linkedStatus: other?.status
      });
    }
    return links;
  }

  async deleteTicketLink(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_ticket_links').delete().eq('id', id);
    assertNoError(error, 'deleteTicketLink');
    return true;
  }

  async addEvent(input: Omit<SupportTicketEvent, 'id' | 'createdAt'>): Promise<SupportTicketEvent> {
    const { data, error } = await this.getClient()
      .from('support_ticket_events')
      .insert({
        ticket_id: input.ticketId,
        event_type: input.eventType,
        actor_user_id: input.actorUserId || null,
        actor_email: normalizeEmail(input.actorEmail),
        actor_role: input.actorRole,
        summary: input.summary,
        metadata: input.metadata || {}
      })
      .select('*')
      .single();
    assertNoError(error, 'addEvent');
    return mapEventRow(data);
  }

  async listEvents(ticketId: string): Promise<SupportTicketEvent[]> {
    const { data, error } = await this.getClient()
      .from('support_ticket_events')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: false });
    assertNoError(error, 'listEvents');
    return (data || []).map(mapEventRow);
  }

  async addAttachment(input: Omit<SupportAttachment, 'id' | 'createdAt' | 'signedUrl'>): Promise<SupportAttachment> {
    const { data, error } = await this.getClient()
      .from('support_attachments')
      .insert({
        ticket_id: input.ticketId,
        message_id: input.messageId || null,
        uploaded_by_user_id: input.uploadedByUserId || null,
        uploader_email: input.uploaderEmail ? normalizeEmail(input.uploaderEmail) : null,
        original_filename: input.originalFilename,
        safe_filename: input.safeFilename,
        storage_path: input.storagePath,
        mime_type: input.mimeType,
        size_bytes: input.sizeBytes,
        is_internal: input.isInternal,
        gmail_attachment_id: input.gmailAttachmentId || null
      })
      .select('*')
      .single();
    assertNoError(error, 'addAttachment');
    return mapAttachmentRow(data);
  }

  async getAttachmentById(id: string): Promise<SupportAttachment | null> {
    const { data, error } = await this.getClient()
      .from('support_attachments')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    assertNoError(error, 'getAttachmentById');
    return data ? mapAttachmentRow(data) : null;
  }

  async listAttachments(ticketId: string, includeInternal: boolean): Promise<SupportAttachment[]> {
    let q = this.getClient()
      .from('support_attachments')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: true });
    if (!includeInternal) q = q.eq('is_internal', false);
    const { data, error } = await q;
    assertNoError(error, 'listAttachments');
    return (data || []).map(mapAttachmentRow);
  }

  async uploadAttachmentObject(storagePath: string, contentType: string, data: Buffer): Promise<void> {
    const { error } = await this.getClient().storage
      .from(SUPPORT_STORAGE_BUCKET)
      .upload(storagePath, data, { contentType, upsert: false });
    assertNoError(error, 'uploadAttachmentObject');
  }

  async createAttachmentSignedUrl(storagePath: string, expiresInSec = 300): Promise<string | null> {
    const { data, error } = await this.getClient().storage
      .from(SUPPORT_STORAGE_BUCKET)
      .createSignedUrl(storagePath, expiresInSec);
    if (error) return null;
    return data?.signedUrl || null;
  }

  async createGuestToken(input: { ticketId: string; email: string; tokenHash: string; expiresAt: string }): Promise<GuestTokenRecord> {
    const { data, error } = await this.getClient()
      .from('support_guest_tokens')
      .insert({
        ticket_id: input.ticketId,
        email: normalizeEmail(input.email),
        token_hash: input.tokenHash,
        expires_at: input.expiresAt
      })
      .select('*')
      .single();
    assertNoError(error, 'createGuestToken');
    return {
      id: data.id,
      ticketId: data.ticket_id,
      email: data.email,
      tokenHash: data.token_hash,
      expiresAt: data.expires_at,
      usedCount: Number(data.used_count || 0),
      lastUsedAt: data.last_used_at,
      revokedAt: data.revoked_at,
      createdAt: data.created_at
    };
  }

  async findGuestTokenByHash(tokenHash: string): Promise<GuestTokenRecord | null> {
    const { data, error } = await this.getClient()
      .from('support_guest_tokens')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();
    assertNoError(error, 'findGuestTokenByHash');
    if (!data) return null;
    return {
      id: data.id,
      ticketId: data.ticket_id,
      email: data.email,
      tokenHash: data.token_hash,
      expiresAt: data.expires_at,
      usedCount: Number(data.used_count || 0),
      lastUsedAt: data.last_used_at,
      revokedAt: data.revoked_at,
      createdAt: data.created_at
    };
  }

  async touchGuestToken(id: string): Promise<void> {
    const existing = await this.getClient().from('support_guest_tokens').select('used_count').eq('id', id).maybeSingle();
    await this.getClient()
      .from('support_guest_tokens')
      .update({ used_count: Number(existing.data?.used_count || 0) + 1, last_used_at: new Date().toISOString() })
      .eq('id', id);
  }

  async listCategories(includeInactive = false): Promise<SupportCategory[]> {
    let q = this.getClient().from('support_categories').select('*').order('sort_order', { ascending: true });
    if (!includeInactive) q = q.eq('is_active', true).eq('is_customer_visible', true);
    const { data, error } = await q;
    assertNoError(error, 'listCategories');
    return (data || []).map(mapCategoryRow);
  }

  async upsertCategory(input: Partial<SupportCategory> & { slug: string; name: string }): Promise<SupportCategory> {
    const { data, error } = await this.getClient()
      .from('support_categories')
      .upsert(
        {
          slug: slugify(input.slug),
          name: input.name.trim(),
          description: input.description ?? '',
          default_priority: input.defaultPriority || 'normal',
          default_assignee_email: input.defaultAssigneeEmail ? normalizeEmail(input.defaultAssigneeEmail) : null,
          sort_order: input.sortOrder ?? 100,
          is_active: input.isActive !== false,
          is_customer_visible: input.isCustomerVisible !== false,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'slug' }
      )
      .select('*')
      .single();
    assertNoError(error, 'upsertCategory');
    return mapCategoryRow(data);
  }

  async deleteCategory(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_categories').delete().eq('id', id);
    assertNoError(error, 'deleteCategory');
    return true;
  }

  async listSavedReplies(): Promise<SupportSavedReply[]> {
    const { data, error } = await this.getClient()
      .from('support_saved_replies')
      .select('*')
      .order('title', { ascending: true });
    assertNoError(error, 'listSavedReplies');
    return (data || []).map((r: any) => ({
      id: r.id,
      title: r.title,
      shortcut: r.shortcut,
      categorySlug: r.category_slug,
      bodyText: r.body_text,
      isActive: Boolean(r.is_active),
      usageCount: Number(r.usage_count || 0),
      createdByEmail: r.created_by_email,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
  }

  async createSavedReply(input: Omit<SupportSavedReply, 'id' | 'usageCount' | 'createdAt' | 'updatedAt'>): Promise<SupportSavedReply> {
    const { data, error } = await this.getClient()
      .from('support_saved_replies')
      .insert({
        title: input.title,
        shortcut: input.shortcut || null,
        category_slug: input.categorySlug || null,
        body_text: input.bodyText,
        is_active: input.isActive !== false,
        created_by_email: normalizeEmail(input.createdByEmail)
      })
      .select('*')
      .single();
    assertNoError(error, 'createSavedReply');
    return {
      id: data.id,
      title: data.title,
      shortcut: data.shortcut,
      categorySlug: data.category_slug,
      bodyText: data.body_text,
      isActive: Boolean(data.is_active),
      usageCount: Number(data.usage_count || 0),
      createdByEmail: data.created_by_email,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async updateSavedReply(id: string, patch: Partial<SupportSavedReply>): Promise<SupportSavedReply | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.shortcut !== undefined) dbPatch.shortcut = patch.shortcut || null;
    if (patch.categorySlug !== undefined) dbPatch.category_slug = patch.categorySlug || null;
    if (patch.bodyText !== undefined) dbPatch.body_text = patch.bodyText;
    if (patch.isActive !== undefined) dbPatch.is_active = patch.isActive;
    const { data, error } = await this.getClient().from('support_saved_replies').update(dbPatch).eq('id', id).select('*').maybeSingle();
    assertNoError(error, 'updateSavedReply');
    if (!data) return null;
    return {
      id: data.id,
      title: data.title,
      shortcut: data.shortcut,
      categorySlug: data.category_slug,
      bodyText: data.body_text,
      isActive: Boolean(data.is_active),
      usageCount: Number(data.usage_count || 0),
      createdByEmail: data.created_by_email,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async deleteSavedReply(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_saved_replies').delete().eq('id', id);
    assertNoError(error, 'deleteSavedReply');
    return true;
  }

  async incrementSavedReplyUsage(id: string): Promise<void> {
    const cur = await this.getClient().from('support_saved_replies').select('usage_count').eq('id', id).maybeSingle();
    if (cur.data) {
      await this.getClient()
        .from('support_saved_replies')
        .update({ usage_count: Number(cur.data.usage_count || 0) + 1 })
        .eq('id', id);
    }
  }

  async listAutomationRules(): Promise<SupportAutomationRule[]> {
    const { data, error } = await this.getClient()
      .from('support_automation_rules')
      .select('*')
      .order('priority_order', { ascending: true });
    assertNoError(error, 'listAutomationRules');
    return (data || []).map((r: any) => ({
      id: r.id,
      name: r.name,
      description: r.description || '',
      isEnabled: Boolean(r.is_enabled),
      priorityOrder: Number(r.priority_order || 100),
      trigger: r.trigger,
      matchMode: r.match_mode,
      conditions: Array.isArray(r.conditions) ? r.conditions : [],
      actions: Array.isArray(r.actions) ? r.actions : [],
      lastTriggeredAt: r.last_triggered_at,
      triggerCount: Number(r.trigger_count || 0),
      createdByEmail: r.created_by_email,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    }));
  }

  async createAutomationRule(
    input: Omit<SupportAutomationRule, 'id' | 'triggerCount' | 'lastTriggeredAt' | 'createdAt' | 'updatedAt'>
  ): Promise<SupportAutomationRule> {
    const { data, error } = await this.getClient()
      .from('support_automation_rules')
      .insert({
        name: input.name,
        description: input.description || '',
        is_enabled: input.isEnabled !== false,
        priority_order: input.priorityOrder ?? 100,
        trigger: input.trigger,
        match_mode: input.matchMode || 'all',
        conditions: input.conditions || [],
        actions: input.actions || [],
        created_by_email: normalizeEmail(input.createdByEmail)
      })
      .select('*')
      .single();
    assertNoError(error, 'createAutomationRule');
    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      isEnabled: Boolean(data.is_enabled),
      priorityOrder: Number(data.priority_order || 100),
      trigger: data.trigger,
      matchMode: data.match_mode,
      conditions: Array.isArray(data.conditions) ? data.conditions : [],
      actions: Array.isArray(data.actions) ? data.actions : [],
      lastTriggeredAt: data.last_triggered_at,
      triggerCount: Number(data.trigger_count || 0),
      createdByEmail: data.created_by_email,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async updateAutomationRule(id: string, patch: Partial<SupportAutomationRule>): Promise<SupportAutomationRule | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) dbPatch.name = patch.name;
    if (patch.description !== undefined) dbPatch.description = patch.description;
    if (patch.isEnabled !== undefined) dbPatch.is_enabled = patch.isEnabled;
    if (patch.priorityOrder !== undefined) dbPatch.priority_order = patch.priorityOrder;
    if (patch.trigger !== undefined) dbPatch.trigger = patch.trigger;
    if (patch.matchMode !== undefined) dbPatch.match_mode = patch.matchMode;
    if (patch.conditions !== undefined) dbPatch.conditions = patch.conditions;
    if (patch.actions !== undefined) dbPatch.actions = patch.actions;
    const { data, error } = await this.getClient().from('support_automation_rules').update(dbPatch).eq('id', id).select('*').maybeSingle();
    assertNoError(error, 'updateAutomationRule');
    if (!data) return null;
    return {
      id: data.id,
      name: data.name,
      description: data.description || '',
      isEnabled: Boolean(data.is_enabled),
      priorityOrder: Number(data.priority_order || 100),
      trigger: data.trigger,
      matchMode: data.match_mode,
      conditions: Array.isArray(data.conditions) ? data.conditions : [],
      actions: Array.isArray(data.actions) ? data.actions : [],
      lastTriggeredAt: data.last_triggered_at,
      triggerCount: Number(data.trigger_count || 0),
      createdByEmail: data.created_by_email,
      createdAt: data.created_at,
      updatedAt: data.updated_at
    };
  }

  async deleteAutomationRule(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_automation_rules').delete().eq('id', id);
    assertNoError(error, 'deleteAutomationRule');
    return true;
  }

  async recordRuleTriggered(id: string): Promise<void> {
    const cur = await this.getClient().from('support_automation_rules').select('trigger_count').eq('id', id).maybeSingle();
    if (cur.data) {
      await this.getClient()
        .from('support_automation_rules')
        .update({ trigger_count: Number(cur.data.trigger_count || 0) + 1, last_triggered_at: new Date().toISOString() })
        .eq('id', id);
    }
  }

  async createNotification(input: Omit<SupportNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SupportNotification | null> {
    const { data, error } = await this.getClient()
      .from('support_notifications')
      .upsert(
        {
          recipient_user_id: input.recipientUserId || null,
          recipient_email: normalizeEmail(input.recipientEmail),
          recipient_role: input.recipientRole,
          ticket_id: input.ticketId || null,
          ticket_number: input.ticketNumber || null,
          type: input.type,
          title: input.title,
          body: input.body,
          dedupe_key: input.dedupeKey
        },
        { onConflict: 'dedupe_key', ignoreDuplicates: true }
      )
      .select('*')
      .maybeSingle();
    if (error) return null;
    if (!data) return null;
    return {
      id: data.id,
      recipientUserId: data.recipient_user_id,
      recipientEmail: data.recipient_email,
      recipientRole: data.recipient_role,
      ticketId: data.ticket_id,
      ticketNumber: data.ticket_number,
      type: data.type,
      title: data.title,
      body: data.body,
      isRead: Boolean(data.is_read),
      dedupeKey: data.dedupe_key,
      createdAt: data.created_at
    };
  }

  async listNotifications(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<SupportNotification[]> {
    let q = this.getClient()
      .from('support_notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (role === 'admin') {
      q = q.eq('recipient_role', 'admin');
    } else if (userId) {
      q = q.eq('recipient_user_id', userId).eq('recipient_role', 'customer');
    } else {
      q = q.ilike('recipient_email', normalizeEmail(recipientEmail)).eq('recipient_role', 'customer');
    }
    const { data, error } = await q;
    assertNoError(error, 'listNotifications');
    return (data || []).map((r: any) => ({
      id: r.id,
      recipientUserId: r.recipient_user_id,
      recipientEmail: r.recipient_email,
      recipientRole: r.recipient_role,
      ticketId: r.ticket_id,
      ticketNumber: r.ticket_number,
      type: r.type,
      title: r.title,
      body: r.body,
      isRead: Boolean(r.is_read),
      dedupeKey: r.dedupe_key,
      createdAt: r.created_at
    }));
  }

  async markNotificationRead(id: string, recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<boolean> {
    let q = this.getClient().from('support_notifications').update({ is_read: true }).eq('id', id);
    if (role === 'admin') q = q.eq('recipient_role', 'admin');
    else if (userId) q = q.eq('recipient_user_id', userId);
    else q = q.ilike('recipient_email', normalizeEmail(recipientEmail));
    const { error } = await q;
    assertNoError(error, 'markNotificationRead');
    return true;
  }

  async markAllNotificationsRead(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<number> {
    let q = this.getClient().from('support_notifications').update({ is_read: true }).eq('is_read', false);
    if (role === 'admin') q = q.eq('recipient_role', 'admin');
    else if (userId) q = q.eq('recipient_user_id', userId);
    else q = q.ilike('recipient_email', normalizeEmail(recipientEmail));
    const { data, error } = await q.select('id');
    assertNoError(error, 'markAllNotificationsRead');
    return (data || []).length;
  }

  async listKbArticles(options?: { publishedOnly?: boolean; category?: string; search?: string }): Promise<SupportKbArticle[]> {
    let q = this.getClient()
      .from('support_kb_articles')
      .select('*')
      .order('is_featured', { ascending: false })
      .order('updated_at', { ascending: false });
    if (options?.publishedOnly) q = q.eq('is_published', true);
    if (options?.category && options.category !== 'all') q = q.eq('category', options.category);
    if (options?.search && options.search.trim()) {
      const s = options.search.trim().replace(/[%,()]/g, '');
      q = q.or(`title.ilike.%${s}%,summary.ilike.%${s}%,content.ilike.%${s}%`);
    }
    const { data, error } = await q;
    assertNoError(error, 'listKbArticles');
    return (data || []).map(mapKbRow);
  }

  async getKbArticleByIdOrSlug(idOrSlug: string, publishedOnly = false): Promise<SupportKbArticle | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    let q = this.getClient().from('support_kb_articles').select('*');
    q = isUuid ? q.eq('id', idOrSlug) : q.eq('slug', idOrSlug);
    if (publishedOnly) q = q.eq('is_published', true);
    const { data, error } = await q.maybeSingle();
    assertNoError(error, 'getKbArticleByIdOrSlug');
    return data ? mapKbRow(data) : null;
  }

  async createKbArticle(
    input: Omit<SupportKbArticle, 'id' | 'viewCount' | 'helpfulCount' | 'unhelpfulCount' | 'createdAt' | 'updatedAt'>
  ): Promise<SupportKbArticle> {
    const { data, error } = await this.getClient()
      .from('support_kb_articles')
      .insert({
        slug: slugify(input.slug || input.title),
        title: input.title,
        category: input.category,
        summary: input.summary || '',
        content: input.content,
        tags: input.tags || [],
        is_published: input.isPublished !== false,
        is_featured: Boolean(input.isFeatured),
        related_slugs: input.relatedSlugs || [],
        created_by_email: normalizeEmail(input.createdByEmail)
      })
      .select('*')
      .single();
    assertNoError(error, 'createKbArticle');
    return mapKbRow(data);
  }

  async updateKbArticle(id: string, patch: Partial<SupportKbArticle>): Promise<SupportKbArticle | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.slug !== undefined) dbPatch.slug = slugify(patch.slug);
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.category !== undefined) dbPatch.category = patch.category;
    if (patch.summary !== undefined) dbPatch.summary = patch.summary;
    if (patch.content !== undefined) dbPatch.content = patch.content;
    if (patch.tags !== undefined) dbPatch.tags = patch.tags;
    if (patch.isPublished !== undefined) dbPatch.is_published = patch.isPublished;
    if (patch.isFeatured !== undefined) dbPatch.is_featured = patch.isFeatured;
    if (patch.relatedSlugs !== undefined) dbPatch.related_slugs = patch.relatedSlugs;
    const { data, error } = await this.getClient().from('support_kb_articles').update(dbPatch).eq('id', id).select('*').maybeSingle();
    assertNoError(error, 'updateKbArticle');
    return data ? mapKbRow(data) : null;
  }

  async deleteKbArticle(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_kb_articles').delete().eq('id', id);
    assertNoError(error, 'deleteKbArticle');
    return true;
  }

  async recordKbFeedback(articleId: string, voterKey: string, isHelpful: boolean, comment?: string) {
    const db = this.getClient();
    const { error: fbErr } = await db.from('support_kb_feedback').insert({
      article_id: articleId,
      voter_key: voterKey,
      is_helpful: isHelpful,
      comment: comment || null
    });
    if (fbErr) {
      const article = await this.getKbArticleByIdOrSlug(articleId);
      return { alreadyVoted: true, article };
    }
    const article = await this.getKbArticleByIdOrSlug(articleId);
    if (article) {
      await db
        .from('support_kb_articles')
        .update(isHelpful ? { helpful_count: article.helpfulCount + 1 } : { unhelpful_count: article.unhelpfulCount + 1 })
        .eq('id', article.id);
      return { alreadyVoted: false, article: await this.getKbArticleByIdOrSlug(article.id) };
    }
    return { alreadyVoted: false, article: null };
  }

  async incrementKbView(id: string): Promise<void> {
    const article = await this.getKbArticleByIdOrSlug(id);
    if (article) {
      await this.getClient().from('support_kb_articles').update({ view_count: article.viewCount + 1 }).eq('id', article.id);
    }
  }

  async listCustomers(search?: string): Promise<SupportCustomerProfile[]> {
    const { data: tickets, error } = await this.getClient()
      .from('support_tickets')
      .select('user_id, requester_email, requester_name, requester_verified, status, last_message_at, csat_score')
      .order('last_message_at', { ascending: false })
      .limit(1000);
    assertNoError(error, 'listCustomers');

    const { data: tagRows } = await this.getClient().from('support_customer_tags').select('*');
    const tagsByEmail = new Map<string, string[]>();
    for (const row of tagRows || []) {
      const e = normalizeEmail(row.customer_email);
      tagsByEmail.set(e, [...(tagsByEmail.get(e) || []), row.tag]);
    }

    const openSet = new Set(['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
    const map = new Map<string, SupportCustomerProfile & { csatSum: number; csatCnt: number }>();
    for (const t of tickets || []) {
      const email = normalizeEmail(t.requester_email);
      const cur = map.get(email) || {
        email,
        userId: t.user_id || null,
        displayName: t.requester_name || email.split('@')[0],
        verified: Boolean(t.requester_verified),
        ticketCount: 0,
        openTicketCount: 0,
        lastContactAt: t.last_message_at,
        averageCsat: null,
        tags: tagsByEmail.get(email) || [],
        notes: [],
        csatSum: 0,
        csatCnt: 0
      };
      cur.ticketCount++;
      if (openSet.has(t.status)) cur.openTicketCount++;
      if (t.requester_verified) cur.verified = true;
      if (t.user_id && !cur.userId) cur.userId = t.user_id;
      if (typeof t.csat_score === 'number') {
        cur.csatSum += t.csat_score;
        cur.csatCnt++;
      }
      map.set(email, cur);
    }

    let list = [...map.values()].map(({ csatSum, csatCnt, ...c }) => ({
      ...c,
      averageCsat: csatCnt > 0 ? Math.round((csatSum / csatCnt) * 100) / 100 : null
    }));
    if (search && search.trim()) {
      const s = search.trim().toLowerCase();
      list = list.filter((c) => c.email.includes(s) || c.displayName.toLowerCase().includes(s));
    }
    return list;
  }

  async getCustomerProfile(email: string): Promise<SupportCustomerProfile | null> {
    const normalized = normalizeEmail(email);
    const list = await this.listCustomers(normalized);
    const base = list.find((c) => c.email === normalized);
    const { data: noteRows } = await this.getClient()
      .from('support_customer_notes')
      .select('*')
      .ilike('customer_email', normalized)
      .order('created_at', { ascending: false });
    const { data: tagRows } = await this.getClient()
      .from('support_customer_tags')
      .select('*')
      .ilike('customer_email', normalized);

    const notes: SupportCustomerNote[] = (noteRows || []).map((r: any) => ({
      id: r.id,
      customerEmail: r.customer_email,
      customerUserId: r.customer_user_id,
      noteText: r.note_text,
      createdByEmail: r.created_by_email,
      createdAt: r.created_at
    }));
    const tags = (tagRows || []).map((r: any) => r.tag);

    if (!base) {
      if (notes.length === 0 && tags.length === 0) return null;
      return {
        email: normalized,
        displayName: normalized.split('@')[0],
        verified: false,
        ticketCount: 0,
        openTicketCount: 0,
        tags,
        notes
      };
    }
    return { ...base, tags, notes };
  }

  async addCustomerNote(email: string, noteText: string, createdByEmail: string, customerUserId?: string | null): Promise<SupportCustomerNote> {
    const { data, error } = await this.getClient()
      .from('support_customer_notes')
      .insert({
        customer_email: normalizeEmail(email),
        customer_user_id: customerUserId || null,
        note_text: noteText,
        created_by_email: normalizeEmail(createdByEmail)
      })
      .select('*')
      .single();
    assertNoError(error, 'addCustomerNote');
    return {
      id: data.id,
      customerEmail: data.customer_email,
      customerUserId: data.customer_user_id,
      noteText: data.note_text,
      createdByEmail: data.created_by_email,
      createdAt: data.created_at
    };
  }

  async setCustomerTags(email: string, tags: string[], createdByEmail: string): Promise<string[]> {
    const normalized = normalizeEmail(email);
    const unique = Array.from(new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))).slice(0, 20);
    const db = this.getClient();
    await db.from('support_customer_tags').delete().ilike('customer_email', normalized);
    if (unique.length > 0) {
      await db.from('support_customer_tags').insert(
        unique.map((tag) => ({
          customer_email: normalized,
          tag,
          created_by_email: normalizeEmail(createdByEmail)
        }))
      );
    }
    return unique;
  }

  async getEmailAccount(emailAddress: string): Promise<EmailAccountRecord | null> {
    const { data, error } = await this.getClient()
      .from('support_email_accounts')
      .select('*')
      .ilike('email_address', normalizeEmail(emailAddress))
      .maybeSingle();
    assertNoError(error, 'getEmailAccount');
    return data ? mapEmailAccountRow(data) : null;
  }

  async upsertEmailAccount(input: Partial<EmailAccountRecord> & { emailAddress: string }): Promise<EmailAccountRecord> {
    const payload: Record<string, unknown> = {
      email_address: normalizeEmail(input.emailAddress),
      provider: 'gmail_oauth',
      updated_at: new Date().toISOString()
    };
    if (input.status !== undefined) payload.status = input.status;
    if (input.accessTokenEncrypted !== undefined) payload.access_token_encrypted = input.accessTokenEncrypted;
    if (input.refreshTokenEncrypted !== undefined) payload.refresh_token_encrypted = input.refreshTokenEncrypted;
    if (input.tokenExpiresAt !== undefined) payload.token_expires_at = input.tokenExpiresAt;
    if (input.grantedScopes !== undefined) payload.granted_scopes = input.grantedScopes;
    if (input.lastHistoryId !== undefined) payload.last_history_id = input.lastHistoryId;
    if (input.lastSyncAt !== undefined) payload.last_sync_at = input.lastSyncAt;
    if (input.lastSuccessAt !== undefined) payload.last_success_at = input.lastSuccessAt;
    if (input.lastError !== undefined) payload.last_error = input.lastError;
    if (input.connectedByEmail !== undefined) payload.connected_by_email = input.connectedByEmail;
    if (input.connectedAt !== undefined) payload.connected_at = input.connectedAt;

    const { data, error } = await this.getClient()
      .from('support_email_accounts')
      .upsert(payload, { onConflict: 'email_address' })
      .select('*')
      .single();
    assertNoError(error, 'upsertEmailAccount');
    return mapEmailAccountRow(data);
  }

  async addEmailSyncLog(input: Omit<SupportEmailSyncLog, 'id'>): Promise<SupportEmailSyncLog> {
    const { data, error } = await this.getClient()
      .from('support_email_sync_logs')
      .insert({
        email_address: normalizeEmail(input.emailAddress),
        sync_type: input.syncType,
        status: input.status,
        messages_scanned: input.messagesScanned,
        messages_imported: input.messagesImported,
        tickets_created: input.ticketsCreated,
        tickets_updated: input.ticketsUpdated,
        duplicates_skipped: input.duplicatesSkipped,
        error_message: input.errorMessage || null,
        history_id_after: input.historyIdAfter || null,
        duration_ms: input.durationMs,
        started_at: input.startedAt,
        finished_at: input.finishedAt
      })
      .select('*')
      .single();
    assertNoError(error, 'addEmailSyncLog');
    return mapSyncLogRow(data);
  }

  async listEmailSyncLogs(limit = 30): Promise<SupportEmailSyncLog[]> {
    const { data, error } = await this.getClient()
      .from('support_email_sync_logs')
      .select('*')
      .order('started_at', { ascending: false })
      .limit(Math.min(100, Math.max(1, limit)));
    assertNoError(error, 'listEmailSyncLogs');
    return (data || []).map(mapSyncLogRow);
  }

  async recordEmailMessageMap(input: {
    gmailMessageId: string;
    gmailThreadId: string;
    ticketId: string;
    messageId: string;
    direction: 'inbound' | 'outbound';
    rfcMessageId?: string | null;
  }): Promise<void> {
    await this.getClient().from('support_email_message_map').upsert(
      {
        gmail_message_id: input.gmailMessageId,
        gmail_thread_id: input.gmailThreadId,
        ticket_id: input.ticketId,
        message_id: input.messageId,
        direction: input.direction,
        rfc_message_id: input.rfcMessageId || null
      },
      { onConflict: 'gmail_message_id', ignoreDuplicates: true }
    );
  }

  async getSettings(): Promise<SupportSettings> {
    const { data, error } = await this.getClient()
      .from('support_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();
    assertNoError(error, 'getSettings');
    if (!data?.config) return { ...DEFAULT_SUPPORT_SETTINGS };
    return {
      ...DEFAULT_SUPPORT_SETTINGS,
      ...data.config,
      supportInboxEmail: SUPPORT_INBOX_EMAIL,
      slaFirstResponseMinutes: {
        ...DEFAULT_SUPPORT_SETTINGS.slaFirstResponseMinutes,
        ...(data.config.slaFirstResponseMinutes || {})
      },
      slaResolutionMinutes: {
        ...DEFAULT_SUPPORT_SETTINGS.slaResolutionMinutes,
        ...(data.config.slaResolutionMinutes || {})
      },
      updatedAt: data.updated_at || DEFAULT_SUPPORT_SETTINGS.updatedAt
    };
  }

  async updateSettings(patch: Partial<SupportSettings>, updatedByEmail: string): Promise<SupportSettings> {
    const current = await this.getSettings();
    const merged: SupportSettings = {
      ...current,
      ...patch,
      supportInboxEmail: SUPPORT_INBOX_EMAIL,
      slaFirstResponseMinutes: {
        ...current.slaFirstResponseMinutes,
        ...(patch.slaFirstResponseMinutes || {})
      },
      slaResolutionMinutes: {
        ...current.slaResolutionMinutes,
        ...(patch.slaResolutionMinutes || {})
      },
      updatedAt: new Date().toISOString()
    };
    const { error } = await this.getClient().from('support_settings').upsert({
      id: 'default',
      config: merged,
      updated_by_email: normalizeEmail(updatedByEmail),
      updated_at: merged.updatedAt
    });
    assertNoError(error, 'updateSettings');
    return merged;
  }

  async listAdmins(): Promise<SupportAdminMember[]> {
    const { data, error } = await this.getClient()
      .from('support_admins')
      .select('*')
      .order('created_at', { ascending: true });
    assertNoError(error, 'listAdmins');
    return (data || []).map((r: any) => ({
      id: r.id,
      email: r.email,
      userId: r.user_id,
      displayName: r.display_name,
      role: r.role,
      isActive: Boolean(r.is_active),
      createdAt: r.created_at
    }));
  }

  async upsertAdmin(input: { email: string; displayName: string; role: 'owner' | 'admin' | 'agent'; isActive: boolean }): Promise<SupportAdminMember> {
    const { data, error } = await this.getClient()
      .from('support_admins')
      .upsert(
        {
          email: normalizeEmail(input.email),
          display_name: input.displayName.trim() || 'Support Admin',
          role: input.role,
          is_active: input.isActive,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'email' }
      )
      .select('*')
      .single();
    assertNoError(error, 'upsertAdmin');
    return {
      id: data.id,
      email: data.email,
      userId: data.user_id,
      displayName: data.display_name,
      role: data.role,
      isActive: Boolean(data.is_active),
      createdAt: data.created_at
    };
  }

  async deleteAdmin(id: string): Promise<boolean> {
    const { error } = await this.getClient().from('support_admins').delete().eq('id', id).neq('role', 'owner');
    assertNoError(error, 'deleteAdmin');
    return true;
  }

  async getCustomerPreferences(userId: string): Promise<SupportCustomerPreferences | null> {
    const { data, error } = await this.getClient()
      .from('support_customer_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();
    assertNoError(error, 'getCustomerPreferences');
    return data ? mapPreferencesRow(data) : null;
  }

  async upsertCustomerPreferences(input: {
    userId: string;
    email: string;
    emailOptIn: boolean;
    notifyTicketCreated?: boolean;
    notifyHumanReply?: boolean;
    notifyStatusChange?: boolean;
  }): Promise<SupportCustomerPreferences> {
    const { data, error } = await this.getClient()
      .from('support_customer_preferences')
      .upsert(
        {
          user_id: input.userId,
          email: normalizeEmail(input.email),
          email_opt_in: Boolean(input.emailOptIn),
          notify_ticket_created: input.notifyTicketCreated !== false,
          notify_human_reply: input.notifyHumanReply !== false,
          notify_status_change: input.notifyStatusChange !== false,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id' }
      )
      .select('*')
      .single();
    assertNoError(error, 'upsertCustomerPreferences');
    return mapPreferencesRow(data);
  }

  async createFeroConversation(
    input: Omit<FeroSupportConversation, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<FeroSupportConversation> {
    const { data, error } = await this.getClient()
      .from('support_fero_conversations')
      .insert({
        user_id: input.userId || null,
        guest_token_hash: input.guestTokenHash || null,
        requester_email: input.requesterEmail ? normalizeEmail(input.requesterEmail) : null,
        requester_name: input.requesterName || null,
        title: input.title || 'FERO Support Chat',
        status: input.status || 'active',
        outcome: input.outcome || null,
        escalated_ticket_id: input.escalatedTicketId || null,
        last_message_preview: input.lastMessagePreview || null,
        last_message_at: input.lastMessageAt || new Date().toISOString(),
        ended_at: input.endedAt || null
      })
      .select('*')
      .single();
    assertNoError(error, 'createFeroConversation');
    return mapFeroConversationRow(data);
  }

  async getFeroConversationById(id: string): Promise<FeroSupportConversation | null> {
    const { data, error } = await this.getClient()
      .from('support_fero_conversations')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    assertNoError(error, 'getFeroConversationById');
    return data ? mapFeroConversationRow(data) : null;
  }

  async listFeroConversations(options: { userId?: string; guestTokenHash?: string; limit?: number }): Promise<FeroSupportConversation[]> {
    const limit = Math.min(50, Math.max(1, options.limit || 25));
    let q = this.getClient()
      .from('support_fero_conversations')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(limit);
    if (options.userId) {
      q = q.eq('user_id', options.userId);
    } else if (options.guestTokenHash) {
      q = q.eq('guest_token_hash', options.guestTokenHash);
    } else {
      return [];
    }
    const { data, error } = await q;
    assertNoError(error, 'listFeroConversations');
    return (data || []).map(mapFeroConversationRow);
  }

  async updateFeroConversation(id: string, patch: Partial<FeroSupportConversation>): Promise<FeroSupportConversation | null> {
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.title !== undefined) dbPatch.title = patch.title;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.outcome !== undefined) dbPatch.outcome = patch.outcome;
    if (patch.escalatedTicketId !== undefined) dbPatch.escalated_ticket_id = patch.escalatedTicketId;
    if (patch.requesterEmail !== undefined) dbPatch.requester_email = patch.requesterEmail ? normalizeEmail(patch.requesterEmail) : null;
    if (patch.requesterName !== undefined) dbPatch.requester_name = patch.requesterName;
    if (patch.lastMessagePreview !== undefined) dbPatch.last_message_preview = patch.lastMessagePreview;
    if (patch.lastMessageAt !== undefined) dbPatch.last_message_at = patch.lastMessageAt;
    if (patch.endedAt !== undefined) dbPatch.ended_at = patch.endedAt;
    const { data, error } = await this.getClient()
      .from('support_fero_conversations')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle();
    assertNoError(error, 'updateFeroConversation');
    return data ? mapFeroConversationRow(data) : null;
  }

  async addFeroMessage(input: Omit<FeroSupportMessage, 'id' | 'createdAt'>): Promise<FeroSupportMessage> {
    const { data, error } = await this.getClient()
      .from('support_fero_messages')
      .insert({
        conversation_id: input.conversationId,
        sender_type: input.senderType,
        content: input.content,
        metadata: input.metadata || {}
      })
      .select('*')
      .single();
    assertNoError(error, 'addFeroMessage');
    return mapFeroMessageRow(data);
  }

  async listFeroMessages(conversationId: string, limit = 100): Promise<FeroSupportMessage[]> {
    const { data, error } = await this.getClient()
      .from('support_fero_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true })
      .limit(Math.min(200, Math.max(1, limit)));
    assertNoError(error, 'listFeroMessages');
    return (data || []).map(mapFeroMessageRow);
  }

  async createFeroEscalation(input: Omit<FeroEscalationRecord, 'id' | 'createdAt'>): Promise<FeroEscalationRecord> {
    const { data, error } = await this.getClient()
      .from('support_fero_escalations')
      .insert({
        conversation_id: input.conversationId,
        ticket_id: input.ticketId,
        user_id: input.userId || null,
        requester_email: normalizeEmail(input.requesterEmail),
        customer_problem: input.customerProblem,
        ai_understanding: input.aiUnderstanding,
        steps_attempted: input.stepsAttempted || [],
        step_results: input.stepResults || null,
        error_details: input.errorDetails || null,
        conversation_context: input.conversationContext,
        escalation_reason: input.escalationReason,
        consent_given_at: input.consentGivenAt
      })
      .select('*')
      .single();
    assertNoError(error, 'createFeroEscalation');
    return mapFeroEscalationRow(data);
  }

  async getFeroEscalationByTicketId(ticketId: string): Promise<FeroEscalationRecord | null> {
    const { data, error } = await this.getClient()
      .from('support_fero_escalations')
      .select('*')
      .eq('ticket_id', ticketId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    assertNoError(error, 'getFeroEscalationByTicketId');
    return data ? mapFeroEscalationRow(data) : null;
  }

  async findOpenTicketsForCustomer(userId?: string | null, email?: string | null): Promise<SupportTicket[]> {
    if (!userId && !email) return [];
    let q = this.getClient()
      .from('support_tickets')
      .select('*')
      .is('merged_into_ticket_id', null)
      .in('status', ['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated'])
      .order('updated_at', { ascending: false })
      .limit(5);
    if (userId) q = q.eq('user_id', userId);
    else if (email) q = q.ilike('requester_email', normalizeEmail(email));
    const { data, error } = await q;
    assertNoError(error, 'findOpenTicketsForCustomer');
    return (data || []).map(mapTicketRow);
  }

  async getAnalytics(rangeDays: number): Promise<SupportAnalyticsSummary> {
    const [{ data: ticketRows, error }, categories] = await Promise.all([
      this.getClient().from('support_tickets').select('*').limit(5000),
      this.listCategories(true)
    ]);
    assertNoError(error, 'getAnalytics');
    return computeAnalytics((ticketRows || []).map(mapTicketRow), categories, rangeDays);
  }
}

// ---------------------------------------------------------------------------
// Test-only InMemorySupportRepository (never used by the production server)
// ---------------------------------------------------------------------------
export class InMemorySupportRepository implements SupportRepository {
  readonly mode = 'memory' as const;
  private seq = 0;
  private tickets = new Map<string, SupportTicket>();
  private messages = new Map<string, SupportMessage>();
  private links = new Map<string, SupportTicketLink>();
  private events = new Map<string, SupportTicketEvent>();
  private attachments = new Map<string, SupportAttachment>();
  private storageObjects = new Map<string, Buffer>();
  private guestTokens = new Map<string, GuestTokenRecord>();
  private categories = new Map<string, SupportCategory>();
  private savedReplies = new Map<string, SupportSavedReply>();
  private rules = new Map<string, SupportAutomationRule>();
  private notifications = new Map<string, SupportNotification>();
  private kbArticles = new Map<string, SupportKbArticle>();
  private kbVotes = new Set<string>();
  private customerNotes = new Map<string, SupportCustomerNote[]>();
  private customerTags = new Map<string, string[]>();
  private emailAccounts = new Map<string, EmailAccountRecord>();
  private syncLogs: SupportEmailSyncLog[] = [];
  private settings: SupportSettings = { ...DEFAULT_SUPPORT_SETTINGS, updatedAt: new Date().toISOString() };
  private admins = new Map<string, SupportAdminMember>();
  private preferences = new Map<string, SupportCustomerPreferences>();
  private feroConversations = new Map<string, FeroSupportConversation>();
  private feroMessages = new Map<string, FeroSupportMessage>();
  private feroEscalations = new Map<string, FeroEscalationRecord>();

  constructor() {
    const now = new Date().toISOString();
    DEFAULT_SUPPORT_CATEGORIES.forEach((c) => {
      const id = crypto.randomUUID();
      this.categories.set(id, {
        id,
        slug: c.slug,
        name: c.name,
        description: c.description,
        defaultPriority: c.defaultPriority,
        sortOrder: c.sortOrder,
        isActive: true,
        isCustomerVisible: true,
        createdAt: now,
        updatedAt: now
      });
    });
    const ownerId = crypto.randomUUID();
    this.admins.set(ownerId, {
      id: ownerId,
      email: SUPPORT_OWNER_EMAIL,
      displayName: 'ULTRA+ Owner',
      role: 'owner',
      isActive: true,
      createdAt: now
    });
  }

  isConfigured(): boolean {
    return true;
  }

  async createTicket(input: Omit<SupportTicket, 'id' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & { ticketNumber?: string }): Promise<SupportTicket> {
    const now = new Date().toISOString();
    this.seq += 1;
    const year = new Date().getUTCFullYear();
    const ticket: SupportTicket = {
      ...input,
      id: crypto.randomUUID(),
      ticketNumber: input.ticketNumber || `ULTRA-${year}-${String(this.seq).padStart(6, '0')}`,
      requesterEmail: normalizeEmail(input.requesterEmail),
      emailSubjectNormalized: input.emailSubjectNormalized || normalizeEmailSubject(input.subject),
      tags: [...(input.tags || [])],
      createdAt: now,
      updatedAt: now
    };
    this.tickets.set(ticket.id, ticket);
    return { ...ticket };
  }

  async getTicketById(id: string): Promise<SupportTicket | null> {
    const t = this.tickets.get(id);
    return t ? { ...t, tags: [...t.tags] } : null;
  }

  async getTicketByNumber(ticketNumber: string): Promise<SupportTicket | null> {
    const target = ticketNumber.trim().toLowerCase();
    for (const t of this.tickets.values()) {
      if (t.ticketNumber.toLowerCase() === target) return { ...t, tags: [...t.tags] };
    }
    return null;
  }

  async findTicketByGmailThread(threadId: string): Promise<SupportTicket | null> {
    for (const t of this.tickets.values()) {
      if (t.gmailThreadId === threadId) return { ...t };
    }
    return null;
  }

  async findRecentDuplicateTicket(requesterEmail: string, normalizedSubject: string, withinHours = 24): Promise<SupportTicket | null> {
    const cutoff = Date.now() - withinHours * 3_600_000;
    const email = normalizeEmail(requesterEmail);
    const hits = [...this.tickets.values()]
      .filter(
        (t) =>
          !t.mergedIntoTicketId &&
          t.requesterEmail === email &&
          t.emailSubjectNormalized === normalizedSubject &&
          new Date(t.createdAt).getTime() >= cutoff
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return hits[0] ? { ...hits[0] } : null;
  }

  async listTickets(filters: TicketListFilters): Promise<PaginatedTicketsResult> {
    let items = [...this.tickets.values()];
    if (!filters.includeMerged) items = items.filter((t) => !t.mergedIntoTicketId);
    if (filters.userId) items = items.filter((t) => t.userId === filters.userId);
    if (filters.requesterEmail) {
      const e = normalizeEmail(filters.requesterEmail);
      items = items.filter((t) => t.requesterEmail === e);
    }
    if (filters.view === 'unassigned') items = items.filter((t) => !t.assigneeEmail);
    if (filters.view === 'my' && filters.assigneeEmail) {
      const e = normalizeEmail(filters.assigneeEmail);
      items = items.filter((t) => t.assigneeEmail?.toLowerCase() === e);
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'active') {
        const active = new Set(['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
        items = items.filter((t) => active.has(t.status));
      } else if (filters.status === 'open_group') {
        const openG = new Set(['new', 'open', 'in_progress', 'escalated']);
        items = items.filter((t) => openG.has(t.status));
      } else if (filters.status === 'pending_group') {
        const pendG = new Set(['waiting_customer', 'waiting_internal']);
        items = items.filter((t) => pendG.has(t.status));
      } else {
        items = items.filter((t) => t.status === filters.status);
      }
    }
    if (filters.priority && filters.priority !== 'all') {
      if (filters.priority === 'high_group') {
        const hg = new Set(['high', 'urgent', 'critical']);
        items = items.filter((t) => hg.has(t.priority));
      } else {
        items = items.filter((t) => t.priority === filters.priority);
      }
    }
    if (filters.category && filters.category !== 'all') items = items.filter((t) => t.categorySlug === filters.category);
    if (filters.source && filters.source !== 'all') {
      if (filters.source === 'fero_escalations' || filters.source === 'fero_ai_escalation') {
        items = items.filter((t) => t.source === 'fero_ai_escalation');
      } else if (filters.source === 'human_created') {
        items = items.filter((t) => t.source !== 'fero_ai_escalation');
      } else {
        items = items.filter((t) => t.source === filters.source);
      }
    }
    if (filters.tag) items = items.filter((t) => t.tags.includes(filters.tag!));
    if (filters.search && filters.search.trim()) {
      const s = filters.search.trim().toLowerCase();
      items = items.filter(
        (t) =>
          t.ticketNumber.toLowerCase().includes(s) ||
          t.subject.toLowerCase().includes(s) ||
          t.requesterEmail.toLowerCase().includes(s) ||
          t.requesterName.toLowerCase().includes(s) ||
          (t.lastMessagePreview || '').toLowerCase().includes(s)
      );
    }
    const dir = filters.sortDir === 'asc' ? 1 : -1;
    items.sort((a, b) => {
      if (filters.sortBy === 'priority') return (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * dir;
      if (filters.sortBy === 'created_at') return a.createdAt.localeCompare(b.createdAt) * dir;
      if (filters.sortBy === 'updated_at') return a.updatedAt.localeCompare(b.updatedAt) * dir;
      return a.lastMessageAt.localeCompare(b.lastMessageAt) * dir;
    });

    const page = Math.max(1, Number(filters.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize || 25)));
    const total = items.length;
    const slice = items.slice((page - 1) * pageSize, page * pageSize).map((t) => ({ ...t, tags: [...t.tags] }));
    return { items: slice, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) };
  }

  async updateTicket(id: string, patch: Partial<SupportTicket>): Promise<SupportTicket | null> {
    const cur = this.tickets.get(id);
    if (!cur) return null;
    const updated: SupportTicket = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    this.tickets.set(id, updated);
    return { ...updated };
  }

  async deleteTicket(id: string): Promise<boolean> {
    return this.tickets.delete(id);
  }

  async addMessage(input: Omit<SupportMessage, 'id' | 'createdAt' | 'attachments'>): Promise<SupportMessage> {
    if (input.gmailMessageId) {
      for (const m of this.messages.values()) {
        if (m.gmailMessageId === input.gmailMessageId) {
          throw new Error('DUPLICATE_GMAIL_MESSAGE_ID');
        }
      }
    }
    const msg: SupportMessage = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.messages.set(msg.id, msg);
    return { ...msg };
  }

  async listMessages(ticketId: string, includeInternal: boolean): Promise<SupportMessage[]> {
    return [...this.messages.values()]
      .filter((m) => m.ticketId === ticketId && (includeInternal || m.visibility === 'public'))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((m) => ({ ...m }));
  }

  async findMessageByGmailId(gmailMessageId: string): Promise<SupportMessage | null> {
    for (const m of this.messages.values()) {
      if (m.gmailMessageId === gmailMessageId) return { ...m };
    }
    return null;
  }

  async findMessageByIdempotencyKey(ticketId: string, key: string): Promise<SupportMessage | null> {
    for (const m of this.messages.values()) {
      if (m.ticketId === ticketId && m.idempotencyKey === key) return { ...m };
    }
    return null;
  }

  async updateMessage(id: string, patch: Partial<SupportMessage>): Promise<SupportMessage | null> {
    const cur = this.messages.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id };
    this.messages.set(id, next);
    return { ...next };
  }

  async addTicketLink(input: Omit<SupportTicketLink, 'id' | 'createdAt'>): Promise<SupportTicketLink> {
    const link: SupportTicketLink = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.links.set(link.id, link);
    return { ...link };
  }

  async listTicketLinks(ticketId: string): Promise<SupportTicketLink[]> {
    return [...this.links.values()]
      .filter((l) => l.ticketId === ticketId || l.linkedTicketId === ticketId)
      .map((l) => {
        const otherId = l.ticketId === ticketId ? l.linkedTicketId : l.ticketId;
        const other = this.tickets.get(otherId);
        return {
          ...l,
          linkedTicketId: otherId,
          linkedTicketNumber: other?.ticketNumber,
          linkedSubject: other?.subject,
          linkedStatus: other?.status
        };
      });
  }

  async deleteTicketLink(id: string): Promise<boolean> {
    return this.links.delete(id);
  }

  async addEvent(input: Omit<SupportTicketEvent, 'id' | 'createdAt'>): Promise<SupportTicketEvent> {
    const ev: SupportTicketEvent = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.events.set(ev.id, ev);
    return { ...ev };
  }

  async listEvents(ticketId: string): Promise<SupportTicketEvent[]> {
    return [...this.events.values()]
      .filter((e) => e.ticketId === ticketId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async addAttachment(input: Omit<SupportAttachment, 'id' | 'createdAt' | 'signedUrl'>): Promise<SupportAttachment> {
    const att: SupportAttachment = { ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    this.attachments.set(att.id, att);
    return { ...att };
  }

  async getAttachmentById(id: string): Promise<SupportAttachment | null> {
    const a = this.attachments.get(id);
    return a ? { ...a } : null;
  }

  async listAttachments(ticketId: string, includeInternal: boolean): Promise<SupportAttachment[]> {
    return [...this.attachments.values()]
      .filter((a) => a.ticketId === ticketId && (includeInternal || !a.isInternal));
  }

  async uploadAttachmentObject(storagePath: string, _contentType: string, data: Buffer): Promise<void> {
    this.storageObjects.set(storagePath, data);
  }

  async createAttachmentSignedUrl(storagePath: string, expiresInSec = 300): Promise<string | null> {
    if (!this.storageObjects.has(storagePath)) return null;
    return `https://signed.local/${encodeURIComponent(storagePath)}?exp=${Date.now() + expiresInSec * 1000}`;
  }

  async createGuestToken(input: { ticketId: string; email: string; tokenHash: string; expiresAt: string }): Promise<GuestTokenRecord> {
    const rec: GuestTokenRecord = {
      id: crypto.randomUUID(),
      ticketId: input.ticketId,
      email: normalizeEmail(input.email),
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedCount: 0,
      createdAt: new Date().toISOString()
    };
    this.guestTokens.set(rec.tokenHash, rec);
    return { ...rec };
  }

  async findGuestTokenByHash(tokenHash: string): Promise<GuestTokenRecord | null> {
    const rec = this.guestTokens.get(tokenHash);
    return rec ? { ...rec } : null;
  }

  async touchGuestToken(id: string): Promise<void> {
    for (const rec of this.guestTokens.values()) {
      if (rec.id === id) {
        rec.usedCount += 1;
        rec.lastUsedAt = new Date().toISOString();
      }
    }
  }

  async listCategories(includeInactive = false): Promise<SupportCategory[]> {
    return [...this.categories.values()]
      .filter((c) => includeInactive || (c.isActive && c.isCustomerVisible))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async upsertCategory(input: Partial<SupportCategory> & { slug: string; name: string }): Promise<SupportCategory> {
    const slug = slugify(input.slug);
    const existing = [...this.categories.values()].find((c) => c.slug === slug);
    const now = new Date().toISOString();
    const cat: SupportCategory = {
      id: existing?.id || crypto.randomUUID(),
      slug,
      name: input.name,
      description: input.description ?? existing?.description ?? '',
      defaultPriority: input.defaultPriority ?? existing?.defaultPriority ?? 'normal',
      defaultAssigneeEmail: input.defaultAssigneeEmail ?? existing?.defaultAssigneeEmail ?? null,
      sortOrder: input.sortOrder ?? existing?.sortOrder ?? 100,
      isActive: input.isActive ?? existing?.isActive ?? true,
      isCustomerVisible: input.isCustomerVisible ?? existing?.isCustomerVisible ?? true,
      createdAt: existing?.createdAt || now,
      updatedAt: now
    };
    this.categories.set(cat.id, cat);
    return { ...cat };
  }

  async deleteCategory(id: string): Promise<boolean> {
    return this.categories.delete(id);
  }

  async listSavedReplies(): Promise<SupportSavedReply[]> {
    return [...this.savedReplies.values()];
  }

  async createSavedReply(input: Omit<SupportSavedReply, 'id' | 'usageCount' | 'createdAt' | 'updatedAt'>): Promise<SupportSavedReply> {
    const now = new Date().toISOString();
    const r: SupportSavedReply = { ...input, id: crypto.randomUUID(), usageCount: 0, createdAt: now, updatedAt: now };
    this.savedReplies.set(r.id, r);
    return { ...r };
  }

  async updateSavedReply(id: string, patch: Partial<SupportSavedReply>): Promise<SupportSavedReply | null> {
    const cur = this.savedReplies.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    this.savedReplies.set(id, next);
    return { ...next };
  }

  async deleteSavedReply(id: string): Promise<boolean> {
    return this.savedReplies.delete(id);
  }

  async incrementSavedReplyUsage(id: string): Promise<void> {
    const cur = this.savedReplies.get(id);
    if (cur) cur.usageCount += 1;
  }

  async listAutomationRules(): Promise<SupportAutomationRule[]> {
    return [...this.rules.values()].sort((a, b) => a.priorityOrder - b.priorityOrder);
  }

  async createAutomationRule(
    input: Omit<SupportAutomationRule, 'id' | 'triggerCount' | 'lastTriggeredAt' | 'createdAt' | 'updatedAt'>
  ): Promise<SupportAutomationRule> {
    const now = new Date().toISOString();
    const r: SupportAutomationRule = {
      ...input,
      id: crypto.randomUUID(),
      triggerCount: 0,
      lastTriggeredAt: null,
      createdAt: now,
      updatedAt: now
    };
    this.rules.set(r.id, r);
    return { ...r };
  }

  async updateAutomationRule(id: string, patch: Partial<SupportAutomationRule>): Promise<SupportAutomationRule | null> {
    const cur = this.rules.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    this.rules.set(id, next);
    return { ...next };
  }

  async deleteAutomationRule(id: string): Promise<boolean> {
    return this.rules.delete(id);
  }

  async recordRuleTriggered(id: string): Promise<void> {
    const cur = this.rules.get(id);
    if (cur) {
      cur.triggerCount += 1;
      cur.lastTriggeredAt = new Date().toISOString();
    }
  }

  async createNotification(input: Omit<SupportNotification, 'id' | 'isRead' | 'createdAt'>): Promise<SupportNotification | null> {
    for (const n of this.notifications.values()) {
      if (n.dedupeKey === input.dedupeKey) return null;
    }
    const n: SupportNotification = {
      ...input,
      id: crypto.randomUUID(),
      isRead: false,
      createdAt: new Date().toISOString()
    };
    this.notifications.set(n.id, n);
    return { ...n };
  }

  async listNotifications(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<SupportNotification[]> {
    const email = normalizeEmail(recipientEmail);
    return [...this.notifications.values()]
      .filter((n) =>
        role === 'admin'
          ? n.recipientRole === 'admin'
          : n.recipientRole === 'customer' && (userId ? n.recipientUserId === userId : n.recipientEmail === email)
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async markNotificationRead(id: string): Promise<boolean> {
    const n = this.notifications.get(id);
    if (!n) return false;
    n.isRead = true;
    return true;
  }

  async markAllNotificationsRead(recipientEmail: string, role: 'admin' | 'customer', userId?: string): Promise<number> {
    const list = await this.listNotifications(recipientEmail, role, userId);
    let count = 0;
    for (const item of list) {
      const ref = this.notifications.get(item.id);
      if (ref && !ref.isRead) {
        ref.isRead = true;
        count++;
      }
    }
    return count;
  }

  async listKbArticles(options?: { publishedOnly?: boolean; category?: string; search?: string }): Promise<SupportKbArticle[]> {
    let list = [...this.kbArticles.values()];
    if (options?.publishedOnly) list = list.filter((a) => a.isPublished);
    if (options?.category && options.category !== 'all') list = list.filter((a) => a.category === options.category);
    if (options?.search?.trim()) {
      const s = options.search.trim().toLowerCase();
      list = list.filter((a) => a.title.toLowerCase().includes(s) || a.summary.toLowerCase().includes(s) || a.content.toLowerCase().includes(s));
    }
    return list;
  }

  async getKbArticleByIdOrSlug(idOrSlug: string, publishedOnly = false): Promise<SupportKbArticle | null> {
    for (const a of this.kbArticles.values()) {
      if ((a.id === idOrSlug || a.slug === idOrSlug) && (!publishedOnly || a.isPublished)) return { ...a };
    }
    return null;
  }

  async createKbArticle(
    input: Omit<SupportKbArticle, 'id' | 'viewCount' | 'helpfulCount' | 'unhelpfulCount' | 'createdAt' | 'updatedAt'>
  ): Promise<SupportKbArticle> {
    const now = new Date().toISOString();
    const a: SupportKbArticle = {
      ...input,
      id: crypto.randomUUID(),
      slug: slugify(input.slug || input.title),
      viewCount: 0,
      helpfulCount: 0,
      unhelpfulCount: 0,
      createdAt: now,
      updatedAt: now
    };
    this.kbArticles.set(a.id, a);
    return { ...a };
  }

  async updateKbArticle(id: string, patch: Partial<SupportKbArticle>): Promise<SupportKbArticle | null> {
    const cur = this.kbArticles.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: new Date().toISOString() };
    this.kbArticles.set(id, next);
    return { ...next };
  }

  async deleteKbArticle(id: string): Promise<boolean> {
    return this.kbArticles.delete(id);
  }

  async recordKbFeedback(articleId: string, voterKey: string, isHelpful: boolean) {
    const key = `${articleId}:${voterKey}`;
    const a = this.kbArticles.get(articleId);
    if (!a) return { alreadyVoted: false, article: null };
    if (this.kbVotes.has(key)) return { alreadyVoted: true, article: { ...a } };
    this.kbVotes.add(key);
    if (isHelpful) a.helpfulCount += 1;
    else a.unhelpfulCount += 1;
    return { alreadyVoted: false, article: { ...a } };
  }

  async incrementKbView(id: string): Promise<void> {
    const a = this.kbArticles.get(id);
    if (a) a.viewCount += 1;
  }

  async listCustomers(search?: string): Promise<SupportCustomerProfile[]> {
    const map = new Map<string, SupportCustomerProfile>();
    const openSet = new Set(['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
    for (const t of this.tickets.values()) {
      const e = normalizeEmail(t.requesterEmail);
      const cur = map.get(e) || {
        email: e,
        userId: t.userId || null,
        displayName: t.requesterName,
        verified: t.requesterVerified,
        ticketCount: 0,
        openTicketCount: 0,
        lastContactAt: t.lastMessageAt,
        tags: this.customerTags.get(e) || [],
        notes: this.customerNotes.get(e) || []
      };
      cur.ticketCount += 1;
      if (openSet.has(t.status)) cur.openTicketCount += 1;
      map.set(e, cur);
    }
    let list = [...map.values()];
    if (search?.trim()) {
      const s = search.trim().toLowerCase();
      list = list.filter((c) => c.email.includes(s) || c.displayName.toLowerCase().includes(s));
    }
    return list;
  }

  async getCustomerProfile(email: string): Promise<SupportCustomerProfile | null> {
    const e = normalizeEmail(email);
    const list = await this.listCustomers(e);
    return list.find((c) => c.email === e) || null;
  }

  async addCustomerNote(email: string, noteText: string, createdByEmail: string, customerUserId?: string | null): Promise<SupportCustomerNote> {
    const e = normalizeEmail(email);
    const note: SupportCustomerNote = {
      id: crypto.randomUUID(),
      customerEmail: e,
      customerUserId: customerUserId || null,
      noteText,
      createdByEmail,
      createdAt: new Date().toISOString()
    };
    this.customerNotes.set(e, [note, ...(this.customerNotes.get(e) || [])]);
    return note;
  }

  async setCustomerTags(email: string, tags: string[]): Promise<string[]> {
    const e = normalizeEmail(email);
    const unique = Array.from(new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean)));
    this.customerTags.set(e, unique);
    return unique;
  }

  async getEmailAccount(emailAddress: string): Promise<EmailAccountRecord | null> {
    const a = this.emailAccounts.get(normalizeEmail(emailAddress));
    return a ? { ...a } : null;
  }

  async upsertEmailAccount(input: Partial<EmailAccountRecord> & { emailAddress: string }): Promise<EmailAccountRecord> {
    const e = normalizeEmail(input.emailAddress);
    const existing = this.emailAccounts.get(e);
    const next: EmailAccountRecord = {
      id: existing?.id || crypto.randomUUID(),
      emailAddress: e,
      provider: 'gmail_oauth',
      status: input.status ?? existing?.status ?? 'disconnected',
      oauthConfigured: Boolean(process.env.GMAIL_OAUTH_CLIENT_ID && process.env.GMAIL_OAUTH_CLIENT_SECRET),
      accessTokenEncrypted: input.accessTokenEncrypted ?? existing?.accessTokenEncrypted ?? null,
      refreshTokenEncrypted: input.refreshTokenEncrypted ?? existing?.refreshTokenEncrypted ?? null,
      tokenExpiresAt: input.tokenExpiresAt ?? existing?.tokenExpiresAt ?? null,
      grantedScopes: input.grantedScopes ?? existing?.grantedScopes ?? [],
      lastHistoryId: input.lastHistoryId ?? existing?.lastHistoryId ?? null,
      lastSyncAt: input.lastSyncAt ?? existing?.lastSyncAt ?? null,
      lastSuccessAt: input.lastSuccessAt ?? existing?.lastSuccessAt ?? null,
      lastError: input.lastError ?? existing?.lastError ?? null,
      connectedByEmail: input.connectedByEmail ?? existing?.connectedByEmail ?? null,
      connectedAt: input.connectedAt ?? existing?.connectedAt ?? null,
      updatedAt: new Date().toISOString()
    };
    this.emailAccounts.set(e, next);
    return { ...next };
  }

  async addEmailSyncLog(input: Omit<SupportEmailSyncLog, 'id'>): Promise<SupportEmailSyncLog> {
    const log: SupportEmailSyncLog = { ...input, id: crypto.randomUUID() };
    this.syncLogs.unshift(log);
    return { ...log };
  }

  async listEmailSyncLogs(limit = 30): Promise<SupportEmailSyncLog[]> {
    return this.syncLogs.slice(0, limit);
  }

  async recordEmailMessageMap(): Promise<void> {}

  async getSettings(): Promise<SupportSettings> {
    return { ...this.settings };
  }

  async updateSettings(patch: Partial<SupportSettings>): Promise<SupportSettings> {
    this.settings = { ...this.settings, ...patch, supportInboxEmail: SUPPORT_INBOX_EMAIL, updatedAt: new Date().toISOString() };
    return { ...this.settings };
  }

  async listAdmins(): Promise<SupportAdminMember[]> {
    return [...this.admins.values()];
  }

  async upsertAdmin(input: { email: string; displayName: string; role: 'owner' | 'admin' | 'agent'; isActive: boolean }): Promise<SupportAdminMember> {
    const e = normalizeEmail(input.email);
    const existing = [...this.admins.values()].find((a) => a.email === e);
    const next: SupportAdminMember = {
      id: existing?.id || crypto.randomUUID(),
      email: e,
      displayName: input.displayName,
      role: input.role,
      isActive: input.isActive,
      createdAt: existing?.createdAt || new Date().toISOString()
    };
    this.admins.set(next.id, next);
    return next;
  }

  async deleteAdmin(id: string): Promise<boolean> {
    const cur = this.admins.get(id);
    if (!cur || cur.role === 'owner') return false;
    return this.admins.delete(id);
  }

  async getCustomerPreferences(userId: string): Promise<SupportCustomerPreferences | null> {
    const p = this.preferences.get(userId);
    return p ? { ...p } : null;
  }

  async upsertCustomerPreferences(input: {
    userId: string;
    email: string;
    emailOptIn: boolean;
    notifyTicketCreated?: boolean;
    notifyHumanReply?: boolean;
    notifyStatusChange?: boolean;
  }): Promise<SupportCustomerPreferences> {
    const next: SupportCustomerPreferences = {
      id: this.preferences.get(input.userId)?.id || crypto.randomUUID(),
      userId: input.userId,
      email: normalizeEmail(input.email),
      emailOptIn: Boolean(input.emailOptIn),
      notifyTicketCreated: input.notifyTicketCreated !== false,
      notifyHumanReply: input.notifyHumanReply !== false,
      notifyStatusChange: input.notifyStatusChange !== false,
      updatedAt: new Date().toISOString()
    };
    this.preferences.set(input.userId, next);
    return { ...next };
  }

  async createFeroConversation(
    input: Omit<FeroSupportConversation, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<FeroSupportConversation> {
    const now = new Date().toISOString();
    const conv: FeroSupportConversation = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now
    };
    this.feroConversations.set(conv.id, conv);
    return { ...conv };
  }

  async getFeroConversationById(id: string): Promise<FeroSupportConversation | null> {
    const c = this.feroConversations.get(id);
    return c ? { ...c } : null;
  }

  async listFeroConversations(options: { userId?: string; guestTokenHash?: string; limit?: number }): Promise<FeroSupportConversation[]> {
    const limit = Math.min(50, Math.max(1, options.limit || 25));
    return [...this.feroConversations.values()]
      .filter((c) => {
        if (options.userId) return c.userId === options.userId;
        if (options.guestTokenHash) return c.guestTokenHash === options.guestTokenHash;
        return false;
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))
      .slice(0, limit)
      .map((c) => ({ ...c }));
  }

  async updateFeroConversation(id: string, patch: Partial<FeroSupportConversation>): Promise<FeroSupportConversation | null> {
    const cur = this.feroConversations.get(id);
    if (!cur) return null;
    const next: FeroSupportConversation = {
      ...cur,
      ...patch,
      id: cur.id,
      updatedAt: new Date().toISOString()
    };
    this.feroConversations.set(id, next);
    return { ...next };
  }

  async addFeroMessage(input: Omit<FeroSupportMessage, 'id' | 'createdAt'>): Promise<FeroSupportMessage> {
    const msg: FeroSupportMessage = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString()
    };
    this.feroMessages.set(msg.id, msg);
    return { ...msg };
  }

  async listFeroMessages(conversationId: string, limit = 100): Promise<FeroSupportMessage[]> {
    return [...this.feroMessages.values()]
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(0, Math.min(200, Math.max(1, limit)))
      .map((m) => ({ ...m }));
  }

  async createFeroEscalation(input: Omit<FeroEscalationRecord, 'id' | 'createdAt'>): Promise<FeroEscalationRecord> {
    const rec: FeroEscalationRecord = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString()
    };
    this.feroEscalations.set(rec.id, rec);
    return { ...rec };
  }

  async getFeroEscalationByTicketId(ticketId: string): Promise<FeroEscalationRecord | null> {
    const hits = [...this.feroEscalations.values()]
      .filter((e) => e.ticketId === ticketId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return hits[0] ? { ...hits[0] } : null;
  }

  async findOpenTicketsForCustomer(userId?: string | null, email?: string | null): Promise<SupportTicket[]> {
    if (!userId && !email) return [];
    const active = new Set(['new', 'open', 'in_progress', 'waiting_customer', 'waiting_internal', 'escalated']);
    const normalizedEmail = email ? normalizeEmail(email) : null;
    return [...this.tickets.values()]
      .filter((t) => {
        if (t.mergedIntoTicketId || !active.has(t.status)) return false;
        if (userId && t.userId === userId) return true;
        if (normalizedEmail && t.requesterEmail === normalizedEmail) return true;
        return false;
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5)
      .map((t) => ({ ...t }));
  }

  async getAnalytics(rangeDays: number): Promise<SupportAnalyticsSummary> {
    return computeAnalytics([...this.tickets.values()], await this.listCategories(true), rangeDays);
  }
}

export const defaultSupportRepository = new SupabaseSupportRepository();
