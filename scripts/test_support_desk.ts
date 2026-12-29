// Comprehensive Automated Test Suite for ULTRA+ Support Desk Overhaul
// Uses InMemorySupportRepository (isolated from production Supabase) + Express HTTP checks.

import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import {
  buildRfc2822RawEmail,
  consumeGmailOAuthLaunchTicket,
  consumeGmailOAuthState,
  createGmailOAuthLaunchTicket,
  createGmailOAuthStart,
  parseGmailApiMessage,
  syncGmailInbox
} from '../server/services/gmailOAuthService';
import {
  decryptSecret,
  encryptSecret,
  escapeCsvCell,
  htmlToSafePlainText,
  sanitizeRfcHeader,
  validateAttachmentBuffer
} from '../server/services/supportCrypto';
import { buildDefaultSuggestedRules, runAutomationRules } from '../server/services/supportAutomation';
import { InMemorySupportRepository } from '../server/services/supportRepository';
import { createSupportDomainService, type SupportActor } from '../server/services/supportService';
import { createSupportApiRouter } from '../server/routes/supportApi';
import { SUPPORT_INBOX_EMAIL } from '../src/types/support';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`  FAIL  ${name}: ${err?.message || err}`);
  }
}

async function run() {
  console.log('\nULTRA+ Support Desk Overhaul — Automated Tests\n');

  // Ensure deterministic app URL & credentials ONLY for isolated OAuth state tests
  process.env.APP_URL = 'https://ultraplus.example.test';
  delete process.env.GMAIL_OAUTH_CLIENT_ID;
  delete process.env.GMAIL_OAUTH_CLIENT_SECRET;

  const repo = new InMemorySupportRepository();
  const service = createSupportDomainService(repo);
  const adminActor: SupportActor = {
    kind: 'admin',
    userId: 'admin-uuid-1',
    email: 'victoradesina418@gmail.com',
    displayName: 'Owner',
    emailVerified: true
  };
  const userA: SupportActor = {
    kind: 'customer',
    userId: 'user-a-uuid',
    email: 'alice@example.com',
    displayName: 'Alice',
    emailVerified: true
  };
  const userB: SupportActor = {
    kind: 'customer',
    userId: 'user-b-uuid',
    email: 'bob@example.com',
    displayName: 'Bob',
    emailVerified: true
  };

  // Seed default automation rules
  for (const r of buildDefaultSuggestedRules(adminActor.email)) {
    await repo.createAutomationRule(r);
  }

  // 1. Exact support mailbox spelling preserved
  await test('Exact support mailbox spelling is ultragltichsupport@gmail.com', () => {
    assert.equal(SUPPORT_INBOX_EMAIL, 'ultragltichsupport@gmail.com');
  });

  // 2. AES-256-GCM encryption round-trip for OAuth tokens
  await test('AES-256-GCM secret encryption round-trip and tamper rejection', () => {
    const encrypted = encryptSecret('ya29.fake_test_token_value');
    assert.ok(encrypted.startsWith('v1:'));
    assert.ok(!encrypted.includes('ya29.fake_test_token_value'));
    assert.equal(decryptSecret(encrypted), 'ya29.fake_test_token_value');
    assert.throws(() => decryptSecret(`${encrypted}tampered`));
  });

  // 3. Unique collision-safe ticket creation + guest token hashing
  let guestTicketNumber = '';
  let guestRawToken = '';
  let ticketAId = '';
  await test('Authenticated and guest ticket creation generate unique refs and hashed guest tokens', async () => {
    const resA = await service.createTicket({
      requesterEmail: userA.email,
      requesterName: userA.displayName,
      requesterUserId: userA.userId,
      requesterVerified: true,
      subject: '4K playback buffering on desktop',
      bodyText: 'Playback buffers repeatedly every 30 seconds on Chrome.',
      categorySlug: 'playback_streaming'
    });
    const resGuest = await service.createTicket({
      requesterEmail: 'guest@example.com',
      requesterName: 'Guest Viewer',
      subject: 'Cannot open Watch Party invite',
      bodyText: 'The invite link redirects back to the home page without joining.',
      categorySlug: 'watch_party'
    });
    ticketAId = resA.ticket.id;
    guestTicketNumber = resGuest.ticket.ticketNumber;
    guestRawToken = resGuest.guestAccessToken || '';

    assert.match(resA.ticket.ticketNumber, /^ULTRA-\d{4}-\d{6}$/);
    assert.match(guestTicketNumber, /^ULTRA-\d{4}-\d{6}$/);
    assert.notEqual(resA.ticket.ticketNumber, guestTicketNumber);
    assert.ok(guestRawToken.length >= 20);
  });

  // 4. Customer IDOR protection
  await test('Customer B cannot read or reply to Customer A ticket (403 IDOR block)', async () => {
    await assert.rejects(
      () => service.getTicketDetail(userB, ticketAId),
      (err: any) => err.statusCode === 403
    );
    await assert.rejects(
      () => service.addReply({ actor: userB, ticketId: ticketAId, bodyText: 'Trying unauthorized reply' }),
      (err: any) => err.statusCode === 403
    );
  });

  // 5. Internal note isolation
  await test('Internal notes are visible to admins but stripped from customer and guest views', async () => {
    await service.addReply({
      actor: adminActor,
      ticketId: ticketAId,
      bodyText: 'SECRET internal triage note about backend provider.',
      visibility: 'internal'
    });
    await service.addReply({
      actor: adminActor,
      ticketId: ticketAId,
      bodyText: 'Hi Alice, we are looking into the buffering issue.',
      visibility: 'public'
    });

    const adminView = await service.getTicketDetail(adminActor, ticketAId);
    const customerView = await service.getTicketDetail(userA, ticketAId);

    assert.ok(adminView.messages.some((m) => m.visibility === 'internal'));
    assert.ok(!customerView.messages.some((m) => m.visibility === 'internal'));
    assert.ok(!customerView.messages.some((m) => m.bodyText.includes('SECRET internal')));
  });

  // 6. Customer cannot spoof internal visibility
  await test('Customer reply forced to public visibility even if internal requested', async () => {
    const res = await service.addReply({
      actor: userA,
      ticketId: ticketAId,
      bodyText: 'Trying to mark as internal note',
      visibility: 'internal'
    });
    assert.equal(res.message.visibility, 'public');
  });

  // 7. Guest token lookup verification
  await test('Guest access link validates correct token and rejects wrong token', async () => {
    const ok = await service.verifyGuestAccess(guestTicketNumber, guestRawToken);
    assert.equal(ok.ticket.ticketNumber, guestTicketNumber);
    await assert.rejects(
      () => service.verifyGuestAccess(guestTicketNumber, 'wrong_token_value_1234567890'),
      (err: any) => err.statusCode === 401
    );
  });

  // 8. Attachment validation (magic bytes + blocked extensions + size)
  await test('Attachment validator accepts real PNG and rejects spoofed PNG and HTML/EXE', () => {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const fakePng = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    assert.equal(validateAttachmentBuffer({ filename: '../../evil.png', mimeType: 'image/png', buffer: validPng }).valid, true);
    assert.equal(validateAttachmentBuffer({ filename: 'fake.png', mimeType: 'image/png', buffer: fakePng }).valid, false);
    assert.equal(validateAttachmentBuffer({ filename: 'shell.exe', mimeType: 'text/plain', buffer: Buffer.from('MZ') }).valid, false);
    assert.equal(validateAttachmentBuffer({ filename: 'xss.html', mimeType: 'text/plain', buffer: fakePng }).valid, false);
    assert.equal(validateAttachmentBuffer({ filename: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(11 * 1024 * 1024) }).valid, false);
  });

  // 9. Deterministic automation: DMCA categorization + duplicate flag + customer reopen
  await test('Automation categorizes DMCA as urgent, flags duplicates, and reopens resolved tickets on reply', async () => {
    const dmca1 = await service.createTicket({
      requesterEmail: 'studio@example.com',
      requesterName: 'Studio Legal',
      subject: 'Urgent DMCA copyright takedown',
      bodyText: 'Please review this formal copyright takedown notice.'
    });
    assert.equal(dmca1.ticket.categorySlug, 'copyright_dmca');
    assert.equal(dmca1.ticket.priority, 'urgent');
    assert.ok(dmca1.ticket.tags.includes('legal-review'));

    const dmca2 = await service.createTicket({
      requesterEmail: 'studio@example.com',
      requesterName: 'Studio Legal',
      subject: 'Re: Urgent DMCA copyright takedown',
      bodyText: 'Following up with another copy of the takedown request.'
    });
    assert.ok(dmca2.ticket.tags.includes('possible-duplicate'));

    await service.updateTicketAdmin(adminActor, ticketAId, { status: 'resolved' });
    const reopened = await service.addReply({
      actor: userA,
      ticketId: ticketAId,
      bodyText: 'Issue returned today!'
    });
    assert.equal(reopened.ticket.status, 'open');
    assert.equal(reopened.ticket.reopenedCount, 1);
  });

  // 10. Merge & link + CSAT + accurate analytics + CSV injection neutralization
  await test('Merge, CSAT, real analytics, and CSV formula-injection neutralization work', async () => {
    const src = await service.createTicket({
      requesterEmail: userA.email,
      requesterName: 'Alice',
      requesterUserId: userA.userId,
      subject: '=SUM(1+1) duplicate issue',
      bodyText: 'Duplicate ticket testing formula neutralization in CSV.'
    });
    const merged = await service.mergeTickets(adminActor, src.ticket.id, ticketAId);
    assert.equal(merged.source?.status, 'closed');
    assert.equal(merged.source?.mergedIntoTicketId, ticketAId);

    const rated = await service.submitCsat(userA, ticketAId, 5, 'Quick help!');
    assert.equal(rated.csatScore, 5);

    const analytics = await repo.getAnalytics(30);
    assert.equal(analytics.performance.csatAverage, 5);
    assert.equal(analytics.performance.csatResponseCount, 1);

    const csv = await service.exportTicketsCsv(30);
    assert.ok(!csv.includes(',=SUM('));
    assert.equal(escapeCsvCell('=HYPERLINK("http://evil")'), `"'=HYPERLINK(""http://evil"")"`);
  });

  // 11. Gmail OAuth disconnected honesty & HMAC-signed CSRF state + launch ticket binding
  await test('Gmail OAuth fails honestly when unconfigured and enforces HMAC-signed CSRF state & launch ticket', async () => {
    await assert.rejects(() => syncGmailInbox(repo, 'manual'), (err: any) => err.code === 'GMAIL_NOT_CONNECTED');
    assert.throws(() => createGmailOAuthStart({ adminUserId: 'a', adminEmail: adminActor.email }));

    process.env.SUPPORT_TOKEN_ENCRYPTION_KEY = 'test-oauth-signing-key-32-bytes-minimum-value';
    process.env.GMAIL_OAUTH_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    process.env.GMAIL_OAUTH_CLIENT_SECRET = 'test-client-secret';
    const start = createGmailOAuthStart({ adminUserId: adminActor.userId || 'admin-1', adminEmail: adminActor.email });
    assert.ok(start.authorizationUrl.includes('accounts.google.com'));
    assert.throws(() => consumeGmailOAuthState(start.state, 'wrong-cookie-nonce'));
    assert.throws(() => consumeGmailOAuthState(`${start.state}tampered`, start.nonce));

    const consumed = consumeGmailOAuthState(start.state, start.nonce);
    assert.equal(consumed.adminEmail, adminActor.email);
    assert.equal(consumed.redirectUri, 'https://ultraplus.example.test/api/support/gmail/callback');

    const ticket = createGmailOAuthLaunchTicket({ adminUserId: adminActor.userId || 'admin-1', adminEmail: adminActor.email });
    assert.throws(() => consumeGmailOAuthLaunchTicket(`${ticket}x`));
    const launch = consumeGmailOAuthLaunchTicket(ticket);
    assert.ok(launch.authorizationUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
    assert.ok(launch.nonce.length >= 20);
  });

  // 12. RFC header sanitization & MIME parsing / building
  await test('RFC-2822 builder strips CRLF injection and sets threading headers properly', () => {
    assert.equal(sanitizeRfcHeader('Hello\r\nBcc: evil@attacker.com'), 'Hello Bcc: evil@attacker.com');
    const built = buildRfc2822RawEmail({
      fromEmail: SUPPORT_INBOX_EMAIL,
      toEmail: 'customer@example.com',
      subject: 'Re: Test\r\nX-Injected: 1',
      bodyText: 'Line 1\nLine 2',
      inReplyTo: '<orig-1@mail.example.com>',
      referencesHeader: '<root@mail.example.com>'
    });
    const decoded = Buffer.from(built.rawBase64Url, 'base64url').toString('utf8');
    assert.ok(decoded.includes('In-Reply-To: <orig-1@mail.example.com>'));
    assert.ok(decoded.includes('References: <root@mail.example.com> <orig-1@mail.example.com>'));
    assert.ok(!decoded.includes('\r\nX-Injected:'));

    const parsed = parseGmailApiMessage({
      id: 'gm-1',
      threadId: 'th-1',
      payload: {
        headers: [
          { name: 'From', value: 'Jane Doe <jane@example.com>' },
          { name: 'Subject', value: 'Need help' }
        ],
        mimeType: 'text/html',
        body: { data: Buffer.from('<script>alert(1)</script><p>Hello <b>Support</b></p>').toString('base64url') }
      }
    });
    assert.equal(parsed.fromEmail, 'jane@example.com');
    assert.ok(!parsed.bodyText.includes('<script>'));
    assert.ok(parsed.bodyText.includes('Hello Support'));
    assert.equal(htmlToSafePlainText('<p>A</p><script>bad()</script><p>B</p>'), 'A\nB');
  });

  // 13. HTTP security test: spoofing plain email in Authorization header is REJECTED (401)
  await test('Support API rejects plain email string in Authorization header (no auth bypass)', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/support', createSupportApiRouter(repo));
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address() as { port: number };
    try {
      const r1 = await fetch(`http://127.0.0.1:${addr.port}/api/support/tickets`, {
        headers: { Authorization: 'victoradesina418@gmail.com' }
      });
      assert.equal(r1.status, 401);

      const r2 = await fetch(`http://127.0.0.1:${addr.port}/api/support/gmail/status`, {
        headers: { Authorization: 'Bearer victoradesina418@gmail.com' }
      });
      assert.equal(r2.status, 401);

      const r3 = await fetch(`http://127.0.0.1:${addr.port}/api/support/status`);
      assert.equal(r3.status, 200);
      const json = (await r3.json()) as any;
      assert.equal(json.data.supportInboxEmail, 'ultragltichsupport@gmail.com');
    } finally {
      server.close();
    }
  });

  console.log(`\nSupport Desk Test Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
