// ULTRA+ Support Desk Client API Service
// Always attaches a real verified Supabase/Firebase JWT Bearer token (never plain email strings).

import { supabase } from '../lib/supabase';
import { auth } from '../lib/firebase';
import type {
  FeroConversationDetailResult,
  FeroEscalationPreviewResult,
  FeroEscalationRecord,
  FeroStatusInfo,
  FeroSupportConversation,
  FeroSupportMessage,
  PaginatedTicketsResult,
  SupportAdminMember,
  SupportAnalyticsSummary,
  SupportAutomationRule,
  SupportCategory,
  SupportCustomerNote,
  SupportCustomerPreferences,
  SupportCustomerProfile,
  SupportEmailAccountPublic,
  SupportEmailSyncLog,
  SupportKbArticle,
  SupportMessage,
  SupportNotification,
  SupportSavedReply,
  SupportSettings,
  SupportTicket,
  SupportTicketDetailResult,
  SupportTicketLinkType,
  SupportTicketPriority,
  SupportTicketSource,
  SupportTicketStatus
} from '../types/support';

export interface OutgoingAttachment {
  filename: string;
  mimeType: string;
  base64Data: string;
}

export class SupportApiError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = 'SUPPORT_API_ERROR', status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function getBearerHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...extra
  };

  // ULTRA+ can authenticate through Supabase OAuth or the legacy Firebase
  // Google sign-in flow. Always refresh an absent/near-expiry Supabase session
  // before falling back, so protected Support Desk calls carry a real JWT.
  try {
    const { data } = await supabase.auth.getSession();
    let session = data?.session || null;
    const expiresAtMs = session?.expires_at ? session.expires_at * 1000 : 0;

    if ((!session || expiresAtMs < Date.now() + 30_000)) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      session = refreshed?.session || session;
    }

    if (session?.access_token) {
      headers.Authorization = `Bearer ${session.access_token}`;
      return headers;
    }
  } catch {
    // Try the active Firebase identity below.
  }

  try {
    if (auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Public Support Desk requests may be unauthenticated.
  }

  return headers;
}

async function requestJson<T>(url: string, init: RequestInit = {}, extraHeaders?: Record<string, string>): Promise<T> {
  const headers = await getBearerHeaders({
    ...(init.headers as Record<string, string> | undefined),
    ...extraHeaders
  });
  const res = await fetch(url, { ...init, headers, credentials: 'include' });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON response
  }
  if (!res.ok || !json?.success) {
    const msg = json?.error?.message || `Request failed (${res.status})`;
    const code = json?.error?.code || 'HTTP_ERROR';
    throw new SupportApiError(msg, code, res.status);
  }
  return json.data as T;
}

