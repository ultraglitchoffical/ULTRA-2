// Automated Verification Suite for ULTRA+ Personalisation Engine V2
// Run with: npx tsx scripts/test_personalisation_v2.ts

import assert from 'assert';
import {
  RECOMBEE_PAUSED,
  RECOMBEE_STATUS,
  buildTasteProfile,
  scoreContentItemForUser,
  selectPersonalizedRails,
  DEFAULT_PERSONALIZATION_SETTINGS
} from '../src/services/personalizationEngine';
import { buildRichRecommendationReasons } from '../src/services/personalization/tasteAnalyticsHelpers';
import {
  RECOMBEE_PAUSED as SERVER_RECOMBEE_PAUSED,
  buildDeterministicSynthesizedProfile,
  filterVerifiedRerankHints
} from '../server/services/tasteIntelligenceService';
import type { ContentItem, ExplicitFeedbackItem, OnboardingSeedPreferences } from '../src/types/index';

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    console.error(`  FAIL  ${name}: ${err?.message || err}`);
    process.exitCode = 1;
  }
}

function makeItem(overrides: Partial<ContentItem> & { id: number; title: string; type: 'movie' | 'tv' }): ContentItem {
  return {
    tmdbId: overrides.id,
    overview: 'Sample compelling story.',
    posterPath: `/poster_${overrides.id}.jpg`,
    backdropPath: `/backdrop_${overrides.id}.jpg`,
    releaseDate: '2024-05-10',
    rating: 7.8,
    voteCount: 1500,
    popularity: 80,
    genres: [],
    genreIds: [],
    originalLanguage: 'en',
    originCountry: ['US'],
    ...overrides
  };
}

