// Cryptographic, sanitization, and attachment validation utilities for the ULTRA+ Support Desk.

import crypto from 'crypto';
import path from 'path';
import { SUPPORT_ALLOWED_ATTACHMENT_MIMES, SUPPORT_MAX_ATTACHMENT_BYTES } from '../../src/types/support';

const EPHEMERAL_KEY = crypto.randomBytes(32);
let warnedAboutMissingEncKey = false;

function getEncryptionKey(): { key: Buffer; persistent: boolean } {
  const raw = (process.env.SUPPORT_TOKEN_ENCRYPTION_KEY || '').trim();
  if (raw) {
    // Support 64-char hex or base64 or arbitrary passphrase derived via SHA-256
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return { key: Buffer.from(raw, 'hex'), persistent: true };
    }
    const asB64 = Buffer.from(raw, 'base64');
    if (asB64.length === 32 && asB64.toString('base64') === raw) {
      return { key: asB64, persistent: true };
    }
    return { key: crypto.createHash('sha256').update(raw, 'utf8').digest(), persistent: true };
  }

  // Fallback derived from SUPABASE_SERVICE_ROLE_KEY if available so restarts remain decryptable,
  // otherwise an ephemeral per-process key (tokens require reconnect after restart).
  const fallbackSecret = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (fallbackSecret) {
    if (!warnedAboutMissingEncKey) {
      warnedAboutMissingEncKey = true;
      console.warn(
        '[supportCrypto] SUPPORT_TOKEN_ENCRYPTION_KEY is not set. Deriving key from server secret; set SUPPORT_TOKEN_ENCRYPTION_KEY for dedicated rotation.'
      );
    }
    return {
      key: crypto.createHash('sha256').update(`ultra-support-gmail-v1:${fallbackSecret}`, 'utf8').digest(),
      persistent: true
    };
  }

  if (!warnedAboutMissingEncKey) {
    warnedAboutMissingEncKey = true;
    console.warn(
      '[supportCrypto] SUPPORT_TOKEN_ENCRYPTION_KEY is not set. Using ephemeral encryption key for this process.'
    );
  }
  return { key: EPHEMERAL_KEY, persistent: false };
}

export function encryptSecret(plaintext: string): string {
  const { key } = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('INVALID_ENCRYPTED_PAYLOAD');
  }
  const { key } = getEncryptionKey();
  const iv = Buffer.from(parts[1], 'base64url');
  const tag = Buffer.from(parts[2], 'base64url');
  const data = Buffer.from(parts[3], 'base64url');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export function hashTokenSha256(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('base64url');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/** Strips CR/LF and control characters to prevent RFC-2822 header injection. */
export function sanitizeRfcHeader(value: string, maxLen = 500): string {
  return String(value || '')
    .replace(/[\r\n\0\u0001-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase().slice(0, 254);
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']{2,}$/.test(normalized);
}

export function normalizeEmailSubject(subject: string): string {
  return sanitizeRfcHeader(subject, 300)
    .replace(/^((re|fwd|fw)\s*:\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function escapeHtml(input: string): string {
  return String(input || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Converts untrusted HTML email body into safe plain text without executing scripts. */
export function htmlToSafePlainText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Sanitizes filenames for safe storage and Content-Disposition headers. */
export function sanitizeFilename(rawName: string): string {
  const base = path.basename(String(rawName || 'attachment')).replace(/[\0-\x1f\x7f]/g, '');
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._]+/, '')
    .slice(0, 120);
  return cleaned || 'attachment.bin';
}

export function validateAttachmentBuffer(params: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  maxBytes?: number;
  allowedMimes?: readonly string[];
}): { valid: true; safeFilename: string; detectedMime: string } | { valid: false; reason: string } {
  const maxBytes = params.maxBytes ?? SUPPORT_MAX_ATTACHMENT_BYTES;
  const allowed = new Set<string>(params.allowedMimes ?? SUPPORT_ALLOWED_ATTACHMENT_MIMES);
  const declaredMime = String(params.mimeType || '').split(';')[0].trim().toLowerCase();

  if (!params.buffer || params.buffer.length === 0) {
    return { valid: false, reason: 'Attachment file is empty.' };
  }
  if (params.buffer.length > maxBytes) {
    return {
      valid: false,
      reason: `Attachment exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`
    };
  }
  if (!allowed.has(declaredMime)) {
    return { valid: false, reason: `File type "${declaredMime || 'unknown'}" is not allowed.` };
  }

  const safeFilename = sanitizeFilename(params.filename);
  const lowerExt = path.extname(safeFilename).toLowerCase();
  const blockedExts = new Set([
    '.exe', '.bat', '.cmd', '.sh', '.ps1', '.msi', '.dll', '.js', '.mjs', '.cjs',
    '.ts', '.php', '.py', '.rb', '.jar', '.html', '.htm', '.svg', '.xhtml'
  ]);
  if (blockedExts.has(lowerExt)) {
    return { valid: false, reason: `File extension "${lowerExt}" is blocked for security reasons.` };
  }

  // Lightweight magic-byte check for binary formats
  const b = params.buffer;
  if (declaredMime === 'image/png') {
    const isPng = b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    if (!isPng) return { valid: false, reason: 'PNG file signature does not match declared MIME type.' };
  } else if (declaredMime === 'image/jpeg') {
    const isJpeg = b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (!isJpeg) return { valid: false, reason: 'JPEG file signature does not match declared MIME type.' };
  } else if (declaredMime === 'image/gif') {
    const header = b.subarray(0, 6).toString('ascii');
    if (header !== 'GIF87a' && header !== 'GIF89a') {
      return { valid: false, reason: 'GIF file signature does not match declared MIME type.' };
    }
  } else if (declaredMime === 'image/webp') {
    const isWebp =
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP';
    if (!isWebp) return { valid: false, reason: 'WEBP file signature does not match declared MIME type.' };
  } else if (declaredMime === 'application/pdf') {
    const isPdf = b.length >= 5 && b.subarray(0, 5).toString('ascii') === '%PDF-';
    if (!isPdf) return { valid: false, reason: 'PDF file signature does not match declared MIME type.' };
  }

  return { valid: true, safeFilename, detectedMime: declaredMime };
}

/** Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) in exported CSV cells. */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function slugify(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'article';
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function getCanonicalAppUrl(): string {
  const raw = (process.env.APP_URL || process.env.VITE_APP_URL || process.env.VITE_SITE_URL || '').trim();
  return raw.replace(/\/+$/, '');
}
