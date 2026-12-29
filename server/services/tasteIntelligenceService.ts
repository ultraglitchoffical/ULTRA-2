// ULTRA+ Server-Side Taste Intelligence Service
// Uses Gemini via @google/genai Interactions API (store: false) strictly behind the scenes.
// Recombee remains PAUSED and is never imported or invoked here.
// Zero customer-facing AI/Gemini/FERO branding is ever emitted by this module.

import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import type { OnboardingSeedPreferences, SynthesizedTasteProfile } from '../../src/types/index';

export const RECOMBEE_PAUSED = true;

const PRIMARY_MODELS = ['gemini-3.5-flash-lite', 'gemini-helium'] as const;
const DEFAULT_TIMEOUT_MS = 12_000;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_CACHE_ENTRIES = 300;
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute
const RATE_LIMIT_MAX_CALLS = 18; // per scope per minute

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return geminiClient;
}

export function isGeminiAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

// ---------------------------------------------------------------------------
// Bounded TTL Cache & Sliding-Window Rate Limiter
// ---------------------------------------------------------------------------

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const synthesisCache = new Map<string, CacheEntry<SynthesizedTasteProfile>>();
const rerankCache = new Map<string, CacheEntry<Record<string, number>>>();
const rateLimitBuckets = new Map<string, number[]>();

function hashKey(payload: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24);
}

function readCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs = CACHE_TTL_MS): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function checkPersonalizationRateLimit(scopeKey: string, maxCalls = RATE_LIMIT_MAX_CALLS): boolean {
  const now = Date.now();
  const prev = rateLimitBuckets.get(scopeKey) || [];
  const active = prev.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (active.length >= maxCalls) {
    rateLimitBuckets.set(scopeKey, active);
    return false;
  }
  active.push(now);
  rateLimitBuckets.set(scopeKey, active);
  return true;
}

// ---------------------------------------------------------------------------
// Shared Gemini Interaction Runner (structured JSON, store: false)
// ---------------------------------------------------------------------------

export async function runStructuredGeminiInteraction<T = any>(params: {
  systemPrompt: string;
  inputText: string;
  responseSchema: Record<string, unknown>;
  timeoutMs?: number;
  models?: readonly string[];
}): Promise<T | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const models = params.models || PRIMARY_MODELS;
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  for (const model of models) {
    let timer: NodeJS.Timeout | undefined;
    try {
      const interaction = await Promise.race([
        client.interactions.create({
          model,
          input: params.inputText,
          system_instruction: params.systemPrompt,
          store: false,
          ...(model === 'gemini-3.5-flash-lite'
            ? { generation_config: { thinking_level: 'minimal' as const } }
            : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.responseSchema
          }
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            reject(new Error(`Timeout after ${timeoutMs}ms on ${model}`));
          }, timeoutMs);
        })
      ]);

      const raw = (interaction.output_text || '').trim();
      if (!raw) continue;
      const cleaned = raw.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '').trim();
      return JSON.parse(cleaned) as T;
    } catch {
      // Fall through cleanly to next model or deterministic fallback
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Deterministic Fallbacks (zero crashes, zero hallucinations)
// ---------------------------------------------------------------------------

const GENRE_ID_NAME_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10765: 'Sci-Fi & Fantasy',
  10768: 'War & Politics'
};

const COUNTRY_NAME_MAP: Record<string, string> = {
  US: 'Hollywood',
  GB: 'British',
  KR: 'Korean',
  JP: 'Japanese',
  NG: 'Nigerian',
  ZA: 'South African',
  GH: 'Ghanaian',
  KE: 'Kenyan',
  EG: 'Egyptian',
  IN: 'Indian',
  FR: 'French',
  ES: 'Spanish',
  DE: 'German',
  IT: 'Italian',
  SE: 'Nordic',
  NO: 'Norwegian',
  DK: 'Danish',
  CN: 'Chinese',
  HK: 'Hong Kong',
  MX: 'Mexican',
  BR: 'Brazilian'
};