const CATALOG: ContentItem[] = [
  // Hollywood Sci-Fi / Action / Crime
  makeItem({ id: 101, type: 'movie', title: 'Orbital Reckoning', genres: [{ id: 878, name: 'Sci-Fi' }, { id: 28, name: 'Action' }], genreIds: [878, 28], rating: 8.2, voteCount: 12000, popularity: 220 }),
  makeItem({ id: 102, type: 'movie', title: 'Neon Precinct', genres: [{ id: 80, name: 'Crime' }, { id: 53, name: 'Thriller' }], genreIds: [80, 53], rating: 7.9, voteCount: 8500, popularity: 160 }),
  makeItem({ id: 103, type: 'movie', title: 'Starlight Heist', genres: [{ id: 878, name: 'Sci-Fi' }, { id: 80, name: 'Crime' }], genreIds: [878, 80], rating: 7.7, voteCount: 3800, popularity: 110 }),
  makeItem({ id: 104, type: 'tv', title: 'Protocol Zero', genres: [{ id: 878, name: 'Sci-Fi' }, { id: 28, name: 'Action' }], genreIds: [878, 28], rating: 8.1, voteCount: 4100, popularity: 140 }),
  makeItem({ id: 105, type: 'movie', title: 'Quiet Orbit', genres: [{ id: 878, name: 'Sci-Fi' }, { id: 18, name: 'Drama' }], genreIds: [878, 18], rating: 8.5, voteCount: 420, popularity: 18 }),
  // Korean Thrillers / Japanese Anime / International Drama
  makeItem({ id: 201, type: 'movie', title: 'Seoul Shadow', genres: [{ id: 53, name: 'Thriller' }, { id: 9648, name: 'Mystery' }], genreIds: [53, 9648], originalLanguage: 'ko', originCountry: ['KR'], rating: 8.4, voteCount: 3200, popularity: 130 }),
  makeItem({ id: 202, type: 'tv', title: 'Midnight Gangnam', genres: [{ id: 53, name: 'Thriller' }, { id: 18, name: 'Drama' }], genreIds: [53, 18], originalLanguage: 'ko', originCountry: ['KR'], rating: 8.6, voteCount: 2900, popularity: 120 }),
  makeItem({ id: 203, type: 'tv', title: 'Blade of Kyoto', genres: [{ id: 16, name: 'Animation' }, { id: 28, name: 'Action' }], genreIds: [16, 28], originalLanguage: 'ja', originCountry: ['JP'], rating: 8.8, voteCount: 5100, popularity: 190 }),
  makeItem({ id: 204, type: 'movie', title: 'Paper Lantern Sky', genres: [{ id: 16, name: 'Animation' }, { id: 14, name: 'Fantasy' }], genreIds: [16, 14], originalLanguage: 'ja', originCountry: ['JP'], rating: 8.5, voteCount: 2400, popularity: 95 }),
  makeItem({ id: 205, type: 'movie', title: 'Busan Line', genres: [{ id: 53, name: 'Thriller' }, { id: 18, name: 'Drama' }], genreIds: [53, 18], originalLanguage: 'ko', originCountry: ['KR'], rating: 8.0, voteCount: 680, popularity: 42 }),
  makeItem({ id: 206, type: 'tv', title: 'Shibuya Echoes', genres: [{ id: 16, name: 'Animation' }, { id: 9648, name: 'Mystery' }], genreIds: [16, 9648], originalLanguage: 'ja', originCountry: ['JP'], rating: 8.3, voteCount: 1800, popularity: 88 }),
  // Nigerian Cinema / African Productions / British TV
  makeItem({ id: 301, type: 'movie', title: 'Lagos Heat', genres: [{ id: 18, name: 'Drama' }, { id: 80, name: 'Crime' }], genreIds: [18, 80], originalLanguage: 'en', originCountry: ['NG'], rating: 7.9, voteCount: 380, popularity: 45 }),
  makeItem({ id: 302, type: 'movie', title: 'Victoria Island Nights', genres: [{ id: 18, name: 'Drama' }, { id: 10749, name: 'Romance' }], genreIds: [18, 10749], originalLanguage: 'yo', originCountry: ['NG'], rating: 8.1, voteCount: 260, popularity: 34 }),
  makeItem({ id: 303, type: 'tv', title: 'Thames Inquiry', genres: [{ id: 80, name: 'Crime' }, { id: 9648, name: 'Mystery' }], genreIds: [80, 9648], originalLanguage: 'en', originCountry: ['GB'], rating: 8.4, voteCount: 1900, popularity: 92 }),
  makeItem({ id: 304, type: 'movie', title: 'Cape Horizon', genres: [{ id: 18, name: 'Drama' }], genreIds: [18], originalLanguage: 'en', originCountry: ['ZA'], rating: 7.8, voteCount: 210, popularity: 28 }),
  makeItem({ id: 305, type: 'tv', title: 'Manchester Cold Case', genres: [{ id: 80, name: 'Crime' }, { id: 18, name: 'Drama' }], genreIds: [80, 18], originalLanguage: 'en', originCountry: ['GB'], rating: 8.2, voteCount: 1400, popularity: 76 }),
  // Western Animation / Fantasy / Family
  makeItem({ id: 401, type: 'movie', title: 'Clockwork Meadow', genres: [{ id: 16, name: 'Animation' }, { id: 14, name: 'Fantasy' }, { id: 10751, name: 'Family' }], genreIds: [16, 14, 10751], originalLanguage: 'en', originCountry: ['US'], rating: 8.3, voteCount: 4600, popularity: 175 }),
  makeItem({ id: 402, type: 'tv', title: 'Hollowbrook Tales', genres: [{ id: 16, name: 'Animation' }, { id: 10751, name: 'Family' }, { id: 12, name: 'Adventure' }], genreIds: [16, 10751, 12], originalLanguage: 'en', originCountry: ['US'], rating: 8.4, voteCount: 2100, popularity: 112 }),
  makeItem({ id: 403, type: 'movie', title: 'Dragonfly Keep', genres: [{ id: 16, name: 'Animation' }, { id: 14, name: 'Fantasy' }], genreIds: [16, 14], originalLanguage: 'fr', originCountry: ['FR'], rating: 8.0, voteCount: 740, popularity: 52 }),
  makeItem({ id: 404, type: 'movie', title: 'Ember Valley', genres: [{ id: 14, name: 'Fantasy' }, { id: 10751, name: 'Family' }], genreIds: [14, 10751], originalLanguage: 'en', originCountry: ['GB'], rating: 7.8, voteCount: 1200, popularity: 68 }),
  // New Releases (current year)
  makeItem({ id: 501, type: 'movie', title: 'Horizon 2026', releaseDate: '2026-03-14', genres: [{ id: 878, name: 'Sci-Fi' }, { id: 12, name: 'Adventure' }], genreIds: [878, 12], rating: 7.9, voteCount: 600, popularity: 130 }),
  makeItem({ id: 502, type: 'tv', title: 'Nairobi Pulse', releaseDate: '2026-02-20', genres: [{ id: 18, name: 'Drama' }, { id: 53, name: 'Thriller' }], genreIds: [18, 53], originalLanguage: 'en', originCountry: ['KE'], rating: 8.1, voteCount: 180, popularity: 40 }),
  makeItem({ id: 503, type: 'movie', title: 'Starberry Parade', releaseDate: '2026-04-02', genres: [{ id: 16, name: 'Animation' }, { id: 10751, name: 'Family' }], genreIds: [16, 10751], originalLanguage: 'en', originCountry: ['US'], rating: 7.7, voteCount: 520, popularity: 95 }),
  makeItem({ id: 504, type: 'movie', title: 'Han River Frost', releaseDate: '2026-01-19', genres: [{ id: 53, name: 'Thriller' }, { id: 80, name: 'Crime' }], genreIds: [53, 80], originalLanguage: 'ko', originCountry: ['KR'], rating: 8.2, voteCount: 410, popularity: 72 })
];

