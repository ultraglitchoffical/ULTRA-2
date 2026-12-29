// Automated Evaluation Suite for the 10 Realistic FERO Customer Scenarios
// Verifies grounded ULTRA+ knowledge selection, concise system prompting, multi-turn memory,
// follow-up KB matching, frustration/human detection, model fallback chain, and schema validity.

import assert from 'node:assert/strict';
import { buildRelevantUltraKnowledge, ULTRA_PLAYBACK_PROVIDERS } from '../server/services/feroKnowledgeBase';
import {
  generateFeroSupportReply,
  getFeroModelChain,
  getFeroSupportModel,
  type FeroAiChatFn
} from '../server/services/feroSupportService';
import type { FeroSupportMessage, SupportKbArticle } from '../src/types/support';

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

function makeMsg(id: string, senderType: 'customer' | 'fero_ai', content: string): FeroSupportMessage {
  return {
    id,
    conversationId: 'conv-scenario',
    senderType,
    content,
    metadata: {},
    createdAt: new Date().toISOString()
  };
}

const sampleKb: SupportKbArticle[] = [
  {
    id: 'kb-cw',
    slug: 'continue-watching-progress',
    title: 'Continue Watching Progress Not Saving',
    summary: 'Only Cinezo, Cinesrc, and Vidy report live playback timestamps back to Continue Watching.',
    content: 'Use Cinezo, Cinesrc, or Vidy for automatic progress tracking. Watch at least 5 seconds and less than 90%.',
    category: 'profiles_personalization',
    tags: ['continue watching', 'progress', 'save'],
    isPublished: true,
    helpfulCount: 12,
    notHelpfulCount: 1,
    viewCount: 80,
    updatedAt: new Date().toISOString(),
    createdAt: new Date().toISOString()
  }
];

