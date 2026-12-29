// Real Google Gmail OAuth 2.0 & Mailbox Sync Service for ULTRA+ Support Desk.
// Dedicated mailbox: ultragltichsupport@gmail.com (strictly separate from Supabase Auth SMTP).
// Zero mock messages, zero fake sends, honest disconnected state when unconfigured.

import crypto from 'crypto';
import {
  SUPPORT_GMAIL_CALLBACK_PATH,
  SUPPORT_INBOX_EMAIL,
  type SupportAttachment,
  type SupportEmailAccountPublic,
  type SupportEmailSyncLog,
  type SupportMessage
} from '../../src/types/support';
import {
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  getCanonicalAppUrl,
  htmlToSafePlainText,
  normalizeEmail,
  normalizeEmailSubject,
  sanitizeRfcHeader,
  timingSafeEqualStr,
  validateAttachmentBuffer
} from './supportCrypto';
import type { EmailAccountRecord, SupportRepository } from './supportRepository';
import { runAutomationRules } from './supportAutomation';

export const GMAIL_OAUTH_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send'
] as const;

export const GMAIL_OAUTH_NONCE_COOKIE = 'ultra_gmail_oauth_nonce';

interface PendingOAuthState {
  nonceHash: string;
  adminUserId: string;
  adminEmail: string;
  redirectUri: string;
  createdAtMs: number;
}

const OAUTH_STATE_TTL_MS = 10 * 60_000;

// OAuth state is self-contained and HMAC-signed so the callback can be handled by
// any Cloud Run instance. Never rely on per-instance memory for a security token.
function getOAuthStateSigningKey(): string {
  const key = (process.env.SUPPORT_TOKEN_ENCRYPTION_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!key) throw new Error('OAUTH_STATE_SIGNING_KEY_NOT_CONFIGURED');
  return key;
}