function rankTop(profile: ReturnType<typeof buildTasteProfile>, items: ContentItem[], limit = 5): ContentItem[] {
  return [...items]
    .sort((a, b) => scoreContentItemForUser(b, profile) - scoreContentItemForUser(a, profile))
    .slice(0, limit);
}

console.log('\nULTRA+ Personalisation Engine V2 — Verification Suite\n');

test('1. Recombee remains strictly paused in client and server', () => {
  assert.strictEqual(RECOMBEE_PAUSED, true);
  assert.strictEqual(RECOMBEE_STATUS.paused, true);
  assert.strictEqual(RECOMBEE_STATUS.active, false);
  assert.strictEqual(SERVER_RECOMBEE_PAUSED, true);
});

// Build 4 fictional profiles
const profileA = buildTasteProfile({
  onboardingPreferences: {
    version: 2,
    genreIds: [878, 28, 80],
    preferredCountries: ['US'],
    preferredIndustries: ['hollywood'],
    preferredLanguages: ['en'],
    animationInterest: 'none',
    popularityPreference: 80
  } as OnboardingSeedPreferences,
  settings: DEFAULT_PERSONALIZATION_SETTINGS
});

const profileB = buildTasteProfile({
  onboardingPreferences: {
    version: 2,
    genreIds: [53, 9648, 16, 18],
    preferredCountries: ['KR', 'JP'],
    preferredIndustries: ['korean', 'japanese'],
    preferredLanguages: ['ko', 'ja'],
    includeAnime: true,
    animationInterest: 'heavy',
    popularityPreference: 45
  } as OnboardingSeedPreferences,
  settings: DEFAULT_PERSONALIZATION_SETTINGS
});

const profileC = buildTasteProfile({
  onboardingPreferences: {
    version: 2,
    genreIds: [18, 80, 9648],
    preferredCountries: ['NG', 'ZA', 'KE', 'GB'],
    preferredIndustries: ['nollywood', 'african', 'british'],
    preferredLanguages: ['en', 'yo'],
    animationInterest: 'none',
    popularityPreference: 35
  } as OnboardingSeedPreferences,
  settings: DEFAULT_PERSONALIZATION_SETTINGS
});

