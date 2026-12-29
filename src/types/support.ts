// Canonical shared types and constants for the ULTRA+ Support Desk.
// Preserves the exact support mailbox spelling required by the project.

export const SUPPORT_INBOX_EMAIL = 'ultragltichsupport@gmail.com';
export const SUPPORT_OWNER_EMAIL = 'victoradesina418@gmail.com';
export const SUPPORT_STORAGE_BUCKET = 'support-attachments';
export const SUPPORT_GMAIL_CALLBACK_PATH = '/api/support/gmail/callback';
export const SUPPORT_MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const SUPPORT_MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const SUPPORT_ALLOWED_ATTACHMENT_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json'
] as const;

export const SUPPORT_STATUSES = [
  'new',
  'open',
  'in_progress',
  'waiting_customer',
  'waiting_internal',
  'escalated',
  'resolved',
  'closed'
] as const;

export type SupportTicketStatus = (typeof SUPPORT_STATUSES)[number];

export const SUPPORT_STATUS_LABELS: Record<SupportTicketStatus, string> = {
  new: 'New',
  open: 'Open',
  in_progress: 'In Progress',
  waiting_customer: 'Waiting on Customer',
  waiting_internal: 'Waiting Internal',
  escalated: 'Escalated',
  resolved: 'Resolved',
  closed: 'Closed'
};

export const SUPPORT_PRIORITIES = ['low', 'normal', 'high', 'urgent', 'critical'] as const;
export type SupportTicketPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_PRIORITY_LABELS: Record<SupportTicketPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
  critical: 'Critical'
};

export const SUPPORT_RISK_LEVELS = ['low', 'medium', 'high', 'critical'] as const;
export type SupportRiskLevel = (typeof SUPPORT_RISK_LEVELS)[number];

export const SUPPORT_SOURCES = [
  'contact_form',
  'support_centre',
  'email',
  'dmca_form',
  'admin_created',
  'fero_ai_escalation'
] as const;
export type SupportTicketSource = (typeof SUPPORT_SOURCES)[number];

export const SUPPORT_SOURCE_LABELS: Record<SupportTicketSource, string> = {
  contact_form: 'Contact Form',
  support_centre: 'Human Support Form',
  email: 'Email',
  dmca_form: 'DMCA Notice',
  admin_created: 'Admin Created',
  fero_ai_escalation: 'FERO AI Escalation'
};

// Consistent 4-bucket status grouping layered cleanly over the 8-status DB lifecycle
export const SUPPORT_STATUS_GROUPS = {
  open_group: ['new', 'open', 'in_progress', 'escalated'] as SupportTicketStatus[],
  pending_group: ['waiting_customer', 'waiting_internal'] as SupportTicketStatus[],
  resolved: ['resolved'] as SupportTicketStatus[],
  closed: ['closed'] as SupportTicketStatus[]
} as const;

export function getCanonicalStatusGroup(status: SupportTicketStatus): 'Open' | 'Pending' | 'Resolved' | 'Closed' {
  if (status === 'resolved') return 'Resolved';
  if (status === 'closed') return 'Closed';
  if (status === 'waiting_customer' || status === 'waiting_internal') return 'Pending';
  return 'Open';
}