const CROSS_COUNTRY_DEFAULTS: Record<string, Array<{ toCountry: string; sharedThemes: string[]; languageCode?: string }>> = {
  US: [
    { toCountry: 'KR', sharedThemes: ['tight thrillers', 'high-stakes drama'], languageCode: 'ko' },
    { toCountry: 'GB', sharedThemes: ['prestige drama', 'crime storytelling'], languageCode: 'en' }
  ],
  KR: [
    { toCountry: 'JP', sharedThemes: ['atmospheric mystery', 'character tension'], languageCode: 'ja' },
    { toCountry: 'FR', sharedThemes: ['bold genre cinema', 'visual style'], languageCode: 'fr' }
  ],
  JP: [
    { toCountry: 'KR', sharedThemes: ['emotional depth', 'stylish storytelling'], languageCode: 'ko' },
    { toCountry: 'FR', sharedThemes: ['animated artistry', 'contemplative pacing'], languageCode: 'fr' }
  ],
  NG: [
    { toCountry: 'GB', sharedThemes: ['diaspora drama', 'sharp dialogue'], languageCode: 'en' },
    { toCountry: 'ZA', sharedThemes: ['contemporary African cinema', 'vibrant ensemble stories'], languageCode: 'en' }
  ],
  GB: [
    { toCountry: 'IE', sharedThemes: ['wit & grounded drama'], languageCode: 'en' },
    { toCountry: 'SE', sharedThemes: ['slow-burn crime & mystery'], languageCode: 'sv' }
  ]
};

export function buildDeterministicSynthesizedProfile(input: {
  selectedGenres?: number[];
  selectedLanguages?: string[];
  preferredCountries?: string[];
  preferredIndustries?: string[];
  contentStyles?: string[];
  animationInterest?: 'none' | 'some' | 'heavy';
  popularityPreference?: number;
  selectedTitles?: string[];
  favoriteMoods?: string[];
}): SynthesizedTasteProfile {
  const genreIds = Array.isArray(input.selectedGenres) ? input.selectedGenres.slice(0, 8) : [];
  const genreNames = genreIds.map((id) => GENRE_ID_NAME_MAP[id]).filter(Boolean);
  const countries = Array.isArray(input.preferredCountries) ? input.preferredCountries.slice(0, 6) : [];
  const languages = Array.isArray(input.selectedLanguages) ? input.selectedLanguages.slice(0, 6) : [];
  const styles = Array.isArray(input.contentStyles) ? input.contentStyles.slice(0, 6) : [];
  const moods = Array.isArray(input.favoriteMoods) ? input.favoriteMoods.slice(0, 4) : [];
  const popularityBalance =
    typeof input.popularityPreference === 'number'
      ? Math.max(0, Math.min(100, Math.round(input.popularityPreference)))
      : 50;

  const archetypes: string[] = [];
  if (genreNames.includes('Sci-Fi') || genreNames.includes('Mystery') || genreNames.includes('Thriller')) {
    archetypes.push('High-Concept Explorer');
  }
  if (input.animationInterest === 'heavy' || genreIds.includes(16)) {
    archetypes.push('Animation Enthusiast');
  }
  if (countries.some((c) => c !== 'US') || languages.some((l) => l !== 'en')) {
    archetypes.push('Global Cinema Fan');
  }
  if (popularityBalance <= 35) {
    archetypes.push('Hidden Gem Hunter');
  } else if (popularityBalance >= 72) {
    archetypes.push('Crowd-Pleaser Seeker');
  }
  if (archetypes.length === 0) {
    archetypes.push('Versatile Story Lover');
  }

  const countryLabels = countries.map((c) => COUNTRY_NAME_MAP[c] || c).slice(0, 3);
  const summaryParts: string[] = [];
  if (genreNames.length > 0) summaryParts.push(genreNames.slice(0, 3).join(', '));
  if (countryLabels.length > 0) summaryParts.push(`${countryLabels.join(' & ')} stories`);
  if (styles.length > 0) summaryParts.push(styles.slice(0, 2).join(' & ').toLowerCase());

  const summary =
    summaryParts.length > 0
      ? `Tuned toward ${summaryParts.join(' with a taste for ')}.`
      : 'A balanced starting mix across films, series, and standout global stories.';

  const crossCountryBridges: SynthesizedTasteProfile['crossCountryBridges'] = [];
  const primaryCountry = countries[0] || (languages[0] === 'ko' ? 'KR' : languages[0] === 'ja' ? 'JP' : 'US');
  for (const bridge of CROSS_COUNTRY_DEFAULTS[primaryCountry] || CROSS_COUNTRY_DEFAULTS.US) {
    if (!countries.includes(bridge.toCountry) || crossCountryBridges.length < 2) {
      crossCountryBridges.push({
        fromCountry: primaryCountry,
        toCountry: bridge.toCountry,
        sharedThemes: bridge.sharedThemes,
        languageCode: bridge.languageCode
      });
    }
  }

  const discoveryAngles: string[] = [];
  if (popularityBalance <= 40) {
    discoveryAngles.push('Critically acclaimed independent picks');
  } else {
    discoveryAngles.push('Acclaimed international standouts');
  }
  if (genreNames.length > 0) {
    discoveryAngles.push(`Fresh takes on ${genreNames[0]}`);
  }
  if (input.animationInterest === 'heavy' || input.animationInterest === 'some') {
    discoveryAngles.push('Animated storytelling from around the world');
  }
  if (discoveryAngles.length < 2) {
    discoveryAngles.push('Under-the-radar festival favourites');
  }

  return {
    summary,
    archetypes: archetypes.slice(0, 3),
    relatedGenres: genreNames.slice(0, 5),
    thematicTraits: Array.from(new Set([...styles, ...moods])).slice(0, 5),
    pacingDescriptors: styles.slice(0, 3),
    crossCountryBridges: crossCountryBridges.slice(0, 3),
    discoveryAngles: discoveryAngles.slice(0, 4),
    recommendedTmdbFilters: {
      genreIds: genreIds.slice(0, 5),
      languages: languages.slice(0, 5),
      countries: countries.slice(0, 5),
      minRating: popularityBalance <= 35 ? 7.2 : 6.6,
      ...(popularityBalance <= 30 ? { maxVoteCount: 2500 } : {})
    },
    popularityBalance,
    synthesizedAt: new Date().toISOString(),
    source: 'deterministic_fallback'
  };
}