const profileD = buildTasteProfile({
  onboardingPreferences: {
    version: 2,
    genreIds: [16, 14, 10751, 12],
    preferredCountries: ['US', 'FR', 'GB'],
    preferredLanguages: ['en', 'fr'],
    animationInterest: 'heavy',
    popularityPreference: 55
  } as OnboardingSeedPreferences,
  settings: DEFAULT_PERSONALIZATION_SETTINGS
});

test('2. Four distinct profiles produce meaningfully different top rankings', () => {
  const topA = rankTop(profileA, CATALOG, 4).map((i) => i.title);
  const topB = rankTop(profileB, CATALOG, 4).map((i) => i.title);
  const topC = rankTop(profileC, CATALOG, 4).map((i) => i.title);
  const topD = rankTop(profileD, CATALOG, 4).map((i) => i.title);

  console.log(`      Profile A (Hollywood Sci-Fi/Action/Crime): ${topA.join(', ')}`);
  console.log(`      Profile B (Korean Thrillers / Anime):      ${topB.join(', ')}`);
  console.log(`      Profile C (Nigerian / African / British):  ${topC.join(', ')}`);
  console.log(`      Profile D (Animation / Fantasy / Family):  ${topD.join(', ')}`);

  assert.notStrictEqual(topA[0], topB[0]);
  assert.notStrictEqual(topB[0], topC[0]);
  assert.notStrictEqual(topC[0], topD[0]);
  assert.ok(topA.some((t) => ['Orbital Reckoning', 'Neon Precinct', 'Starlight Heist', 'Protocol Zero', 'Horizon 2026'].includes(t)));
  assert.ok(topB.some((t) => ['Seoul Shadow', 'Midnight Gangnam', 'Blade of Kyoto', 'Paper Lantern Sky', 'Shibuya Echoes'].includes(t)));
  assert.ok(topC.some((t) => ['Lagos Heat', 'Victoria Island Nights', 'Thames Inquiry', 'Cape Horizon', 'Nairobi Pulse', 'Manchester Cold Case'].includes(t)));
  assert.ok(topD.some((t) => ['Clockwork Meadow', 'Hollowbrook Tales', 'Dragonfly Keep', 'Ember Valley', 'Starberry Parade'].includes(t)));
});

test('3. Recommendation rails produce distinct categories without duplicate titles', () => {
  // Expand to a realistic 120-item multi-source pool mirroring live TMDB Home fetches
  const expandedPool: ContentItem[] = [];
  for (let batch = 0; batch < 5; batch++) {
    for (let idx = 0; idx < CATALOG.length; idx++) {
      const item = CATALOG[idx];
      expandedPool.push(
        makeItem({
          ...item,
          id: item.id + batch * 1000,
          tmdbId: item.id + batch * 1000,
          title: batch === 0 ? item.title : `${item.title} ${batch + 1}`,
          releaseDate: idx % 3 === 0 ? '2026-06-01' : item.releaseDate,
          voteCount: batch >= 3 ? 280 + idx * 12 : item.voteCount
        })
      );
    }
  }

  const rails = selectPersonalizedRails({
    tasteProfile: profileB,
    profileName: 'Profile B',
    continueItems: [],
    trendingItems: expandedPool,
    topRatedItems: expandedPool,
    genrePools: [],
    highRatedPicks: expandedPool,
    upcomingItems: [],
    animeItems: expandedPool.filter((i) => i.originalLanguage === 'ja'),
    westernAnimationItems: expandedPool.filter((i) => i.genreIds?.includes(16) && i.originalLanguage !== 'ja'),
    internationalItems: expandedPool.filter((i) => i.originCountry && !i.originCountry.includes('US')),
    newReleasesItems: expandedPool.filter((i) => i.releaseDate.startsWith('2026')),
    becauseAnchors: [
      { anchor: CATALOG[5], similarItems: [expandedPool[6], expandedPool[9], expandedPool[19], expandedPool[7]] }
    ]
  });

  assert.ok(rails.length >= 7, `Expected at least 7 distinct rails, got ${rails.length}`);
  const seen = new Set<string>();
  for (const rail of rails) {
    for (const item of rail.items) {
      const k = `${item.type}:${item.id}`;
      assert.strictEqual(seen.has(k), false, `Duplicate item ${k} found across rails (rail: ${rail.id})`);
      seen.add(k);
    }
  }
  console.log(`      Generated ${rails.length} distinct rails: ${rails.map((r) => `${r.railType}(${r.items.length})`).join(', ')}`);
});