export interface SupportCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
  defaultPriority: SupportTicketPriority;
  defaultAssigneeEmail?: string | null;
  sortOrder: number;
  isActive: boolean;
  isCustomerVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_SUPPORT_CATEGORIES: Array<{
  slug: string;
  name: string;
  description: string;
  defaultPriority: SupportTicketPriority;
  sortOrder: number;
}> = [
  { slug: 'account_login', name: 'Account & Authentication', description: 'Sign-in issues, password resets, email verification, and account access.', defaultPriority: 'normal', sortOrder: 10 },
  { slug: 'playback_streaming', name: 'Playback & Streaming', description: 'Video buffering, audio sync, subtitles, or player errors.', defaultPriority: 'high', sortOrder: 20 },
  { slug: 'bug_report', name: 'Technical Problems', description: 'Unexpected errors, crashes, or broken interface controls.', defaultPriority: 'high', sortOrder: 30 },
  { slug: 'profiles_personalization', name: 'Profiles & Personalization', description: 'Profiles, Kids Mode, recommendations, My List, Favorites, and Watch History.', defaultPriority: 'normal', sortOrder: 35 },
  { slug: 'community_watch_party', name: 'Community & Watch Party', description: 'Posts, communities, messaging, Watch Party rooms, invites, and sync.', defaultPriority: 'normal', sortOrder: 40 },
  { slug: 'watch_party', name: 'Watch Party', description: 'Room sync, playback providers, invites, chat, and audio issues.', defaultPriority: 'normal', sortOrder: 42 },
  { slug: 'community_social', name: 'Community & Social', description: 'Posts, communities, messaging, collections, and events.', defaultPriority: 'normal', sortOrder: 44 },
  { slug: 'feature_request', name: 'Feature Requests', description: 'Suggestions for new features or platform improvements.', defaultPriority: 'low', sortOrder: 60 },
  { slug: 'billing_subscriptions', name: 'Billing & Support Contributions', description: 'Voluntary support contributions, receipts, or billing questions.', defaultPriority: 'normal', sortOrder: 70 },
  { slug: 'moderation_appeal', name: 'Moderation & Appeals', description: 'Content removals, warnings, or account restriction appeals.', defaultPriority: 'normal', sortOrder: 80 },
  { slug: 'safety_abuse', name: 'Safety & Abuse', description: 'Harassment, impersonation, spam, or unsafe content reports.', defaultPriority: 'urgent', sortOrder: 90 },
  { slug: 'privacy_data', name: 'Privacy & Data', description: 'Data exports, deletion requests, and privacy inquiries.', defaultPriority: 'high', sortOrder: 100 },
  { slug: 'copyright_dmca', name: 'Copyright & DMCA', description: 'Formal copyright takedown notices and rightsholder inquiries.', defaultPriority: 'urgent', sortOrder: 110 },
  { slug: 'security', name: 'Security', description: 'Vulnerability reports, account compromise, or suspicious access.', defaultPriority: 'critical', sortOrder: 120 },
  { slug: 'press_partnerships', name: 'Press & Partnerships', description: 'Media inquiries, collaborations, and creator partnerships.', defaultPriority: 'low', sortOrder: 130 },
  { slug: 'legal_compliance', name: 'Legal & Compliance', description: 'Legal correspondence, regulatory notices, and law enforcement.', defaultPriority: 'critical', sortOrder: 140 },
  { slug: 'general', name: 'Other / General Question', description: 'Questions that do not fit another support category.', defaultPriority: 'normal', sortOrder: 150 }
];

export type SupportMessageVisibility = 'public' | 'internal';
export type SupportMessageChannel = 'web' | 'email' | 'system';
export type SupportSenderType = 'customer' | 'admin' | 'system' | 'fero_ai';
export type SupportDeliveryStatus = 'stored' | 'pending_email' | 'sent' | 'failed' | 'received';