// ---------------------------------------------------------------------------
// JSON Schemas (lowercase types required by @google/genai Interactions API)
// ---------------------------------------------------------------------------

const SYNTHESIZED_PROFILE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    archetypes: { type: 'array', items: { type: 'string' } },
    relatedGenres: { type: 'array', items: { type: 'string' } },
    thematicTraits: { type: 'array', items: { type: 'string' } },
    pacingDescriptors: { type: 'array', items: { type: 'string' } },
    crossCountryBridges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fromCountry: { type: 'string' },
          toCountry: { type: 'string' },
          sharedThemes: { type: 'array', items: { type: 'string' } },
          languageCode: { type: 'string' }
        },
        required: ['fromCountry', 'toCountry', 'sharedThemes']
      }
    },
    discoveryAngles: { type: 'array', items: { type: 'string' } },
    recommendedTmdbFilters: {
      type: 'object',
      properties: {
        genreIds: { type: 'array', items: { type: 'integer' } },
        languages: { type: 'array', items: { type: 'string' } },
        countries: { type: 'array', items: { type: 'string' } },
        minRating: { type: 'number' },
        maxVoteCount: { type: 'integer' }
      },
      required: ['genreIds', 'languages', 'countries']
    },
    popularityBalance: { type: 'number' }
  },
  required: [
    'summary',
    'archetypes',
    'relatedGenres',
    'thematicTraits',
    'pacingDescriptors',
    'crossCountryBridges',
    'discoveryAngles',
    'recommendedTmdbFilters',
    'popularityBalance'
  ]
};

const RERANK_SCHEMA = {
  type: 'object',
  properties: {
    adjustments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          delta: { type: 'number' }
        },
        required: ['key', 'delta']
      }
    }
  },
  required: ['adjustments']
};