function encodeOAuthState(pending: PendingOAuthState): string {
  const payload = Buffer.from(JSON.stringify(pending), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', getOAuthStateSigningKey()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function decodeOAuthState(state: string): PendingOAuthState {
  const [payload, signature, extra] = String(state || '').split('.');
  if (!payload || !signature || extra) throw new Error('INVALID_OR_EXPIRED_OAUTH_STATE');
  const expected = crypto.createHmac('sha256', getOAuthStateSigningKey()).update(payload).digest('base64url');
  if (!timingSafeEqualStr(expected, signature)) throw new Error('INVALID_OR_EXPIRED_OAUTH_STATE');
  let pending: PendingOAuthState;
  try {
    pending = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as PendingOAuthState;
  } catch {
    throw new Error('INVALID_OR_EXPIRED_OAUTH_STATE');
  }
  if (!pending || typeof pending.nonceHash !== 'string' || typeof pending.createdAtMs !== 'number' ||
      typeof pending.redirectUri !== 'string' || Date.now() - pending.createdAtMs > OAUTH_STATE_TTL_MS ||
      pending.createdAtMs > Date.now() + 30_000) {
    throw new Error('INVALID_OR_EXPIRED_OAUTH_STATE');
  }
  return pending;
}

export function getSupportGmailAddress(): string {
  return normalizeEmail(process.env.SUPPORT_GMAIL_ADDRESS || SUPPORT_INBOX_EMAIL);
}

export function isGmailOAuthConfigured(): boolean {
  return Boolean(
    (process.env.GMAIL_OAUTH_CLIENT_ID || '').trim() &&
      (process.env.GMAIL_OAUTH_CLIENT_SECRET || '').trim()
  );
}

export function getGmailRedirectUri(): string {
  const appUrl = getCanonicalAppUrl();
  if (!appUrl) return SUPPORT_GMAIL_CALLBACK_PATH;
  return `${appUrl}${SUPPORT_GMAIL_CALLBACK_PATH}`;
}

export function toPublicEmailAccount(record: EmailAccountRecord | null): SupportEmailAccountPublic {
  const configured = isGmailOAuthConfigured();
  const address = getSupportGmailAddress();
  if (!record) {
    return {
      id: 'unconnected',
      emailAddress: address,
      provider: 'gmail_oauth',
      status: 'disconnected',
      oauthConfigured: configured,
      grantedScopes: [],
      updatedAt: new Date().toISOString()
    };
  }
  return {
    id: record.id,
    emailAddress: record.emailAddress,
    provider: 'gmail_oauth',
    status: record.status,
    oauthConfigured: configured,
    lastHistoryId: record.lastHistoryId || null,
    lastSyncAt: record.lastSyncAt || null,
    lastSuccessAt: record.lastSuccessAt || null,
    lastError: record.lastError || null,
    grantedScopes: record.grantedScopes || [],
    connectedByEmail: record.connectedByEmail || null,
    connectedAt: record.connectedAt || null,
    updatedAt: record.updatedAt
  };
}

/** Builds an authenticated Google OAuth 2.0 authorization URL with browser-bound CSRF state. */
export function createGmailOAuthStart(params: {
  adminUserId: string;
  adminEmail: string;
}): { authorizationUrl: string; state: string; nonce: string; redirectUri: string } {
  if (!isGmailOAuthConfigured()) {
    const err = new Error(
      'Gmail OAuth credentials are not configured on this server. Set GMAIL_OAUTH_CLIENT_ID and GMAIL_OAUTH_CLIENT_SECRET in server Secrets.'
    );
    (err as any).statusCode = 503;
    (err as any).code = 'GMAIL_OAUTH_NOT_CONFIGURED';
    throw err;
  }
  const appUrl = getCanonicalAppUrl();
  if (!appUrl) {
    const err = new Error('APP_URL is missing on this server; cannot construct a valid OAuth redirect URI.');
    (err as any).statusCode = 500;
    (err as any).code = 'APP_URL_MISSING';
    throw err;
  }

  const nonce = generateOpaqueToken(24);
  const redirectUri = `${appUrl}${SUPPORT_GMAIL_CALLBACK_PATH}`;
  const state = encodeOAuthState({
    nonceHash: crypto.createHash('sha256').update(nonce).digest('hex'),
    adminUserId: params.adminUserId,
    adminEmail: normalizeEmail(params.adminEmail),
    redirectUri,
    createdAtMs: Date.now()
  });

  const authParams = new URLSearchParams({
    client_id: (process.env.GMAIL_OAUTH_CLIENT_ID || '').trim(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GMAIL_OAUTH_SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    login_hint: getSupportGmailAddress(),
    state
  });

  return {
    authorizationUrl: `https://accounts.google.com/o/oauth2/v2/auth?${authParams.toString()}`,
    state,
    nonce,
    redirectUri
  };
}



interface GmailOAuthLaunchTicket {
  authorizationUrl: string;
  nonce: string;
  createdAtMs: number;
}

/**
 * Creates a short-lived signed launch ticket. The browser opens the API's
 * launch endpoint as a top-level popup so the HttpOnly nonce cookie is set
 * in a first-party context before Google redirects back to the callback.
 */
export function createGmailOAuthLaunchTicket(params: {
  adminUserId: string;
  adminEmail: string;
}): string {
  const start = createGmailOAuthStart(params);
  const payload = Buffer.from(JSON.stringify({
    authorizationUrl: start.authorizationUrl,
    nonce: start.nonce,
    createdAtMs: Date.now()
  } satisfies GmailOAuthLaunchTicket), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', getOAuthStateSigningKey()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function consumeGmailOAuthLaunchTicket(ticket: string): GmailOAuthLaunchTicket {
  const [payload, signature, extra] = String(ticket || '').split('.');
  if (!payload || !signature || extra) throw new Error('INVALID_OR_EXPIRED_OAUTH_LAUNCH');
  const expected = crypto.createHmac('sha256', getOAuthStateSigningKey()).update(payload).digest('base64url');
  if (!timingSafeEqualStr(expected, signature)) throw new Error('INVALID_OR_EXPIRED_OAUTH_LAUNCH');
  let launch: GmailOAuthLaunchTicket;
  try {
    launch = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as GmailOAuthLaunchTicket;
  } catch {
    throw new Error('INVALID_OR_EXPIRED_OAUTH_LAUNCH');
  }
  if (!launch || typeof launch.authorizationUrl !== 'string' ||
      !launch.authorizationUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?') ||
      typeof launch.nonce !== 'string' || typeof launch.createdAtMs !== 'number' ||
      Date.now() - launch.createdAtMs > 60_000 || launch.createdAtMs > Date.now() + 10_000) {
    throw new Error('INVALID_OR_EXPIRED_OAUTH_LAUNCH');
  }
  return launch;
}

/** Validates and consumes the single-use browser-bound OAuth CSRF state + cookie nonce. */
export function consumeGmailOAuthState(
  state: string,
  cookieNonce: string | undefined
): PendingOAuthState {
  const pending = decodeOAuthState(state);
  const actualNonceHash = cookieNonce
    ? crypto.createHash('sha256').update(cookieNonce).digest('hex')
    : '';
  if (!cookieNonce || !timingSafeEqualStr(pending.nonceHash, actualNonceHash)) {
    throw new Error('OAUTH_STATE_NONCE_MISMATCH');
  }
  return {
    nonceHash: pending.nonceHash,
    adminUserId: pending.adminUserId,
    adminEmail: pending.adminEmail,
    redirectUri: pending.redirectUri,
    createdAtMs: pending.createdAtMs
  };
}

interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

export async function completeGmailOAuthCallback(
  repo: SupportRepository,
  params: { code: string; state: string; cookieNonce: string | undefined }
): Promise<SupportEmailAccountPublic> {
  if (!isGmailOAuthConfigured()) {
    throw new Error('GMAIL_OAUTH_NOT_CONFIGURED');
  }
  const pending = consumeGmailOAuthState(params.state, params.cookieNonce);

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: (process.env.GMAIL_OAUTH_CLIENT_ID || '').trim(),
      client_secret: (process.env.GMAIL_OAUTH_CLIENT_SECRET || '').trim(),
      redirect_uri: pending.redirectUri,
      grant_type: 'authorization_code'
    })
  });
  const tokenJson = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || tokenJson.error || 'OAUTH_TOKEN_EXCHANGE_FAILED');
  }

  // Verify the authorized Google mailbox email matches the intended support mailbox
  const profileRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` }
  });
  if (!profileRes.ok) {
    throw new Error('FAILED_TO_VERIFY_GMAIL_PROFILE');
  }
  const profile = (await profileRes.json()) as { emailAddress?: string; historyId?: string };
  const connectedEmail = normalizeEmail(profile.emailAddress || '');
  const expectedEmail = getSupportGmailAddress();

  if (!connectedEmail) {
    throw new Error('GMAIL_EMAIL_MISSING_IN_PROFILE');
  }
  if (connectedEmail !== expectedEmail) {
    throw new Error(`WRONG_MAILBOX:${connectedEmail}:expected:${expectedEmail}`);
  }

  const existing = await repo.getEmailAccount(expectedEmail);
  const expiresAt = new Date(Date.now() + Math.max(60, (tokenJson.expires_in || 3600) - 60) * 1000).toISOString();
  const refreshEncrypted = tokenJson.refresh_token
    ? encryptSecret(tokenJson.refresh_token)
    : existing?.refreshTokenEncrypted || null;

  const saved = await repo.upsertEmailAccount({
    emailAddress: expectedEmail,
    status: 'connected',
    accessTokenEncrypted: encryptSecret(tokenJson.access_token),
    refreshTokenEncrypted: refreshEncrypted,
    tokenExpiresAt: expiresAt,
    grantedScopes: (tokenJson.scope || '').split(/\s+/).filter(Boolean),
    lastHistoryId: profile.historyId || existing?.lastHistoryId || null,
    lastError: null,
    connectedByEmail: pending.adminEmail,
    connectedAt: new Date().toISOString()
  });

  return toPublicEmailAccount(saved);
}

async function getValidAccessToken(repo: SupportRepository): Promise<{ accessToken: string; account: EmailAccountRecord }> {
  const expectedEmail = getSupportGmailAddress();
  const account = await repo.getEmailAccount(expectedEmail);
  if (!account || account.status === 'disconnected' || (!account.accessTokenEncrypted && !account.refreshTokenEncrypted)) {
    const err = new Error(
      `Support mailbox ${expectedEmail} is not connected. Authorize Gmail in Support Desk → Email.`
    );
    (err as any).statusCode = 409;
    (err as any).code = 'GMAIL_NOT_CONNECTED';
    throw err;
  }

  const expMs = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : 0;
  if (account.accessTokenEncrypted && expMs > Date.now() + 60_000) {
    try {
      return { accessToken: decryptSecret(account.accessTokenEncrypted), account };
    } catch {
      // Fall through to refresh
    }
  }

  if (!account.refreshTokenEncrypted) {
    await repo.upsertEmailAccount({
      emailAddress: expectedEmail,
      status: 'token_expired',
      lastError: 'Access token expired and no refresh token is stored. Reconnect Gmail.'
    });
    const err = new Error('Gmail access token expired. Please reconnect the support mailbox.');
    (err as any).statusCode = 409;
    (err as any).code = 'GMAIL_TOKEN_EXPIRED';
    throw err;
  }

  if (!isGmailOAuthConfigured()) {
    const err = new Error('GMAIL_OAUTH_CLIENT_ID / GMAIL_OAUTH_CLIENT_SECRET are not configured.');
    (err as any).statusCode = 503;
    (err as any).code = 'GMAIL_OAUTH_NOT_CONFIGURED';
    throw err;
  }

  let refreshToken: string;
  try {
    refreshToken = decryptSecret(account.refreshTokenEncrypted);
  } catch {
    await repo.upsertEmailAccount({
      emailAddress: expectedEmail,
      status: 'error',
      lastError: 'Stored refresh token could not be decrypted. Reconnect Gmail.'
    });
    const err = new Error('Stored Gmail refresh token cannot be decrypted. Please reconnect Gmail.');
    (err as any).statusCode = 409;
    (err as any).code = 'GMAIL_RECONNECT_REQUIRED';
    throw err;
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: (process.env.GMAIL_OAUTH_CLIENT_ID || '').trim(),
      client_secret: (process.env.GMAIL_OAUTH_CLIENT_SECRET || '').trim(),
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });
  const data = (await res.json()) as GoogleTokenResponse;
  if (!res.ok || !data.access_token) {
    const isRevoked = data.error === 'invalid_grant';
    await repo.upsertEmailAccount({
      emailAddress: expectedEmail,
      status: isRevoked ? 'revoked' : 'error',
      lastError: data.error_description || data.error || 'Failed to refresh Gmail token'
    });
    const err = new Error(
      isRevoked
        ? 'Gmail authorization was revoked. Please reconnect the support mailbox.'
        : 'Failed to refresh Gmail access token.'
    );
    (err as any).statusCode = 409;
    (err as any).code = isRevoked ? 'GMAIL_REVOKED' : 'GMAIL_REFRESH_FAILED';
    throw err;
  }

  const expiresAt = new Date(Date.now() + Math.max(60, (data.expires_in || 3600) - 60) * 1000).toISOString();
  const updated = await repo.upsertEmailAccount({
    emailAddress: expectedEmail,
    status: 'connected',
    accessTokenEncrypted: encryptSecret(data.access_token),
    tokenExpiresAt: expiresAt,
    lastError: null
  });
  return { accessToken: data.access_token, account: updated };
}

export async function disconnectGmailAccount(repo: SupportRepository): Promise<SupportEmailAccountPublic> {
  const email = getSupportGmailAddress();
  const existing = await repo.getEmailAccount(email);
  if (existing?.refreshTokenEncrypted) {
    try {
      const token = decryptSecret(existing.refreshTokenEncrypted);
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      });
    } catch {
      // Best-effort remote revoke; local wipe always completes
    }
  }
  const updated = await repo.upsertEmailAccount({
    emailAddress: email,
    status: 'disconnected',
    accessTokenEncrypted: null,
    refreshTokenEncrypted: null,
    tokenExpiresAt: null,
    grantedScopes: [],
    lastError: null
  });
  return toPublicEmailAccount(updated);
}

// ---------------------------------------------------------------------------
// MIME parsing & RFC-2822 raw email builder (exported for unit tests)
// ---------------------------------------------------------------------------
export interface ParsedGmailMessage {
  gmailMessageId: string;
  gmailThreadId: string;
  fromName: string;
  fromEmail: string;
  toHeader: string;
  ccHeader: string;
  subject: string;
  rfcMessageId: string;
  inReplyTo: string;
  referencesHeader: string;
  bodyText: string;
  attachments: Array<{
    filename: string;
    mimeType: string;
    sizeBytes: number;
    attachmentId: string;
  }>;
  receivedAt: string;
}

function getHeader(headers: Array<{ name?: string; value?: string }> | undefined, name: string): string {
  const target = name.toLowerCase();
  return headers?.find((h) => (h.name || '').toLowerCase() === target)?.value || '';
}

function parseAddress(raw: string): { name: string; email: string } {
  const angle = raw.match(/^\s*"?([^"<]*)"?\s*<([^>]+)>\s*$/);
  if (angle) {
    return {
      name: angle[1].trim() || angle[2].split('@')[0],
      email: normalizeEmail(angle[2])
    };
  }
  const emailOnly = normalizeEmail(raw.replace(/[<>"]/g, ''));
  return { name: emailOnly.split('@')[0] || 'Sender', email: emailOnly };
}

function decodeBase64Url(data: string | undefined): Buffer {
  if (!data) return Buffer.alloc(0);
  const b64 = data.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(b64, 'base64');
}

function walkMimeParts(
  part: any,
  out: { plain: string[]; html: string[]; attachments: ParsedGmailMessage['attachments'] }
): void {
  if (!part) return;
  const mime = String(part.mimeType || '').toLowerCase();
  const filename = String(part.filename || '').trim();
  if (filename && part.body?.attachmentId) {
    out.attachments.push({
      filename,
      mimeType: mime || 'application/octet-stream',
      sizeBytes: Number(part.body?.size || 0),
      attachmentId: String(part.body.attachmentId)
    });
  } else if (mime === 'text/plain' && part.body?.data) {
    out.plain.push(decodeBase64Url(part.body.data).toString('utf8'));
  } else if (mime === 'text/html' && part.body?.data) {
    out.html.push(decodeBase64Url(part.body.data).toString('utf8'));
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) walkMimeParts(child, out);
  }
}

export function parseGmailApiMessage(raw: any): ParsedGmailMessage {
  const headers = raw.payload?.headers || [];
  const from = parseAddress(getHeader(headers, 'From'));
  const extracted = { plain: [] as string[], html: [] as string[], attachments: [] as ParsedGmailMessage['attachments'] };
  walkMimeParts(raw.payload, extracted);
  const bodyText =
    extracted.plain.join('\n').trim() ||
    htmlToSafePlainText(extracted.html.join('\n')) ||
    String(raw.snippet || '').trim();
  const internalDateMs = raw.internalDate ? Number(raw.internalDate) : Date.now();

  return {
    gmailMessageId: String(raw.id || ''),
    gmailThreadId: String(raw.threadId || ''),
    fromName: from.name,
    fromEmail: from.email,
    toHeader: sanitizeRfcHeader(getHeader(headers, 'To'), 500),
    ccHeader: sanitizeRfcHeader(getHeader(headers, 'Cc'), 500),
    subject: sanitizeRfcHeader(getHeader(headers, 'Subject') || '(No subject)', 300),
    rfcMessageId: sanitizeRfcHeader(getHeader(headers, 'Message-ID') || getHeader(headers, 'Message-Id'), 300),
    inReplyTo: sanitizeRfcHeader(getHeader(headers, 'In-Reply-To'), 300),
    referencesHeader: sanitizeRfcHeader(getHeader(headers, 'References'), 800),
    bodyText: bodyText.slice(0, 50_000),
    attachments: extracted.attachments,
    receivedAt: Number.isFinite(internalDateMs) ? new Date(internalDateMs).toISOString() : new Date().toISOString()
  };
}

export function buildRfc2822RawEmail(params: {
  fromEmail: string;
  toEmail: string;
  ccEmail?: string;
  subject: string;
  bodyText: string;
  inReplyTo?: string | null;
  referencesHeader?: string | null;
  attachments?: Array<{ filename: string; mimeType: string; buffer: Buffer }>;
}): { rawBase64Url: string; headersPreview: { subject: string; inReplyTo?: string; references?: string } } {
  const safeFrom = sanitizeRfcHeader(params.fromEmail, 254);
  const safeTo = sanitizeRfcHeader(params.toEmail, 254);
  const safeCc = params.ccEmail ? sanitizeRfcHeader(params.ccEmail, 500) : '';
  const safeSubject = sanitizeRfcHeader(params.subject, 300);
  const safeInReplyTo = params.inReplyTo ? sanitizeRfcHeader(params.inReplyTo, 300) : '';
  const safeRefs = params.referencesHeader
    ? sanitizeRfcHeader(
        [params.referencesHeader, safeInReplyTo].filter(Boolean).join(' '),
        900
      )
    : safeInReplyTo;

  const encodedSubject = /[^\x20-\x7e]/.test(safeSubject)
    ? `=?UTF-8?B?${Buffer.from(safeSubject, 'utf8').toString('base64')}?=`
    : safeSubject;

  const headers: string[] = [
    `From: ULTRA+ Support <${safeFrom}>`,
    `To: ${safeTo}`
  ];
  if (safeCc) headers.push(`Cc: ${safeCc}`);
  headers.push(`Subject: ${encodedSubject}`);
  headers.push('MIME-Version: 1.0');
  if (safeInReplyTo) headers.push(`In-Reply-To: ${safeInReplyTo}`);
  if (safeRefs) headers.push(`References: ${safeRefs}`);

  let bodyMime = '';
  const atts = params.attachments || [];
  if (atts.length === 0) {
    headers.push('Content-Type: text/plain; charset="UTF-8"');
    headers.push('Content-Transfer-Encoding: base64');
    bodyMime = Buffer.from(params.bodyText, 'utf8').toString('base64');
  } else {
    const boundary = `ultra_${crypto.randomBytes(12).toString('hex')}`;
    headers.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    const parts: string[] = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.bodyText, 'utf8').toString('base64')
    ];
    for (const att of atts) {
      const safeName = sanitizeRfcHeader(att.filename, 120).replace(/"/g, '');
      const safeMime = sanitizeRfcHeader(att.mimeType, 100) || 'application/octet-stream';
      parts.push(
        `--${boundary}`,
        `Content-Type: ${safeMime}; name="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: attachment; filename="${safeName}"`,
        '',
        att.buffer.toString('base64')
      );
    }
    parts.push(`--${boundary}--`);
    bodyMime = parts.join('\r\n');
  }

  const fullMessage = `${headers.join('\r\n')}\r\n\r\n${bodyMime}`;
  const rawBase64Url = Buffer.from(fullMessage, 'utf8').toString('base64url');
  return {
    rawBase64Url,
    headersPreview: {
      subject: safeSubject,
      inReplyTo: safeInReplyTo || undefined,
      references: safeRefs || undefined
    }
  };
}