export function fileToOutgoingAttachment(file: File): Promise<OutgoingAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64Data = result.includes(',') ? result.split(',')[1] : result;
      resolve({
        filename: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64Data
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read file "${file.name}"`));
    reader.readAsDataURL(file);
  });
}

export const supportApi = {
  // Public status & metadata
  getStatus() {
    return requestJson<{
      dbConfigured: boolean;
      storageMode: 'supabase' | 'memory';
      supportInboxEmail: string;
      gmailOAuthConfigured: boolean;
      gmailRedirectUri: string;
      gmailStatus: string;
      migrationFile: string;
    }>('/api/support/status');
  },

  getCategories() {
    return requestJson<SupportCategory[]>('/api/support/categories');
  },

  // Public/customer Help Centre
  listKbArticles(params?: { category?: string; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.category && params.category !== 'all') qs.set('category', params.category);
    if (params?.search) qs.set('search', params.search);
    return requestJson<SupportKbArticle[]>(`/api/support/kb${qs.toString() ? `?${qs}` : ''}`);
  },

  getKbArticle(idOrSlug: string) {
    return requestJson<{ article: SupportKbArticle; related: SupportKbArticle[] }>(
      `/api/support/kb/${encodeURIComponent(idOrSlug)}`
    );
  },

  voteKbArticle(id: string, isHelpful: boolean, comment?: string) {
    return requestJson<{ alreadyVoted: boolean; article: SupportKbArticle | null }>(
      `/api/support/kb/${encodeURIComponent(id)}/feedback`,
      { method: 'POST', body: JSON.stringify({ isHelpful, comment }) }
    );
  },

  // Submit ticket (public or authenticated)
  submitTicket(payload: {
    name: string;
    email: string;
    subject: string;
    message: string;
    categorySlug: string;
    priority?: SupportTicketPriority;
    source?: SupportTicketSource;
    contentRef?: string;
    pageUrl?: string;
    emailOptIn?: boolean;
    attachments?: OutgoingAttachment[];
  }) {
    return requestJson<{
      ticket: SupportTicket;
      initialMessage: SupportMessage;
      guestAccessToken?: string;
      inboxEmail: string;
    }>('/api/support/tickets', { method: 'POST', body: JSON.stringify(payload) });
  },

  // Authenticated customer portal
  listMyTickets(status?: string, page = 1) {
    const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (status && status !== 'all') qs.set('status', status);
    return requestJson<PaginatedTicketsResult>(`/api/support/my/tickets?${qs}`);
  },

  getMyTicketDetail(idOrNumber: string) {
    return requestJson<SupportTicketDetailResult>(
      `/api/support/my/tickets/${encodeURIComponent(idOrNumber)}`
    );
  },

  replyMyTicket(id: string, message: string, attachments?: OutgoingAttachment[]) {
    return requestJson<{ message: SupportMessage; ticket: SupportTicket }>(
      `/api/support/my/tickets/${encodeURIComponent(id)}/reply`,
      { method: 'POST', body: JSON.stringify({ message, attachments }) }
    );
  },

  reopenMyTicket(id: string, reason?: string) {
    return requestJson<SupportTicket>(`/api/support/my/tickets/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  submitMyTicketCsat(id: string, score: number, comment?: string) {
    return requestJson<SupportTicket>(`/api/support/my/tickets/${encodeURIComponent(id)}/csat`, {
      method: 'POST',
      body: JSON.stringify({ score, comment })
    });
  },

  // Customer email notification preferences (strictly optional opt-in)
  getMyPreferences() {
    return requestJson<SupportCustomerPreferences>('/api/support/my/preferences');
  },

  updateMyPreferences(prefs: {
    emailOptIn: boolean;
    notifyTicketCreated?: boolean;
    notifyHumanReply?: boolean;
    notifyStatusChange?: boolean;
  }) {
    return requestJson<SupportCustomerPreferences>('/api/support/my/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs)
    });
  },

  // FERO AI Support Channel
  getFeroStatus() {
    return requestJson<FeroStatusInfo>('/api/support/fero/status');
  },

  listFeroConversations(guestToken?: string) {
    return requestJson<FeroSupportConversation[]>(
      '/api/support/fero/conversations',
      {},
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  createFeroConversation(title?: string, guestToken?: string) {
    return requestJson<{ conversation: FeroSupportConversation; guestToken?: string }>(
      '/api/support/fero/conversations',
      { method: 'POST', body: JSON.stringify({ title }) },
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  getFeroConversationDetail(conversationId: string, guestToken?: string) {
    return requestJson<FeroConversationDetailResult>(
      `/api/support/fero/conversations/${encodeURIComponent(conversationId)}`,
      {},
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  sendFeroMessage(conversationId: string, message: string, guestToken?: string) {
    return requestJson<{
      conversation: FeroSupportConversation;
      customerMessage: FeroSupportMessage;
      aiMessage: FeroSupportMessage;
    }>(
      `/api/support/fero/conversations/${encodeURIComponent(conversationId)}/messages`,
      { method: 'POST', body: JSON.stringify({ message }) },
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  endFeroConversation(conversationId: string, outcome?: string, guestToken?: string) {
    return requestJson<FeroSupportConversation>(
      `/api/support/fero/conversations/${encodeURIComponent(conversationId)}/end`,
      { method: 'POST', body: JSON.stringify({ outcome }) },
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  previewFeroEscalation(conversationId: string, payload?: { reason?: string; email?: string }, guestToken?: string) {
    return requestJson<FeroEscalationPreviewResult>(
      `/api/support/fero/conversations/${encodeURIComponent(conversationId)}/escalate/preview`,
      { method: 'POST', body: JSON.stringify(payload || {}) },
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  escalateFeroConversation(
    conversationId: string,
    payload: {
      consentConfirmed: boolean;
      reason?: string;
      email?: string;
      name?: string;
      emailOptIn?: boolean;
      continueExistingTicketId?: string | null;
      subject?: string;
      categorySlug?: string;
    },
    guestToken?: string
  ) {
    return requestJson<{
      ticket: SupportTicket;
      escalation: FeroEscalationRecord;
      conversation: FeroSupportConversation;
      guestAccessToken?: string;
      continuedExisting: boolean;
    }>(
      `/api/support/fero/conversations/${encodeURIComponent(conversationId)}/escalate`,
      { method: 'POST', body: JSON.stringify(payload) },
      guestToken ? { 'X-Fero-Guest-Token': guestToken } : undefined
    );
  },

  // Guest portal (verified expiring token)
  getGuestTicket(ticketNumber: string, token: string) {
    return requestJson<SupportTicketDetailResult>(
      `/api/support/guest/tickets/${encodeURIComponent(ticketNumber)}`,
      {},
      { 'X-Support-Guest-Token': token }
    );
  },

  replyGuestTicket(ticketNumber: string, token: string, message: string, attachments?: OutgoingAttachment[]) {
    return requestJson<{ message: SupportMessage; ticket: SupportTicket }>(
      `/api/support/guest/tickets/${encodeURIComponent(ticketNumber)}/reply`,
      { method: 'POST', body: JSON.stringify({ message, attachments }) },
      { 'X-Support-Guest-Token': token }
    );
  },

  submitGuestCsat(ticketNumber: string, token: string, score: number, comment?: string) {
    return requestJson<SupportTicket>(
      `/api/support/guest/tickets/${encodeURIComponent(ticketNumber)}/csat`,
      { method: 'POST', body: JSON.stringify({ score, comment }) },
      { 'X-Support-Guest-Token': token }
    );
  },

  // Admin: Tickets
  listAdminTickets(params: {
    view?: 'inbox' | 'my' | 'all' | 'unassigned';
    status?: string;
    priority?: string;
    category?: string;
    source?: string;
    search?: string;
    page?: number;
    pageSize?: number;
    sortBy?: 'updated_at' | 'created_at' | 'priority' | 'last_message_at';
    sortDir?: 'asc' | 'desc';
  }) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== 'all') qs.set(k, String(v));
    });
    return requestJson<PaginatedTicketsResult>(`/api/support/tickets?${qs}`);
  },

  getAdminTicketDetail(id: string) {
    return requestJson<SupportTicketDetailResult>(`/api/support/tickets/${encodeURIComponent(id)}`);
  },

  sendAdminReply(
    id: string,
    payload: {
      bodyText: string;
      visibility: 'public' | 'internal';
      sendEmail?: boolean;
      ccEmail?: string;
      idempotencyKey?: string;
      attachments?: OutgoingAttachment[];
      savedReplyId?: string;
    }
  ) {
    return requestJson<{ message: SupportMessage; ticket: SupportTicket; emailWarning?: string | null }>(
      `/api/support/tickets/${encodeURIComponent(id)}/reply`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  updateAdminTicket(
    id: string,
    patch: {
      status?: SupportTicketStatus;
      priority?: SupportTicketPriority;
      categorySlug?: string;
      assigneeEmail?: string | null;
      assigneeName?: string | null;
      tags?: string[];
    }
  ) {
    return requestJson<SupportTicket>(`/api/support/tickets/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
  },

  closeAdminTicket(id: string, reason?: string) {
    return requestJson<SupportTicket>(`/api/support/tickets/${encodeURIComponent(id)}/close`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  reopenAdminTicket(id: string, reason?: string) {
    return requestJson<SupportTicket>(`/api/support/tickets/${encodeURIComponent(id)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    });
  },

  getAdminTicketEscalation(id: string) {
    return requestJson<FeroEscalationRecord | null>(`/api/support/tickets/${encodeURIComponent(id)}/escalation`);
  },

  bulkUpdateTickets(ticketIds: string[], patch: Record<string, unknown>) {
    return requestJson<{ updatedCount: number }>('/api/support/tickets/bulk', {
      method: 'POST',
      body: JSON.stringify({ ticketIds, patch })
    });
  },

  mergeTickets(sourceId: string, targetTicketId: string) {
    return requestJson<{ source: SupportTicket; target: SupportTicket }>(
      `/api/support/tickets/${encodeURIComponent(sourceId)}/merge`,
      { method: 'POST', body: JSON.stringify({ targetTicketId }) }
    );
  },

  linkTickets(ticketId: string, linkedTicketId: string, linkType: SupportTicketLinkType) {
    return requestJson(`/api/support/tickets/${encodeURIComponent(ticketId)}/links`, {
      method: 'POST',
      body: JSON.stringify({ linkedTicketId, linkType })
    });
  },

  unlinkTicket(ticketId: string, linkId: string) {
    return requestJson(`/api/support/tickets/${encodeURIComponent(ticketId)}/links/${encodeURIComponent(linkId)}`, {
      method: 'DELETE'
    });
  },

  // Admin: Analytics & CSV export
  getAnalytics(rangeDays = 30) {
    return requestJson<SupportAnalyticsSummary>(`/api/support/analytics?rangeDays=${rangeDays}`);
  },

  async downloadCsvReport(rangeDays = 90) {
    const headers = await getBearerHeaders();
    const res = await fetch(`/api/support/reports/export.csv?rangeDays=${rangeDays}`, { headers });
    if (!res.ok) throw new SupportApiError('Failed to export CSV report', 'EXPORT_FAILED', res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ultra-support-report-${rangeDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  // Admin: Gmail OAuth
  getGmailStatus() {
    return requestJson<{
      account: SupportEmailAccountPublic;
      redirectUri: string;
      syncLogs: SupportEmailSyncLog[];
    }>('/api/support/gmail/status');
  },

  startGmailOAuth() {
    return requestJson<{ launchUrl: string; redirectUri: string }>('/api/support/gmail/connect/start', {
      method: 'POST'
    });
  },

  syncGmailNow() {
    return requestJson<SupportEmailSyncLog>('/api/support/gmail/sync', { method: 'POST' });
  },

  disconnectGmail() {
    return requestJson<SupportEmailAccountPublic>('/api/support/gmail/disconnect', { method: 'POST' });
  },

  // Admin: Customers
  listCustomers(search?: string) {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return requestJson<SupportCustomerProfile[]>(`/api/support/customers${qs}`);
  },

  getCustomerDetail(email: string) {
    return requestJson<{ profile: SupportCustomerProfile | null; tickets: SupportTicket[] }>(
      `/api/support/customers/${encodeURIComponent(email)}`
    );
  },

  addCustomerNote(email: string, noteText: string, customerUserId?: string | null) {
    return requestJson<SupportCustomerNote>(`/api/support/customers/${encodeURIComponent(email)}/notes`, {
      method: 'POST',
      body: JSON.stringify({ noteText, customerUserId })
    });
  },

  setCustomerTags(email: string, tags: string[]) {
    return requestJson<{ tags: string[] }>(`/api/support/customers/${encodeURIComponent(email)}/tags`, {
      method: 'PUT',
      body: JSON.stringify({ tags })
    });
  },

  // Admin: KB CRUD
  createKbArticle(article: Partial<SupportKbArticle> & { title: string; content: string }) {
    return requestJson<SupportKbArticle>('/api/support/kb', {
      method: 'POST',
      body: JSON.stringify(article)
    });
  },

  updateKbArticle(id: string, patch: Partial<SupportKbArticle>) {
    return requestJson<SupportKbArticle>(`/api/support/kb/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    });
  },

  deleteKbArticle(id: string) {
    return requestJson<{ deleted: boolean }>(`/api/support/kb/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  // Admin: Saved Replies
  listSavedReplies() {
    return requestJson<SupportSavedReply[]>('/api/support/saved-replies');
  },

  createSavedReply(payload: Partial<SupportSavedReply> & { title: string; bodyText: string }) {
    return requestJson<SupportSavedReply>('/api/support/saved-replies', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateSavedReply(id: string, patch: Partial<SupportSavedReply>) {
    return requestJson<SupportSavedReply>(`/api/support/saved-replies/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    });
  },

  deleteSavedReply(id: string) {
    return requestJson(`/api/support/saved-replies/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Admin: Automation
  listAutomationRules() {
    return requestJson<SupportAutomationRule[]>('/api/support/automation');
  },

  seedDefaultRules() {
    return requestJson<{ added: number; rules: SupportAutomationRule[] }>('/api/support/automation/seed-defaults', {
      method: 'POST'
    });
  },

  createAutomationRule(payload: Partial<SupportAutomationRule> & { name: string; trigger: string }) {
    return requestJson<SupportAutomationRule>('/api/support/automation', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateAutomationRule(id: string, patch: Partial<SupportAutomationRule>) {
    return requestJson<SupportAutomationRule>(`/api/support/automation/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(patch)
    });
  },

  deleteAutomationRule(id: string) {
    return requestJson(`/api/support/automation/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  dryRunAutomation(payload: Record<string, unknown>) {
    return requestJson<{
      matchedRuleNames: string[];
      ticketPatch: Record<string, unknown>;
      events: string[];
    }>('/api/support/automation/dry-run', { method: 'POST', body: JSON.stringify(payload) });
  },

  // Admin: Notifications
  listAdminNotifications() {
    return requestJson<SupportNotification[]>('/api/support/notifications');
  },

  markAllAdminNotificationsRead() {
    return requestJson<{ markedRead: number }>('/api/support/notifications/read-all', { method: 'POST' });
  },

  // Admin: Settings, Categories & Team Roster
  getSettingsBundle() {
    return requestJson<{
      settings: SupportSettings;
      categories: SupportCategory[];
      admins: SupportAdminMember[];
    }>('/api/support/settings');
  },

  updateSettings(patch: Partial<SupportSettings>) {
    return requestJson<SupportSettings>('/api/support/settings', {
      method: 'PUT',
      body: JSON.stringify(patch)
    });
  },

  upsertCategory(payload: Partial<SupportCategory> & { slug: string; name: string }) {
    return requestJson<SupportCategory>('/api/support/categories', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteCategory(id: string) {
    return requestJson(`/api/support/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  upsertAdmin(payload: { email: string; displayName: string; role: 'owner' | 'admin' | 'agent'; isActive: boolean }) {
    return requestJson<SupportAdminMember>('/api/support/admins', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteAdmin(id: string) {
    return requestJson(`/api/support/admins/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }
};