function sanitizeSynthesizedProfile(raw: any, fallback: SynthesizedTasteProfile): SynthesizedTasteProfile {
  const safeStrings = (arr: unknown, max: number, fb: string[]) =>
    Array.isArray(arr)
      ? arr
          .map((v) => String(v || '').trim())
          .filter((v) => v.length > 0 && v.length <= 80 && !/gemini|fero|openai|\bai\b|algorithm|neural|llm/i.test(v))
          .slice(0, max)
      : fb;

  const rawSummary = typeof raw?.summary === 'string' ? raw.summary.trim() : '';
  const summaryClean =
    rawSummary.length >= 12 &&
    rawSummary.length <= 220 &&
    !/gemini|fero|openai|\bai\b|algorithm|neural|llm/i.test(rawSummary)
      ? rawSummary
      : fallback.summary;

  const validBridges = Array.isArray(raw?.crossCountryBridges)
    ? raw.crossCountryBridges
        .filter((b: any) => b && typeof b.fromCountry === 'string' && typeof b.toCountry === 'string')
        .map((b: any) => ({
          fromCountry: b.fromCountry.trim().toUpperCase().slice(0, 2),
          toCountry: b.toCountry.trim().toUpperCase().slice(0, 2),
          sharedThemes: safeStrings(b.sharedThemes, 3, ['shared tone']),
          ...(typeof b.languageCode === 'string' ? { languageCode: b.languageCode.trim().toLowerCase().slice(0, 2) } : {})
        }))
        .slice(0, 3)
    : fallback.crossCountryBridges;

  const rawFilters = raw?.recommendedTmdbFilters || {};
  const genreIds = Array.isArray(rawFilters.genreIds)
    ? rawFilters.genreIds.map((n: any) => Number(n)).filter((n: number) => Number.isInteger(n) && n > 0 && n < 20000).slice(0, 6)
    : fallback.recommendedTmdbFilters.genreIds;
  const languages = Array.isArray(rawFilters.languages)
    ? rawFilters.languages.map((s: any) => String(s).trim().toLowerCase()).filter((s: string) => /^[a-z]{2}$/.test(s)).slice(0, 6)
    : fallback.recommendedTmdbFilters.languages;
  const countries = Array.isArray(rawFilters.countries)
    ? rawFilters.countries.map((s: any) => String(s).trim().toUpperCase()).filter((s: string) => /^[A-Z]{2}$/.test(s)).slice(0, 6)
    : fallback.recommendedTmdbFilters.countries;

  return {
    summary: summaryClean,
    archetypes: safeStrings(raw?.archetypes, 3, fallback.archetypes),
    relatedGenres: safeStrings(raw?.relatedGenres, 5, fallback.relatedGenres),
    thematicTraits: safeStrings(raw?.thematicTraits, 5, fallback.thematicTraits),
    pacingDescriptors: safeStrings(raw?.pacingDescriptors, 3, fallback.pacingDescriptors),
    crossCountryBridges: validBridges.length > 0 ? validBridges : fallback.crossCountryBridges,
    discoveryAngles: safeStrings(raw?.discoveryAngles, 4, fallback.discoveryAngles),
    recommendedTmdbFilters: {
      genreIds: genreIds.length > 0 ? genreIds : fallback.recommendedTmdbFilters.genreIds,
      languages: languages.length > 0 ? languages : fallback.recommendedTmdbFilters.languages,
      countries: countries.length > 0 ? countries : fallback.recommendedTmdbFilters.countries,
      minRating:
        typeof rawFilters.minRating === 'number'
          ? Math.max(5.5, Math.min(8.5, rawFilters.minRating))
          : fallback.recommendedTmdbFilters.minRating,
      ...(typeof rawFilters.maxVoteCount === 'number' && rawFilters.maxVoteCount > 100
        ? { maxVoteCount: Math.min(50000, Math.round(rawFilters.maxVoteCount)) }
        : fallback.recommendedTmdbFilters.maxVoteCount
          ? { maxVoteCount: fallback.recommendedTmdbFilters.maxVoteCount }
          : {})
    },
    popularityBalance:
      typeof raw?.popularityBalance === 'number'
        ? Math.max(0, Math.min(100, Math.round(raw.popularityBalance)))
        : fallback.popularityBalance,
    synthesizedAt: new Date().toISOString(),
    source: 'gemini'
  };
}