test('4. New user with zero signals & skipped onboarding still gets graceful profile', () => {
  const cold = buildTasteProfile({ settings: DEFAULT_PERSONALIZATION_SETTINGS });
  const skipped = buildTasteProfile({
    onboardingPreferences: { skippedAt: new Date().toISOString() } as OnboardingSeedPreferences,
    settings: DEFAULT_PERSONALIZATION_SETTINGS
  });
  const coldRanked = rankTop(cold, CATALOG, 3);
  const skippedRanked = rankTop(skipped, CATALOG, 3);
  assert.strictEqual(coldRanked.length, 3);
  assert.strictEqual(skippedRanked.length, 3);
});

test('5. Changing preferences dynamically shifts rankings immediately', () => {
  const before = rankTop(profileA, CATALOG, 1)[0].id;
  const changed = buildTasteProfile({
    onboardingPreferences: {
      version: 2,
      genreIds: [16, 14, 10751],
      preferredCountries: ['FR'],
      animationInterest: 'heavy'
    } as OnboardingSeedPreferences
  });
  const after = rankTop(changed, CATALOG, 1)[0].id;
  assert.notStrictEqual(before, after);
});

test('6. Explicit dislike & not_interested suppress immediately; reversal restores', () => {
  const target = CATALOG[0];
  const baseScore = scoreContentItemForUser(target, profileA);

  const feedback: ExplicitFeedbackItem[] = [
    {
      id: `fb_${target.type}_${target.id}`,
      contentId: target.id,
      type: target.type,
      title: target.title,
      action: 'not_interested',
      genres: target.genreIds,
      originCountries: target.originCountry,
      originalLanguage: target.originalLanguage,
      updatedAt: new Date().toISOString()
    }
  ];

  const suppressedProfile = buildTasteProfile({
    onboardingPreferences: profileA.onboardingPreferences,
    explicitFeedback: feedback
  });
  const suppressedScore = scoreContentItemForUser(target, suppressedProfile);
  assert.ok(suppressedScore < baseScore - 30, `Expected strong suppression: base=${baseScore}, suppressed=${suppressedScore}`);

  // Reversal removes the feedback entry -> score returns cleanly to baseScore
  const restoredProfile = buildTasteProfile({
    onboardingPreferences: profileA.onboardingPreferences,
    explicitFeedback: []
  });
  const restoredScore = scoreContentItemForUser(target, restoredProfile);
  assert.strictEqual(restoredScore, baseScore);
});

test('7. Single abandoned movie is cautious and does not wipe out its entire genre', () => {
  const abandonedMovie = CATALOG[0]; // Sci-Fi + Action
  const siblingSciFi = CATALOG[3]; // Protocol Zero (Sci-Fi + Action)
  const baseSiblingScore = scoreContentItemForUser(siblingSciFi, profileA);

  const staleDate = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString();
  const baseAbandonedScore = scoreContentItemForUser(abandonedMovie, profileA);

  const afterOneAbandon = buildTasteProfile({
    onboardingPreferences: profileA.onboardingPreferences,
    progress: [
      {
        id: 'prog_1',
        contentId: abandonedMovie.id,
        tmdbId: abandonedMovie.id,
        type: abandonedMovie.type,
        title: abandonedMovie.title,
        posterPath: abandonedMovie.posterPath,
        positionSeconds: 1080,
        durationSeconds: 7200,
        percentage: 15,
        completed: false,
        lastWatchedAt: staleDate,
        updatedAt: staleDate,
        genres: abandonedMovie.genres
      } as any
    ]
  });

  const abandonedScoreAfter = scoreContentItemForUser(abandonedMovie, afterOneAbandon);
  const siblingScoreAfter = scoreContentItemForUser(siblingSciFi, afterOneAbandon);

  assert.ok(
    abandonedScoreAfter < baseAbandonedScore,
    `Expected abandoned title score to drop: before=${baseAbandonedScore}, after=${abandonedScoreAfter}`
  );
  assert.ok(
    Math.abs(baseSiblingScore - siblingScoreAfter) <= 5,
    `Single abandonment penalized genre too harshly: before=${baseSiblingScore}, after=${siblingScoreAfter}`
  );
});