export interface SupportAttachment {
  id: string;
  ticketId: string;
  messageId?: string | null;
  uploadedByUserId?: string | null;
  uploaderEmail?: string | null;
  originalFilename: string;
  safeFilename: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  isInternal: boolean;
  gmailAttachmentId?: string | null;
  createdAt: string;
  signedUrl?: string | null;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  userId?: string | null;
  requesterEmail: string;
  requesterName: string;
  requesterVerified: boolean;
  subject: string;
  categorySlug: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  riskLevel: SupportRiskLevel;
  source: SupportTicketSource;
  assigneeId?: string | null;
  assigneeEmail?: string | null;
  assigneeName?: string | null;
  tags: string[];
  contentRef?: string | null;
  pageUrl?: string | null;
  mergedIntoTicketId?: string | null;
  gmailThreadId?: string | null;
  emailSubjectNormalized?: string | null;
  slaFirstResponseDue?: string | null;
  slaResolutionDue?: string | null;
  firstRespondedAt?: string | null;
  resolvedAt?: string | null;
  closedAt?: string | null;
  reopenedCount: number;
  csatScore?: number | null;
  csatComment?: string | null;
  csatSubmittedAt?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  lastCustomerReplyAt?: string | null;
  lastAdminReplyAt?: string | null;
  unreadByAdmin: boolean;
  unreadByCustomer: boolean;
  emailOptIn?: boolean;
  feroConversationId?: string | null;
  escalationSummary?: string | null;
  escalationReason?: string | null;
  escalatedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupportMessage {
  id: string;
  ticketId: string;
  senderType: SupportSenderType;
  senderUserId?: string | null;
  senderName: string;
  senderEmail: string;
  bodyText: string;
  bodyHtmlSafe?: string | null;
  visibility: SupportMessageVisibility;
  channel: SupportMessageChannel;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
  rfcMessageId?: string | null;
  inReplyTo?: string | null;
  referencesHeader?: string | null;
  emailFrom?: string | null;
  emailTo?: string | null;
  emailCc?: string | null;
  emailSubject?: string | null;
  deliveryStatus: SupportDeliveryStatus;
  deliveryError?: string | null;
  idempotencyKey?: string | null;
  createdAt: string;
  attachments?: SupportAttachment[];
}

export type SupportTicketLinkType = 'related' | 'duplicate' | 'follow_up' | 'blocked_by';

export interface SupportTicketLink {
  id: string;
  ticketId: string;
  linkedTicketId: string;
  linkType: SupportTicketLinkType;
  createdByEmail: string;
  createdAt: string;
  linkedTicketNumber?: string;
  linkedSubject?: string;
  linkedStatus?: SupportTicketStatus;
}

export interface SupportTicketEvent {
  id: string;
  ticketId: string;
  eventType: string;
  actorUserId?: string | null;
  actorEmail: string;
  actorRole: 'customer' | 'guest' | 'admin' | 'system' | 'automation';
  summary: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SupportSavedReply {
  id: string;
  title: string;
  shortcut?: string | null;
  categorySlug?: string | null;
  bodyText: string;
  isActive: boolean;
  usageCount: number;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export type AutomationTrigger = 'ticket_created' | 'customer_replied' | 'admin_replied' | 'sla_check';
export type AutomationActionType =
  | 'set_category'
  | 'set_priority'
  | 'set_status'
  | 'add_tag'
  | 'assign_admin'
  | 'flag_duplicate'
  | 'notify_admins'
  | 'reopen_ticket'
  | 'escalate_ticket';

export interface AutomationCondition {
  field: 'subject' | 'body' | 'categorySlug' | 'source' | 'priority' | 'status' | 'requesterEmail';
  operator: 'contains' | 'equals' | 'starts_with' | 'in_list';
  value: string;
}

export interface AutomationAction {
  type: AutomationActionType;
  value?: string;
}

export interface SupportAutomationRule {
  id: string;
  name: string;
  description: string;
  isEnabled: boolean;
  priorityOrder: number;
  trigger: AutomationTrigger;
  matchMode: 'all' | 'any';
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  lastTriggeredAt?: string | null;
  triggerCount: number;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportNotification {
  id: string;
  recipientUserId?: string | null;
  recipientEmail: string;
  recipientRole: 'admin' | 'customer';
  ticketId?: string | null;
  ticketNumber?: string | null;
  type: string;
  title: string;
  body: string;
  isRead: boolean;
  dedupeKey: string;
  createdAt: string;
}

export interface SupportKbArticle {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  tags: string[];
  isPublished: boolean;
  isFeatured: boolean;
  viewCount: number;
  helpfulCount: number;
  unhelpfulCount: number;
  relatedSlugs: string[];
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupportCustomerNote {
  id: string;
  customerEmail: string;
  customerUserId?: string | null;
  noteText: string;
  createdByEmail: string;
  createdAt: string;
}

export interface SupportCustomerProfile {
  email: string;
  userId?: string | null;
  displayName: string;
  verified: boolean;
  ticketCount: number;
  openTicketCount: number;
  lastContactAt?: string | null;
  averageCsat?: number | null;
  tags: string[];
  notes: SupportCustomerNote[];
}

export interface SupportEmailAccountPublic {
  id: string;
  emailAddress: string;
  provider: 'gmail_oauth';
  status: 'disconnected' | 'connected' | 'token_expired' | 'revoked' | 'error';
  oauthConfigured: boolean;
  lastHistoryId?: string | null;
  lastSyncAt?: string | null;
  lastSuccessAt?: string | null;
  lastError?: string | null;
  grantedScopes: string[];
  connectedByEmail?: string | null;
  connectedAt?: string | null;
  updatedAt: string;
}

export interface SupportEmailSyncLog {
  id: string;
  emailAddress: string;
  syncType: 'manual' | 'incremental' | 'full_recovery' | 'outbound_send';
  status: 'success' | 'partial' | 'failed';
  messagesScanned: number;
  messagesImported: number;
  ticketsCreated: number;
  ticketsUpdated: number;
  duplicatesSkipped: number;
  errorMessage?: string | null;
  historyIdAfter?: string | null;
  durationMs: number;
  startedAt: string;
  finishedAt: string;
}

export interface SupportSettings {
  supportInboxEmail: string;
  autoReplyEnabled: boolean;
  autoReplyMessage: string;
  slaFirstResponseMinutes: Record<SupportTicketPriority, number>;
  slaResolutionMinutes: Record<SupportTicketPriority, number>;
  maxAttachmentBytes: number;
  maxAttachmentsPerMessage: number;
  allowedAttachmentMimes: string[];
  notifyAdminsOnNewTicket: boolean;
  notifyAdminsOnUrgentTicket: boolean;
  notifyAdminsOnCustomerReply: boolean;
  notifyCustomersOnReply: boolean;
  gmailAutoSyncIntervalMinutes: number;
  requireGuestVerificationForLookup: boolean;
  updatedAt: string;
}

export interface SupportAdminMember {
  id: string;
  email: string;
  userId?: string | null;
  displayName: string;
  role: 'owner' | 'admin' | 'agent';
  isActive: boolean;
  createdAt: string;
}

export interface SupportAnalyticsSummary {
  rangeDays: number;
  generatedAt: string;
  totals: {
    totalTickets: number;
    openTickets: number;
    newTickets: number;
    unassignedTickets: number;
    waitingCustomerTickets: number;
    escalatedTickets: number;
    resolvedTickets: number;
    closedTickets: number;
    overdueSlaTickets: number;
  };
  performance: {
    avgFirstResponseMinutes: number | null;
    avgResolutionHours: number | null;
    csatAverage: number | null;
    csatResponseCount: number;
    reopenRatePct: number | null;
  };
  byStatus: Array<{ status: SupportTicketStatus; count: number }>;
  byPriority: Array<{ priority: SupportTicketPriority; count: number }>;
  byCategory: Array<{ categorySlug: string; name: string; count: number }>;
  bySource: Array<{ source: string; count: number }>;
  dailyVolume: Array<{ date: string; created: number; resolved: number }>;
  topAgents: Array<{ email: string; name: string; assigned: number; resolved: number }>;
}

export interface PaginatedTicketsResult {
  items: SupportTicket[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface SupportTicketDetailResult {
  ticket: SupportTicket;
  messages: SupportMessage[];
  attachments: SupportAttachment[];
  events: SupportTicketEvent[];
  links: SupportTicketLink[];
  customer?: SupportCustomerProfile | null;
  escalation?: FeroEscalationRecord | null;
}

// ---------------------------------------------------------------------------
// FERO AI Support Ecosystem Types
// ---------------------------------------------------------------------------
export type FeroConversationStatus = 'active' | 'ended' | 'escalated';
export type FeroConfidenceLevel = 'verified' | 'likely' | 'troubleshooting' | 'unknown';
export type FeroMessageSenderType = 'customer' | 'fero_ai' | 'system';

export interface FeroSuggestedQuestion {
  id: string;
  label: string;
  prompt: string;
  category: string;
}

export interface FeroSupportConversation {
  id: string;
  userId?: string | null;
  guestTokenHash?: string | null;
  requesterEmail?: string | null;
  requesterName?: string | null;
  title: string;
  status: FeroConversationStatus;
  outcome?: string | null;
  escalatedTicketId?: string | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  createdAt: string;
  updatedAt: string;
  endedAt?: string | null;
}

export interface FeroSupportMessage {
  id: string;
  conversationId: string;
  senderType: FeroMessageSenderType;
  content: string;
  metadata?: {
    confidence?: FeroConfidenceLevel;
    suggestEscalation?: boolean;
    escalationReason?: string | null;
    detectedFrustration?: boolean;
    modelProvider?: 'gemini' | 'fallback';
    statusVerified?: boolean;
    [key: string]: unknown;
  };
  createdAt: string;
}

export interface FeroEscalationSummary {
  customerProblem: string;
  aiUnderstanding: string;
  stepsAttempted: string[];
  stepResults: string;
  errorDetails: string;
  conversationContext: string;
  escalationReason: string;
  suggestedCategorySlug: string;
  suggestedSubject: string;
}

export interface FeroEscalationRecord {
  id: string;
  conversationId: string;
  ticketId: string;
  userId?: string | null;
  requesterEmail: string;
  customerProblem: string;
  aiUnderstanding: string;
  stepsAttempted: string[];
  stepResults?: string | null;
  errorDetails?: string | null;
  conversationContext: string;
  escalationReason: string;
  consentGivenAt: string;
  createdAt: string;
}

export interface SupportCustomerPreferences {
  id?: string;
  userId: string;
  email: string;
  emailOptIn: boolean;
  notifyTicketCreated: boolean;
  notifyHumanReply: boolean;
  notifyStatusChange: boolean;
  updatedAt: string;
}

export interface FeroStatusInfo {
  available: boolean;
  provider: 'gemini';
  model: string;
  reason?: string;
  suggestedQuestions: FeroSuggestedQuestion[];
}

export interface FeroConversationDetailResult {
  conversation: FeroSupportConversation;
  messages: FeroSupportMessage[];
  linkedTicket?: SupportTicket | null;
}

export interface FeroEscalationPreviewResult {
  summary: FeroEscalationSummary;
  existingOpenTickets: Array<{
    id: string;
    ticketNumber: string;
    subject: string;
    status: SupportTicketStatus;
    updatedAt: string;
  }>;
}

export const DEFAULT_SUPPORT_SETTINGS: SupportSettings = {
  supportInboxEmail: SUPPORT_INBOX_EMAIL,
  autoReplyEnabled: false,
  autoReplyMessage:
    'Thank you for contacting ULTRA+ Support. We have received your request and logged it under your ticket reference.',
  slaFirstResponseMinutes: {
    low: 1440,
    normal: 480,
    high: 180,
    urgent: 60,
    critical: 15
  },
  slaResolutionMinutes: {
    low: 7200,
    normal: 2880,
    high: 1440,
    urgent: 480,
    critical: 240
  },
  maxAttachmentBytes: SUPPORT_MAX_ATTACHMENT_BYTES,
  maxAttachmentsPerMessage: SUPPORT_MAX_ATTACHMENTS_PER_MESSAGE,
  allowedAttachmentMimes: [...SUPPORT_ALLOWED_ATTACHMENT_MIMES],
  notifyAdminsOnNewTicket: true,
  notifyAdminsOnUrgentTicket: true,
  notifyAdminsOnCustomerReply: true,
  notifyCustomersOnReply: true,
  gmailAutoSyncIntervalMinutes: 5,
  requireGuestVerificationForLookup: true,
  updatedAt: new Date(0).toISOString()
};