// ---------------------------------------------------------------------------
// Public Intelligence Methods
// ---------------------------------------------------------------------------

export async function synthesizeOnboardingProfile(
  scopeKey: string,
  prefs: Partial<OnboardingSeedPreferences> & {
    selectedTitleNames?: string[];
    selectedGenres?: number[];
    selectedLanguages?: string[];
    favoriteMoods?: string[];
  }
): Promise<SynthesizedTasteProfile> {
  const sanitizedInput = {
    selectedGenres: Array.isArray(prefs.genreIds)
      ? prefs.genreIds.slice(0, 12)
      : Array.isArray(prefs.selectedGenres)
        ? prefs.selectedGenres.slice(0, 12)
        : [],
    selectedLanguages: Array.isArray(prefs.preferredLanguages)
      ? prefs.preferredLanguages.slice(0, 10)
      : Array.isArray(prefs.selectedLanguages)
        ? prefs.selectedLanguages.slice(0, 10)
        : [],
    preferredCountries: Array.isArray(prefs.preferredCountries) ? prefs.preferredCountries.slice(0, 10) : [],
    preferredIndustries: Array.isArray(prefs.preferredIndustries) ? prefs.preferredIndustries.slice(0, 10) : [],
    contentStyles: Array.isArray(prefs.contentStyles) ? prefs.contentStyles.slice(0, 10) : [],
    animationInterest: prefs.animationInterest,
    popularityPreference: typeof prefs.popularityPreference === 'number' ? prefs.popularityPreference : 50,
    favoriteMoods: Array.isArray(prefs.contentInterests)
      ? prefs.contentInterests.slice(0, 8)
      : Array.isArray(prefs.favoriteMoods)
        ? prefs.favoriteMoods.slice(0, 8)
        : [],
    selectedTitles: Array.isArray(prefs.selectedTitleNames) ? prefs.selectedTitleNames.slice(0, 20) : []
  };

  const fallback = buildDeterministicSynthesizedProfile(sanitizedInput);
  const cacheKey = `onb:${scopeKey}:${hashKey(sanitizedInput)}`;
  const cached = readCache(synthesisCache, cacheKey);
  if (cached) return cached;

  if (!isGeminiAvailable() || !checkPersonalizationRateLimit(scopeKey)) {
    return fallback;
  }

  const systemPrompt = [
    'You build concise, structured entertainment taste profiles from viewer onboarding choices.',
    'Do NOT invent or name specific movie or TV titles.',
    'NEVER mention Gemini, FERO, AI, algorithms, or models in any text field.',
    'Write the summary in natural, warm editorial English (one sentence under 180 chars) describing what stories fit this viewer.',
    'Suggest realistic cross-country cinema bridges using ISO 3166-1 alpha-2 country codes (e.g. US, GB, KR, JP, NG, FR, ES, ZA, IN, SE) and ISO 639-1 language codes.',
    'Respect popularityPreference (0 = hidden gems / niche, 100 = mainstream hits).'
  ].join('\n');

  const inputText = `Viewer onboarding choices:\n${JSON.stringify(sanitizedInput, null, 2)}`;

  const raw = await runStructuredGeminiInteraction({
    systemPrompt,
    inputText,
    responseSchema: SYNTHESIZED_PROFILE_SCHEMA,
    timeoutMs: 10_000
  });

  if (!raw) return fallback;

  const result = sanitizeSynthesizedProfile(raw, fallback);
  writeCache(synthesisCache, cacheKey, result);
  return result;
}