test('8. Hidden-gems preference allows strong lesser-known title to outrank mega-blockbuster', () => {
  const blockbuster = CATALOG[0]; // Orbital Reckoning: Sci-Fi, rating 8.2, voteCount 12000
  const hiddenGem = CATALOG[4]; // Quiet Orbit: Sci-Fi, rating 8.5, voteCount 420

  const gemProfile = buildTasteProfile({
    onboardingPreferences: {
      version: 2,
      genreIds: [878],
      popularityPreference: 10
    } as OnboardingSeedPreferences
  });

  const gemScore = scoreContentItemForUser(hiddenGem, gemProfile);
  const blockScore = scoreContentItemForUser(blockbuster, gemProfile);
  assert.ok(gemScore > blockScore, `Expected hidden gem (${gemScore}) > blockbuster (${blockScore}) for niche viewer`);
});

test('9. Strict profile isolation (switching profiles leaves zero cross-profile leakage)', () => {
  const isolatedA = buildTasteProfile({
    onboardingPreferences: profileA.onboardingPreferences,
    notInterested: [
      { id: 'ni_1', contentId: 201, type: 'movie', title: 'Seoul Shadow', dismissedAt: new Date().toISOString(), genres: [53] }
    ]
  });
  const isolatedB = buildTasteProfile({
    onboardingPreferences: profileB.onboardingPreferences
  });

  assert.ok(isolatedA.notInterestedTitles.includes(201));
  assert.strictEqual(isolatedB.notInterestedTitles.includes(201), false);
});

test('10. Gemini fallback produces clean deterministic profile without AI/Gemini/FERO branding', () => {
  const fallback = buildDeterministicSynthesizedProfile({
    selectedGenres: [878, 53],
    preferredCountries: ['KR', 'JP'],
    contentStyles: ['Mind-Bending', 'Atmospheric'],
    popularityPreference: 25
  });
  assert.strictEqual(fallback.source, 'deterministic_fallback');
  assert.ok(fallback.summary.length > 10);
  assert.strictEqual(/gemini|fero|openai|\bai\b/i.test(fallback.summary), false);
  assert.ok(fallback.archetypes.length > 0);
});

test('11. Reranker allowlist rejects hallucinated IDs and bounds score deltas to -12..+18', () => {
  const hints = filterVerifiedRerankHints(
    ['movie:101', 'tv:203'],
    [
      { key: 'movie:101', delta: 99 }, // clamped to 18
      { key: 'tv:203', delta: -50 }, // clamped to -12
      { key: 'movie:999999', delta: 15 }, // HALLUCINATED -> MUST BE DROPPED
      { key: 'tv:fake', delta: 10 } // INVALID -> MUST BE DROPPED
    ]
  );
  assert.deepStrictEqual(hints, { 'movie:101': 18, 'tv:203': -12 });
});

test('12. User-facing recommendation reasons contain zero Gemini/FERO/AI jargon', () => {
  const reasons = buildRichRecommendationReasons(CATALOG[5], profileB, 92);
  assert.ok(reasons.length > 0);
  for (const reason of reasons) {
    assert.strictEqual(/gemini|fero|openai|\bai\b|algorithm|recombee/i.test(reason), false, `Forbidden jargon in: "${reason}"`);
  }
});

console.log(`\nResult: ${passed} tests passed${process.exitCode ? ' (with failures)' : ' — ALL GREEN'}\n`);