// ---------------------------------------------------------------------------
// Inbound sync (incremental history cursor + 404 full recovery fallback)
// ---------------------------------------------------------------------------
export async function syncGmailInbox(
  repo: SupportRepository,
  syncType: 'manual' | 'incremental' = 'manual'
): Promise<SupportEmailSyncLog> {
  const startedAtMs = Date.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const mailbox = getSupportGmailAddress();
  let effectiveSyncType: SupportEmailSyncLog['syncType'] = syncType;
  let messagesScanned = 0;
  let messagesImported = 0;
  let ticketsCreated = 0;
  let ticketsUpdated = 0;
  let duplicatesSkipped = 0;
  let historyIdAfter: string | null = null;

  try {
    const { accessToken, account } = await getValidAccessToken(repo);
    const messageIds = new Set<string>();

    // Fetch current mailbox profile historyId
    const profRes = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (profRes.ok) {
      const prof = (await profRes.json()) as { historyId?: string };
      historyIdAfter = prof.historyId || account.lastHistoryId || null;
    }

    let usedIncremental = false;
    if (account.lastHistoryId) {
      const hUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/history');
      hUrl.searchParams.set('startHistoryId', account.lastHistoryId);
      hUrl.searchParams.set('historyTypes', 'messageAdded');
      hUrl.searchParams.set('maxResults', '100');
      const hRes = await fetch(hUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (hRes.ok) {
        usedIncremental = true;
        const hJson = (await hRes.json()) as {
          history?: Array<{ messagesAdded?: Array<{ message?: { id?: string } }> }>;
          historyId?: string;
        };
        if (hJson.historyId) historyIdAfter = hJson.historyId;
        for (const item of hJson.history || []) {
          for (const added of item.messagesAdded || []) {
            if (added.message?.id) messageIds.add(added.message.id);
          }
        }
      } else if (hRes.status === 404) {
        // History cursor expired — recover safely with recent messages list
        effectiveSyncType = 'full_recovery';
      } else {
        throw new Error(`GMAIL_HISTORY_FAILED_${hRes.status}`);
      }
    }

    if (!usedIncremental) {
      const listUrl = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
      listUrl.searchParams.set('q', 'in:inbox');
      listUrl.searchParams.set('maxResults', '50');
      const listRes = await fetch(listUrl.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (!listRes.ok) {
        throw new Error(`GMAIL_LIST_FAILED_${listRes.status}`);
      }
      const listJson = (await listRes.json()) as { messages?: Array<{ id?: string }> };
      for (const m of listJson.messages || []) {
        if (m.id) messageIds.add(m.id);
      }
    }

    const rules = await repo.listAutomationRules();
    const settings = await repo.getSettings();

    for (const msgId of messageIds) {
      messagesScanned++;
      const existingMsg = await repo.findMessageByGmailId(msgId);
      if (existingMsg) {
        duplicatesSkipped++;
        continue;
      }

      const mRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}?format=full`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!mRes.ok) continue;
      const raw = await mRes.json();
      const parsed = parseGmailApiMessage(raw);
      if (!parsed.fromEmail || parsed.fromEmail === mailbox) {
        // Skip our own outbound echoes
        duplicatesSkipped++;
        continue;
      }

      // Match existing ticket by Gmail threadId first, or ticket number in subject
      let ticket = parsed.gmailThreadId ? await repo.findTicketByGmailThread(parsed.gmailThreadId) : null;
      if (!ticket) {
        const refMatch = parsed.subject.match(/ULTRA-\d{4}-\d{6}/i);
        if (refMatch) ticket = await repo.getTicketByNumber(refMatch[0]);
      }

      let isNewTicket = false;
      if (!ticket) {
        isNewTicket = true;
        const nowIso = parsed.receivedAt;
        const slaFirstMin = settings.slaFirstResponseMinutes.normal || 480;
        const slaResMin = settings.slaResolutionMinutes.normal || 2880;
        const recentDup = await repo.findRecentDuplicateTicket(
          parsed.fromEmail,
          normalizeEmailSubject(parsed.subject),
          24
        );
        ticket = await repo.createTicket({
          userId: null,
          requesterEmail: parsed.fromEmail,
          requesterName: parsed.fromName,
          requesterVerified: false,
          subject: parsed.subject,
          categorySlug: 'general',
          status: 'new',
          priority: 'normal',
          riskLevel: 'low',
          source: 'email',
          tags: ['email'],
          gmailThreadId: parsed.gmailThreadId || null,
          emailSubjectNormalized: normalizeEmailSubject(parsed.subject),
          slaFirstResponseDue: new Date(Date.now() + slaFirstMin * 60_000).toISOString(),
          slaResolutionDue: new Date(Date.now() + slaResMin * 60_000).toISOString(),
          reopenedCount: 0,
          lastMessagePreview: parsed.bodyText.slice(0, 180),
          lastMessageAt: nowIso,
          lastCustomerReplyAt: nowIso,
          unreadByAdmin: true,
          unreadByCustomer: false
        });
        ticketsCreated++;

        const plan = runAutomationRules(rules, {
          trigger: 'ticket_created',
          ticket,
          messageBody: parsed.bodyText,
          recentDuplicateTicket: recentDup
        });
        if (Object.keys(plan.ticketPatch).length > 0) {
          ticket = (await repo.updateTicket(ticket.id, plan.ticketPatch)) || ticket;
        }
        for (const rId of plan.matchedRuleIds) await repo.recordRuleTriggered(rId);
        for (const ev of plan.events) {
          await repo.addEvent({
            ticketId: ticket.id,
            eventType: 'automation',
            actorEmail: 'system@ultraplus',
            actorRole: 'automation',
            summary: ev
          });
        }
      } else {
        ticketsUpdated++;
        const plan = runAutomationRules(rules, {
          trigger: 'customer_replied',
          ticket,
          messageBody: parsed.bodyText
        });
        ticket =
          (await repo.updateTicket(ticket.id, {
            ...plan.ticketPatch,
            gmailThreadId: ticket.gmailThreadId || parsed.gmailThreadId || null,
            lastMessagePreview: parsed.bodyText.slice(0, 180),
            lastMessageAt: parsed.receivedAt,
            lastCustomerReplyAt: parsed.receivedAt,
            unreadByAdmin: true
          })) || ticket;
        for (const rId of plan.matchedRuleIds) await repo.recordRuleTriggered(rId);
      }

      const storedMsg = await repo.addMessage({
        ticketId: ticket.id,
        senderType: 'customer',
        senderName: parsed.fromName,
        senderEmail: parsed.fromEmail,
        bodyText: parsed.bodyText || '(Empty email body)',
        visibility: 'public',
        channel: 'email',
        gmailMessageId: parsed.gmailMessageId,
        gmailThreadId: parsed.gmailThreadId,
        rfcMessageId: parsed.rfcMessageId || null,
        inReplyTo: parsed.inReplyTo || null,
        referencesHeader: parsed.referencesHeader || null,
        emailFrom: `${parsed.fromName} <${parsed.fromEmail}>`,
        emailTo: parsed.toHeader,
        emailCc: parsed.ccHeader || null,
        emailSubject: parsed.subject,
        deliveryStatus: 'received'
      });

      await repo.recordEmailMessageMap({
        gmailMessageId: parsed.gmailMessageId,
        gmailThreadId: parsed.gmailThreadId,
        ticketId: ticket.id,
        messageId: storedMsg.id,
        direction: 'inbound',
        rfcMessageId: parsed.rfcMessageId || null
      });

      // Import validated safe attachments into private Supabase Storage
      for (const att of parsed.attachments.slice(0, settings.maxAttachmentsPerMessage)) {
        try {
          if (att.sizeBytes > settings.maxAttachmentBytes) continue;
          const aRes = await fetch(
            `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msgId)}/attachments/${encodeURIComponent(att.attachmentId)}`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          if (!aRes.ok) continue;
          const aJson = (await aRes.json()) as { data?: string };
          const buf = decodeBase64Url(aJson.data);
          const check = validateAttachmentBuffer({
            filename: att.filename,
            mimeType: att.mimeType,
            buffer: buf,
            maxBytes: settings.maxAttachmentBytes,
            allowedMimes: settings.allowedAttachmentMimes
          });
          if (!check.valid) continue;
          const storagePath = `${ticket.id}/${storedMsg.id}/${crypto.randomUUID()}_${check.safeFilename}`;
          await repo.uploadAttachmentObject(storagePath, check.detectedMime, buf);
          await repo.addAttachment({
            ticketId: ticket.id,
            messageId: storedMsg.id,
            uploaderEmail: parsed.fromEmail,
            originalFilename: att.filename,
            safeFilename: check.safeFilename,
            storagePath,
            mimeType: check.detectedMime,
            sizeBytes: buf.length,
            isInternal: false,
            gmailAttachmentId: att.attachmentId
          });
        } catch {
          // Do not fail entire sync if a single attachment cannot be stored
        }
      }

      await repo.addEvent({
        ticketId: ticket.id,
        eventType: isNewTicket ? 'email_ticket_created' : 'email_reply_received',
        actorEmail: parsed.fromEmail,
        actorRole: 'customer',
        summary: isNewTicket
          ? `Imported inbound email from ${parsed.fromEmail} (${parsed.subject})`
          : `Received email reply from ${parsed.fromEmail}`
      });

      await repo.createNotification({
        recipientEmail: mailbox,
        recipientRole: 'admin',
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        type: isNewTicket ? 'new_ticket' : 'customer_reply',
        title: isNewTicket ? `New email ticket ${ticket.ticketNumber}` : `Email reply on ${ticket.ticketNumber}`,
        body: `${parsed.fromName}: ${parsed.subject}`.slice(0, 180),
        dedupeKey: `gmail:${parsed.gmailMessageId}`
      });

      messagesImported++;
    }

    const finishedAt = new Date().toISOString();
    await repo.upsertEmailAccount({
      emailAddress: mailbox,
      status: 'connected',
      lastHistoryId: historyIdAfter || account.lastHistoryId || null,
      lastSyncAt: finishedAt,
      lastSuccessAt: finishedAt,
      lastError: null
    });

    return await repo.addEmailSyncLog({
      emailAddress: mailbox,
      syncType: effectiveSyncType,
      status: 'success',
      messagesScanned,
      messagesImported,
      ticketsCreated,
      ticketsUpdated,
      duplicatesSkipped,
      historyIdAfter,
      durationMs: Date.now() - startedAtMs,
      startedAt,
      finishedAt
    });
  } catch (err: any) {
    const finishedAt = new Date().toISOString();
    const message = err?.message || 'Gmail sync failed';
    await repo
      .addEmailSyncLog({
        emailAddress: mailbox,
        syncType: effectiveSyncType,
        status: 'failed',
        messagesScanned,
        messagesImported,
        ticketsCreated,
        ticketsUpdated,
        duplicatesSkipped,
        errorMessage: message,
        historyIdAfter,
        durationMs: Date.now() - startedAtMs,
        startedAt,
        finishedAt
      })
      .catch(() => {});
    throw err;
  }
}

export async function sendGmailReply(
  repo: SupportRepository,
  params: {
    toEmail: string;
    ccEmail?: string;
    subject: string;
    bodyText: string;
    gmailThreadId?: string | null;
    inReplyTo?: string | null;
    referencesHeader?: string | null;
    attachments?: Array<{ filename: string; mimeType: string; buffer: Buffer }>;
    ticketId: string;
    messageRecord: SupportMessage;
  }
): Promise<{ gmailMessageId: string; gmailThreadId: string }> {
  const { accessToken } = await getValidAccessToken(repo);
  const mailbox = getSupportGmailAddress();
  const { rawBase64Url } = buildRfc2822RawEmail({
    fromEmail: mailbox,
    toEmail: params.toEmail,
    ccEmail: params.ccEmail,
    subject: params.subject,
    bodyText: params.bodyText,
    inReplyTo: params.inReplyTo,
    referencesHeader: params.referencesHeader,
    attachments: params.attachments
  });

  const payload: Record<string, string> = { raw: rawBase64Url };
  if (params.gmailThreadId) payload.threadId = params.gmailThreadId;

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  const data = (await res.json()) as { id?: string; threadId?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    const errMsg = data?.error?.message || `Gmail API send failed (${res.status})`;
    throw new Error(errMsg);
  }

  await repo.recordEmailMessageMap({
    gmailMessageId: data.id,
    gmailThreadId: data.threadId || params.gmailThreadId || '',
    ticketId: params.ticketId,
    messageId: params.messageRecord.id,
    direction: 'outbound'
  });

  return {
    gmailMessageId: data.id,
    gmailThreadId: data.threadId || params.gmailThreadId || ''
  };
}

export function attachSignedUrls(
  repo: SupportRepository,
  attachments: SupportAttachment[]
): Promise<SupportAttachment[]> {
  return Promise.all(
    attachments.map(async (att) => ({
      ...att,
      signedUrl: await repo.createAttachmentSignedUrl(att.storagePath, 300)
    }))
  );
}