export async function synthesizeTasteInsights(
  scopeKey: string,
  summary: {
    topGenres?: Array<{ name: string; score: number }>;
    topCountries?: Array<{ code: string; label: string; weight: number }>;
    topLanguages?: string[];
    contentStyles?: string[];
    favoriteTitles?: string[];
    recentCompletedTitles?: string[];
    dislikedTitles?: string[];
    moreLikeThisTitles?: string[];
    lessLikeThisTitles?: string[];
    animationInterest?: 'none' | 'some' | 'heavy';
    popularityPreference?: number;
  }
): Promise<SynthesizedTasteProfile> {
  const safeSummary = {
    topGenres: (summary.topGenres || []).slice(0, 8),
    topCountries: (summary.topCountries || []).slice(0, 6),
    topLanguages: (summary.topLanguages || []).slice(0, 6),
    contentStyles: (summary.contentStyles || []).slice(0, 8),
    favoriteTitles: (summary.favoriteTitles || []).slice(0, 10),
    recentCompletedTitles: (summary.recentCompletedTitles || []).slice(0, 10),
    dislikedTitles: (summary.dislikedTitles || []).slice(0, 8),
    moreLikeThisTitles: (summary.moreLikeThisTitles || []).slice(0, 8),
    lessLikeThisTitles: (summary.lessLikeThisTitles || []).slice(0, 8),
    animationInterest: summary.animationInterest,
    popularityPreference: typeof summary.popularityPreference === 'number' ? summary.popularityPreference : 50
  };

  const reverseGenreMap = new Map<string, number>();
  for (const [idStr, name] of Object.entries(GENRE_ID_NAME_MAP)) {
    reverseGenreMap.set(name.toLowerCase(), Number(idStr));
  }
  const fallbackGenreIds = safeSummary.topGenres
    .map((g) => reverseGenreMap.get(g.name.toLowerCase()))
    .filter((id): id is number => typeof id === 'number');

  const fallback = buildDeterministicSynthesizedProfile({
    selectedGenres: fallbackGenreIds,
    selectedLanguages: safeSummary.topLanguages,
    preferredCountries: safeSummary.topCountries.map((c) => c.code),
    contentStyles: safeSummary.contentStyles,
    animationInterest: safeSummary.animationInterest,
    popularityPreference: safeSummary.popularityPreference,
    selectedTitles: safeSummary.favoriteTitles
  });

  const cacheKey = `ins:${scopeKey}:${hashKey(safeSummary)}`;
  const cached = readCache(synthesisCache, cacheKey);
  if (cached) return cached;

  if (!isGeminiAvailable() || !checkPersonalizationRateLimit(scopeKey)) {
    return fallback;
  }

  const systemPrompt = [
    'Analyze this viewer profile and distill nuanced themes, pacing preferences, archetypes, and cross-country discovery bridges.',
    'Do NOT invent or recommend movie/TV titles.',
    'NEVER mention Gemini, FERO, AI, algorithms, or models.',
    'Keep summary warm, concise (under 180 chars), and grounded strictly in the provided signals.',
    'Treat dislikedTitles and lessLikeThisTitles as negative signals to steer away from.'
  ].join('\n');

  const raw = await runStructuredGeminiInteraction({
    systemPrompt,
    inputText: `Viewer taste snapshot:\n${JSON.stringify(safeSummary, null, 2)}`,
    responseSchema: SYNTHESIZED_PROFILE_SCHEMA,
    timeoutMs: 10_000
  });

  if (!raw) return fallback;

  const result = sanitizeSynthesizedProfile(raw, fallback);
  writeCache(synthesisCache, cacheKey, result);
  return result;
}

export interface RerankCandidateSummary {
  key: string; // e.g. "movie:123" or "tv:456"
  title: string;
  type: 'movie' | 'tv';
  genres: string[];
  year?: number;
  language?: string;
  countries?: string[];
  rating?: number;
  voteCount?: number;
}

/**
 * Re-ranks a verified candidate slice with bounded score adjustments (-12..+18).
 * Strictly rejects any key not present in the input `candidates` allowlist.
 * Never makes per-movie LLM calls; results are cached by scope + taste + candidate hash.
 */