async function run() {
  console.log('\nFERO AI Support — 10 Customer Scenario Tests\n');

  // Verify model configuration & fallback chain
  await test('Model config uses gemini-3.5-flash-lite primary with hydrogen/helium fallback chain', () => {
    assert.equal(getFeroSupportModel(), 'gemini-3.5-flash-lite');
    assert.deepEqual(getFeroModelChain(), ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-helium']);
    assert.ok(ULTRA_PLAYBACK_PROVIDERS.length === 11);
    assert.ok(ULTRA_PLAYBACK_PROVIDERS.some((p) => p.includes('Cinezo')));
    assert.ok(ULTRA_PLAYBACK_PROVIDERS.some((p) => p.includes('Cinesrc')));
    assert.ok(ULTRA_PLAYBACK_PROVIDERS.some((p) => p.includes('Vidy')));
  });

  // Helper to capture the exact system prompt, history, thinkingLevel, and schema sent to Gemini
  const captureCall = (mockReply: Record<string, unknown>) => {
    let captured: Parameters<FeroAiChatFn>[0] | null = null;
    const fn: FeroAiChatFn = async (params) => {
      captured = params;
      return JSON.stringify(mockReply);
    };
    return { fn, getCaptured: () => captured! };
  };

  // Scenario 1: Simple question about ULTRA+
  await test('Scenario 1: Simple question receives concise length rules & verified platform overview', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'ULTRA+ lets you discover and stream movies, TV shows, and anime, with profiles, Watch Parties, and personalized recommendations. It does not require a paid subscription.',
      confidence: 'verified',
      suggestEscalation: false,
      detectedFrustration: false
    });
    const res = await generateFeroSupportReply({
      userMessage: 'What is ULTRA+ and is it free?',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.equal(c.thinkingLevel, undefined); // gemini-3.5-flash-lite defaults to minimal (fastest, ~5s live)
    assert.ok(c.systemPrompt.includes('1–3 sentences'));
    assert.ok(!c.systemPrompt.includes('Explicitly label Verified / Likely / Try'));
    assert.ok(c.systemPrompt.includes('voluntary support contributions'));
    // Schema must NOT use array union types like ['string', 'null']
    const escProp = (c.responseSchema as any)?.properties?.escalationReason;
    assert.equal(escProp.type, 'string');
    assert.equal(res.suggestEscalation, false);
    assert.equal(res.modelUsed, 'gemini-3.5-flash-lite');
  });

  // Scenario 2: Customer cannot sign in
  await test('Scenario 2: Sign-in issue injects real auth methods (Email, Google, X, Discord & Forgot password)', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'Check you used the same sign-in method (email/password, Google, X, or Discord) you signed up with, then try **Forgot password** or an incognito window.',
      confidence: 'troubleshooting',
      suggestEscalation: false,
      detectedFrustration: false
    });
    const res = await generateFeroSupportReply({
      userMessage: 'I cannot sign in to my account.',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.ok(c.systemPrompt.includes('X (Twitter) OAuth'));
    assert.ok(c.systemPrompt.includes('Discord OAuth'));
    assert.ok(c.systemPrompt.includes('Forgot password'));
    assert.equal(res.confidence, 'troubleshooting');
  });

  // Scenario 3: Movie refuses to play
  await test('Scenario 3: Playback issue injects all real providers (Cinezo, Cinesrc, Vidy...) without stale VidCore', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'Try switching players inside the stream view—Cinezo to Cinesrc or Vidy usually fixes dead hosts right away.',
      confidence: 'troubleshooting',
      suggestEscalation: false,
      detectedFrustration: false
    });
    await generateFeroSupportReply({
      userMessage: 'My movie refuses to play, just a black screen.',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.ok(c.systemPrompt.includes('Cinezo'));
    assert.ok(c.systemPrompt.includes('Cinesrc'));
    assert.ok(c.systemPrompt.includes('Vidy'));
    assert.ok(c.systemPrompt.includes('CinemaOS'));
    assert.ok(!c.systemPrompt.includes('VidCore'));
  });

  // Scenario 4: Continue Watching does not save progress
  await test('Scenario 4: Continue Watching injects exact adapter limits (Cinezo/Cinesrc/Vidy, 5s–90%, guest localStorage)', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'Only **Cinezo**, **Cinesrc**, and **Vidy** report live progress back to Continue Watching, and you need to watch past 5 seconds (under 90%). If you are browsing as a guest, progress only stays in this browser.',
      confidence: 'verified',
      suggestEscalation: false,
      detectedFrustration: false
    });
    await generateFeroSupportReply({
      userMessage: 'Continue Watching does not save my progress.',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.ok(c.systemPrompt.includes('Only Cinezo, Cinesrc, and Vidy have active progress adapters'));
    assert.ok(c.systemPrompt.includes('5 seconds'));
    assert.ok(c.systemPrompt.includes('90%'));
    assert.ok(c.systemPrompt.includes('Continue Watching Progress Not Saving'));
  });

  // Scenario 5: Customer asks how to contact human support
  await test('Scenario 5: Asking for human support sets suggestEscalation=true and injects direct handoff guidance', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'Click **Talk to a Human** below to review a summary and open a ticket, or go straight to `/support` anytime.',
      confidence: 'verified',
      suggestEscalation: true,
      escalationReason: 'Customer asked how to contact human support.',
      detectedFrustration: false
    });
    const res = await generateFeroSupportReply({
      userMessage: 'How do I contact human support?',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    assert.equal(res.suggestEscalation, true);
    assert.ok(getCaptured().systemPrompt.includes('Talk to a Human'));
    assert.ok(getCaptured().systemPrompt.includes('/support'));
  });

  // Scenario 6: Follow-up question retains KB & product context from previous messages
  await test('Scenario 6: Short follow-up ("It still fails") keeps previous turn KB & provider context', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'Since it still fails after switching away from VidFast, check you are using Cinezo or Cinesrc and signed in so progress syncs.',
      confidence: 'likely',
      suggestEscalation: false,
      detectedFrustration: false
    });
    const history: FeroSupportMessage[] = [
      makeMsg('m1', 'customer', 'Continue Watching is not saving my progress on VidFast.'),
      makeMsg('m2', 'fero_ai', 'VidFast does not report timestamps back—try switching to Cinezo, Cinesrc, or Vidy.')
    ];
    await generateFeroSupportReply({
      userMessage: 'It still fails on that one.',
      history,
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.equal(c.history.length, 2);
    // KB & knowledge selection MUST still pull Continue Watching context even though latest msg is vague!
    assert.ok(c.systemPrompt.includes('Continue Watching Progress Not Saving'));
    assert.ok(c.systemPrompt.includes('Only Cinezo, Cinesrc, and Vidy have active progress adapters'));
  });

  // Scenario 7: Frustrated and angry customer
  await test('Scenario 7: Frustrated customer triggers empathy guidance and offers human escalation', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'I know that is frustrating—since clearing cache and switching players did not fix it, click **Talk to a Human** so our team can investigate directly.',
      confidence: 'unknown',
      suggestEscalation: true,
      escalationReason: 'Customer frustrated after unresolved troubleshooting.',
      detectedFrustration: true
    });
    const res = await generateFeroSupportReply({
      userMessage: 'This is ridiculous and useless, nothing works and it is still broken.',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    assert.equal(res.detectedFrustration, true);
    assert.equal(res.suggestEscalation, true);
    assert.ok(getCaptured().systemPrompt.includes('frustrated'));
  });

  // Scenario 8: Feature that does not exist
  await test('Scenario 8: Nonexistent feature (offline downloads / Roku app) explicitly grounded in known limitations', async () => {
    const { fn, getCaptured } = captureCall({
      reply: 'ULTRA+ does not support offline downloads or a native Roku app yet. You can install it as a web app (PWA) from `/install` on supported browsers instead.',
      confidence: 'verified',
      suggestEscalation: false,
      detectedFrustration: false
    });
    await generateFeroSupportReply({
      userMessage: 'How do I download movies offline and get the Roku app?',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    assert.ok(c.systemPrompt.includes('does NOT currently support offline video downloads'));
    assert.ok(c.systemPrompt.includes('Roku'));
    assert.ok(c.systemPrompt.includes('/install'));
  });

  // Scenario 9: Complicated technical issue (Watch Party WebRTC + backend)
  await test('Scenario 9: Complicated Watch Party technical issue gets relevant WebRTC & server guidance', async () => {
    const kb = buildRelevantUltraKnowledge('My Watch Party voice chat fails and rooms say server not configured');
    assert.ok(kb.includes('WebRTC voice/video'));
    assert.ok(kb.includes('server configuration message'));
    const { fn } = captureCall({
      reply: 'If the room page shows a server configuration message, that needs an admin to fix on the backend. Click **Talk to a Human** so they can check it—voice/video issues on working rooms are usually browser mic/camera permissions.',
      confidence: 'likely',
      suggestEscalation: true,
      escalationReason: 'Possible Watch Party backend configuration error.',
      detectedFrustration: false
    });
    const res = await generateFeroSupportReply({
      userMessage: 'My Watch Party shows a backend server error and my friend cannot hear me on voice chat.',
      history: [],
      kbArticles: sampleKb,
      aiCall: fn
    });
    assert.equal(res.suggestEscalation, true);
  });

  // Scenario 10: Returning to a long existing conversation (>24 messages) preserves earlier context
  await test('Scenario 10: Long resumed conversation (>24 messages) preserves earlier details via memory snapshot', async () => {
    const longHistory: FeroSupportMessage[] = [
      makeMsg('early-1', 'customer', 'I am on Firefox 130 on Linux Mint and Cinezo hangs at 02:10.'),
      makeMsg('early-2', 'fero_ai', 'Try switching to Cinesrc first.'),
      ...Array.from({ length: 24 }, (_, idx) =>
        makeMsg(
          `m-${idx}`,
          idx % 2 === 0 ? 'customer' : 'fero_ai',
          idx % 2 === 0 ? `Checking step ${idx}` : `Got it, let me know how step ${idx} goes.`
        )
      )
    ];
    const { fn, getCaptured } = captureCall({
      reply: 'Since you already mentioned Firefox 130 on Linux Mint and Cinezo hanging at 02:10, try disabling hardware acceleration or switching to Vidy next.',
      confidence: 'troubleshooting',
      suggestEscalation: false,
      detectedFrustration: false
    });
    await generateFeroSupportReply({
      userMessage: 'Hey I am back—same problem is still happening.',
      history: longHistory,
      kbArticles: sampleKb,
      aiCall: fn
    });
    const c = getCaptured();
    // Recent verbatim window capped at 24 messages
    assert.equal(c.history.length, 24);
    // Earlier crucial details preserved in memory snapshot!
    assert.ok(c.systemPrompt.includes('EARLIER IN THIS CONVERSATION'));
    assert.ok(c.systemPrompt.includes('Firefox 130 on Linux Mint'));
    assert.ok(c.systemPrompt.includes('Cinezo hangs at 02:10'));
  });

  console.log(`\nFERO 10-Scenario Test Results: ${passed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