export async function rerankVerifiedCandidates(
  scopeKey: string,
  candidates: RerankCandidateSummary[],
  tasteSummary: {
    summary?: string;
    topGenres?: string[];
    preferredCountries?: string[];
    preferredLanguages?: string[];
    contentStyles?: string[];
    moreLikeThisTitles?: string[];
    lessLikeThisTitles?: string[];
    popularityPreference?: number;
  }
): Promise<Record<string, number>> {
  if (!Array.isArray(candidates) || candidates.length === 0) return {};

  const safeCandidates = candidates
    .slice(0, 40)
    .filter((c) => c && typeof c.key === 'string' && /^(movie|tv):\d+$/.test(c.key))
    .map((c) => ({
      key: c.key,
      title: String(c.title || '').slice(0, 80),
      type: c.type,
      genres: Array.isArray(c.genres) ? c.genres.slice(0, 4).map((g) => String(g).slice(0, 30)) : [],
      year: c.year,
      language: c.language ? String(c.language).slice(0, 2) : undefined,
      countries: Array.isArray(c.countries) ? c.countries.slice(0, 3).map((x) => String(x).slice(0, 2)) : undefined,
      rating: typeof c.rating === 'number' ? Number(c.rating.toFixed(1)) : undefined,
      voteCount: typeof c.voteCount === 'number' ? Math.round(c.voteCount) : undefined
    }));

  if (safeCandidates.length === 0) return {};

  const allowedKeys = new Set(safeCandidates.map((c) => c.key));
  const cacheKey = `rr:${scopeKey}:${hashKey({ tasteSummary, keys: safeCandidates.map((c) => c.key) })}`;
  const cached = readCache(rerankCache, cacheKey);
  if (cached) return cached;

  if (!isGeminiAvailable() || !checkPersonalizationRateLimit(scopeKey)) {
    return {};
  }

  const systemPrompt = [
    'Score candidate titles for subtle re-ranking based on viewer taste nuances.',
    'ONLY return keys that appear verbatim in the provided candidates list.',
    'Each delta must be between -12 (poor thematic/tonal fit) and +18 (exceptional nuanced fit).',
    'Prefer diversity across countries/tones when appropriate and respect popularityPreference (0 = hidden gems, 100 = mainstream hits).',
    'Omit titles that deserve 0 adjustment.'
  ].join('\n');

  const inputText = JSON.stringify(
    {
      viewerTaste: tasteSummary,
      candidates: safeCandidates
    },
    null,
    2
  );

  const raw = await runStructuredGeminiInteraction<{ adjustments?: Array<{ key: string; delta: number }> }>({
    systemPrompt,
    inputText,
    responseSchema: RERANK_SCHEMA,
    timeoutMs: 10_000
  });

  if (!raw || !Array.isArray(raw.adjustments)) {
    return {};
  }

  const verifiedHints: Record<string, number> = {};
  for (const adj of raw.adjustments) {
    if (!adj || typeof adj.key !== 'string') continue;
    // Strict allowlist — drop any hallucinated IDs
    if (!allowedKeys.has(adj.key)) continue;
    const numeric = Number(adj.delta);
    if (!Number.isFinite(numeric)) continue;
    const clamped = Math.max(-12, Math.min(18, Math.round(numeric)));
    if (clamped !== 0) {
      verifiedHints[adj.key] = clamped;
    }
  }

  writeCache(rerankCache, cacheKey, verifiedHints);
  return verifiedHints;
}

/**
 * Pure helper exposed for unit tests to verify allowlist filtering on rerank output.
 */
export function filterVerifiedRerankHints(
  allowedKeys: string[],
  rawAdjustments: Array<{ key: string; delta: number }>
): Record<string, number> {
  const allowSet = new Set(allowedKeys);
  const out: Record<string, number> = {};
  for (const adj of rawAdjustments) {
    if (!adj || typeof adj.key !== 'string' || !allowSet.has(adj.key)) continue;
    const num = Number(adj.delta);
    if (!Number.isFinite(num)) continue;
    const clamped = Math.max(-12, Math.min(18, Math.round(num)));
    if (clamped !== 0) out[adj.key] = clamped;
  }
  return out;
}
