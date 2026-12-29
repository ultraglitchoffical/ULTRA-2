// ULTRA+ Personalisation 2.0 Helpers
// Multi-timescale decay, anime/live-action/Western animation taxonomy, language mapping,
// multi-interest cluster discovery, MMR diversity reranking, and rich match rationale generation.

import {
  ContentItem,
  Genre,
  InterestCluster,
  TasteProfile,
  UnifiedFormatBreakdown,
  WeightedLanguageAffinity
} from '../../types/index';
import { animeDetectionService } from '../anime/animeDetectionService';

export const TMDB_GENRE_NAMES: Record<number, string> = {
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
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action & Adventure',
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi & Fantasy',
  10766: 'Soap',
  10767: 'Talk',
  10768: 'War & Politics'
};

// Explicit architectural gate: Recombee remains paused during the ULTRA+ Personalisation v2 transition.
export const RECOMBEE_STATUS = {
  paused: true,
  active: false,
  reason: 'Temporarily paused — ULTRA+ uses the hybrid local ranking + server-cached intelligence engine.'
} as const;

export const RECOMBEE_PAUSED = true;

export const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  ja: 'Japanese',
  ko: 'Korean',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  hi: 'Hindi',
  zh: 'Chinese',
  cn: 'Cantonese',
  th: 'Thai',
  tr: 'Turkish',
  sv: 'Swedish',
  da: 'Danish',
  no: 'Norwegian',
  pl: 'Polish',
  ru: 'Russian',
  yo: 'Yoruba',
  ig: 'Igbo',
  ha: 'Hausa',
  sw: 'Swahili',
  zu: 'Zulu',
  ar: 'Arabic',
  ta: 'Tamil',
  te: 'Telugu'
};

export const COUNTRY_LABELS: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  IE: 'Ireland',
  KR: 'South Korea',
  JP: 'Japan',
  IN: 'India',
  NG: 'Nigeria',
  ZA: 'South Africa',
  GH: 'Ghana',
  KE: 'Kenya',
  EG: 'Egypt',
  FR: 'France',
  DE: 'Germany',
  ES: 'Spain',
  IT: 'Italy',
  SE: 'Sweden',
  DK: 'Denmark',
  NO: 'Norway',
  CN: 'China',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  TH: 'Thailand',
  TR: 'Turkey',
  BR: 'Brazil',
  MX: 'Mexico',
  AR: 'Argentina',
  PL: 'Poland',
  BE: 'Belgium',
  NL: 'Netherlands'
};

export interface FilmIndustryPreset {
  id: string;
  label: string;
  regionLabel: string;
  countries: string[];
  languages: string[];
}

export const FILM_INDUSTRY_PRESETS: FilmIndustryPreset[] = [
  { id: 'hollywood', label: 'Hollywood / US', regionLabel: 'North America', countries: ['US'], languages: ['en'] },
  { id: 'british', label: 'British TV & Film', regionLabel: 'United Kingdom', countries: ['GB'], languages: ['en'] },
  { id: 'korean', label: 'Korean Cinema & K-Drama', regionLabel: 'South Korea', countries: ['KR'], languages: ['ko'] },
  { id: 'japanese', label: 'Japanese Film & Anime', regionLabel: 'Japan', countries: ['JP'], languages: ['ja'] },
  { id: 'nollywood', label: 'Nollywood / Nigerian', regionLabel: 'Nigeria', countries: ['NG'], languages: ['en', 'yo', 'ig', 'ha'] },
  { id: 'african', label: 'African Cinema', regionLabel: 'Africa', countries: ['NG', 'ZA', 'GH', 'KE', 'EG'], languages: ['en', 'sw', 'zu', 'ar'] },
  { id: 'indian', label: 'Indian / Bollywood', regionLabel: 'India', countries: ['IN'], languages: ['hi', 'ta', 'te'] },
  { id: 'european', label: 'European Arthouse', regionLabel: 'Europe', countries: ['FR', 'DE', 'IT', 'ES'], languages: ['fr', 'de', 'it', 'es'] },
  { id: 'nordic', label: 'Nordic Noir', regionLabel: 'Scandinavia', countries: ['SE', 'DK', 'NO'], languages: ['sv', 'da', 'no'] },
  { id: 'east_asian', label: 'Chinese & Hong Kong', regionLabel: 'East Asia', countries: ['CN', 'HK', 'TW'], languages: ['zh', 'cn'] },
  { id: 'latin_american', label: 'Latin American', regionLabel: 'Americas', countries: ['MX', 'BR', 'AR'], languages: ['es', 'pt'] }
];

export const CONTENT_STYLE_OPTIONS = [
  'Slow-Burn',
  'Fast-Paced',
  'Cerebral & Thoughtful',
  'Gritty & Grounded',
  'Dark & Atmospheric',
  'Feel-Good & Warm',
  'Epic Scale',
  'Intimate Character Study',
  'Witty & Satirical',
  'Visually Striking',
  'Edge-of-Your-Seat',
  'Cozy & Comforting'
] as const;

export const AFRICAN_COUNTRY_CODES = new Set(['NG', 'ZA', 'GH', 'KE', 'EG', 'SN', 'MA', 'DZ', 'ET', 'TZ', 'UG', 'CM']);

export type FormatBucket =
  | 'anime_movie'
  | 'anime_series'
  | 'western_animation'
  | 'live_action_movie'
  | 'live_action_tv';

export function extractCountryCodes(item: {
  originCountry?: string[];
  productionCountries?: Array<{ iso_3166_1?: string; name?: string } | string>;
  originalLanguage?: string;
}): string[] {
  const codes = new Set<string>();
  if (Array.isArray(item.originCountry)) {
    for (const c of item.originCountry) {
      const code = String(c || '').trim().toUpperCase();
      if (code.length === 2) codes.add(code);
    }
  }
  if (Array.isArray(item.productionCountries)) {
    for (const c of item.productionCountries) {
      const raw = typeof c === 'string' ? c : c?.iso_3166_1;
      const code = String(raw || '').trim().toUpperCase();
      if (code.length === 2) codes.add(code);
    }
  }
  // Soft fallback from original language ONLY when production country metadata is completely missing
  if (codes.size === 0 && item.originalLanguage) {
    const lang = item.originalLanguage.toLowerCase();
    const langFallbackMap: Record<string, string> = {
      ko: 'KR',
      ja: 'JP',
      hi: 'IN',
      ta: 'IN',
      te: 'IN',
      yo: 'NG',
      ig: 'NG',
      ha: 'NG',
      fr: 'FR',
      de: 'DE',
      es: 'ES',
      it: 'IT',
      sv: 'SE',
      da: 'DK',
      no: 'NO',
      th: 'TH',
      tr: 'TR',
      zh: 'CN',
      cn: 'HK'
    };
    if (langFallbackMap[lang]) codes.add(langFallbackMap[lang]);
  }
  return Array.from(codes);
}

export function isInternationalItem(item: {
  originCountry?: string[];
  productionCountries?: Array<{ iso_3166_1?: string; name?: string } | string>;
  originalLanguage?: string;
}): boolean {
  const countries = extractCountryCodes(item);
  if (countries.length > 0) {
    return countries.some((c) => c !== 'US');
  }
  return Boolean(item.originalLanguage && item.originalLanguage.toLowerCase() !== 'en');
}

export function computeCountryAffinities(
  counts: Map<string, { weight: number; count: number }>
): Array<{ code: string; label: string; weight: number; count: number }> {
  const entries = Array.from(counts.entries()).filter(([, v]) => v.weight > 0);
  if (entries.length === 0) return [];
  const maxWeight = Math.max(...entries.map(([, v]) => v.weight), 1);
  return entries
    .map(([code, val]) => ({
      code,
      label: COUNTRY_LABELS[code] || code,
      weight: Math.min(100, Math.round((val.weight / maxWeight) * 100)),
      count: val.count
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 10);
}

/**
 * Adjusts ranking based on user's popular-vs-niche balance (0 = hidden gems, 100 = mainstream hits).
 */
export function computePopularityBalanceBonus(
  voteCount: number | undefined,
  rating: number | undefined,
  popularityPreference = 55
): number {
  const votes = Math.max(0, Number(voteCount) || 0);
  const score = Number(rating) || 6.5;
  // Normalize balance: -1 (pure niche/hidden gems) .. 0 (balanced) .. +1 (mainstream hits)
  const balance = (Math.min(100, Math.max(0, popularityPreference)) - 50) / 50;

  if (balance < -0.1) {
    // Niche leaning: lift strong lesser-known titles (80–3500 votes, rating >= 7.1) over mega blockbusters
    const nicheStrength = Math.abs(balance);
    if (votes >= 40 && votes <= 2800 && score >= 7.0) {
      return 14 * nicheStrength + Math.max(0, (score - 7.0) * 3.5);
    }
    if (votes > 15000) {
      return -5 * nicheStrength;
    }
  } else if (balance > 0.15) {
    // Mainstream leaning: modest lift for high-consensus widely watched hits
    if (votes >= 5000 && score >= 6.8) {
      return 7 * balance;
    }
  }
  return 0;
}

export function resolveGenreList(item: { genres?: Genre[]; genreIds?: number[]; genre_ids?: number[] }): Genre[] {
  if (Array.isArray(item.genres) && item.genres.length > 0) {
    return item.genres
      .filter((g) => g && (g.id || g.name))
      .map((g) => ({
        id: g.id,
        name: g.name || TMDB_GENRE_NAMES[g.id] || `Genre ${g.id}`
      }));
  }
  const ids = Array.isArray(item.genreIds)
    ? item.genreIds
    : Array.isArray(item.genre_ids)
    ? item.genre_ids
    : [];
  return ids.map((id) => ({
    id,
    name: TMDB_GENRE_NAMES[id] || `Genre ${id}`
  }));
}

export function extractGenreIds(item: { genres?: Genre[]; genreIds?: number[]; genre_ids?: number[] }): number[] {
  const ids = new Set<number>();
  if (Array.isArray(item.genres)) {
    for (const g of item.genres) {
      if (g && typeof g.id === 'number') ids.add(g.id);
    }
  }
  if (Array.isArray(item.genreIds)) {
    for (const id of item.genreIds) {
      if (typeof id === 'number') ids.add(id);
    }
  }
  if (Array.isArray(item.genre_ids)) {
    for (const id of item.genre_ids) {
      if (typeof id === 'number') ids.add(id);
    }
  }
  return Array.from(ids);
}

/**
 * Classifies a ContentItem or lightweight record into one of 5 unified entertainment format buckets
 * using ULTRA+'s anime detection engine (Japanese animation vs Western animation vs live-action).
 */
export function classifyContentFormatBucket(item: {
  id?: number;
  tmdbId?: number;
  type: 'movie' | 'tv';
  title?: string;
  originalTitle?: string;
  originalLanguage?: string;
  originCountry?: string[];
  productionCountries?: Array<{ iso_3166_1?: string; name?: string } | string>;
  productionCompanies?: Array<{ id?: number; name?: string; originCountry?: string } | string>;
  genres?: Genre[];
  genreIds?: number[];
  keywords?: string[];
}): { bucket: FormatBucket; isAnime: boolean; isConfirmedAnime: boolean; isAnimation: boolean } {
  const genreIds = extractGenreIds(item);
  const isAnimation = genreIds.includes(16);
  const id = item.tmdbId || item.id || 0;

  let isConfirmedAnime = false;
  if (id > 0) {
    const detection = item.originCountry || item.productionCountries || item.productionCompanies || item.keywords
      ? animeDetectionService.detectFromItem({
          id,
          tmdbId: id,
          type: item.type,
          title: item.title,
          originalTitle: item.originalTitle,
          originalLanguage: item.originalLanguage,
          genres: item.genres,
          genreIds,
          originCountry: item.originCountry,
          productionCountries: item.productionCountries,
          productionCompanies: item.productionCompanies,
          keywords: item.keywords
        })
      : animeDetectionService.detectLightweight({
          tmdbId: id,
          type: item.type,
          title: item.title,
          originalLanguage: item.originalLanguage,
          genreIds,
          originCountry: item.originCountry
        });

    isConfirmedAnime = detection.classification === 'anime';
  } else if (
    isAnimation &&
    (item.originalLanguage?.toLowerCase() === 'ja' || item.originCountry?.includes('JP'))
  ) {
    isConfirmedAnime = true;
  }

  if (isConfirmedAnime) {
    return {
      bucket: item.type === 'movie' ? 'anime_movie' : 'anime_series',
      isAnime: true,
      isConfirmedAnime: true,
      isAnimation: true
    };
  }

  if (isAnimation) {
    return {
      bucket: 'western_animation',
      isAnime: false,
      isConfirmedAnime: false,
      isAnimation: true
    };
  }

  return {
    bucket: item.type === 'movie' ? 'live_action_movie' : 'live_action_tv',
    isAnime: false,
    isConfirmedAnime: false,
    isAnimation: false
  };
}

/**
 * Multi-timescale decay:
 * - shortTerm (<= 7d): recent mood spike
 * - mediumTerm (<= 30d): current viewing arc
 * - longTerm (> 30d): enduring baseline taste
 */
export function computeMultiTimescaleDecay(
  isoDate: string | undefined,
  decaySetting = 0.7
): { shortTerm: number; mediumTerm: number; longTerm: number; blended: number } {
  if (!isoDate) {
    return { shortTerm: 0.2, mediumTerm: 0.4, longTerm: 0.6, blended: 0.5 };
  }
  const ts = new Date(isoDate).getTime();
  if (isNaN(ts)) {
    return { shortTerm: 0.2, mediumTerm: 0.4, longTerm: 0.6, blended: 0.5 };
  }
  const days = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
  const clampedDecay = Math.min(1, Math.max(0.1, decaySetting));

  const shortTerm = Math.exp(-days / 7);
  const mediumTerm = Math.exp(-days / 30);
  const longTerm = Math.max(0.25, Math.exp(-days / 180));

  const blended =
    days <= 7
      ? 1.0
      : days <= 30
      ? 0.72 * clampedDecay + 0.28
      : days <= 90
      ? 0.48 * clampedDecay + 0.28
      : 0.26 * clampedDecay + 0.24;

  return { shortTerm, mediumTerm, longTerm, blended };
}

export function computeLanguageAffinities(
  counts: Map<string, { weight: number; count: number }>
): WeightedLanguageAffinity[] {
  const entries = Array.from(counts.entries()).filter(([, v]) => v.weight > 0);
  if (entries.length === 0) {
    return [{ language: 'en', label: 'English', weight: 100, count: 0 }];
  }
  const maxWeight = Math.max(...entries.map(([, v]) => v.weight), 1);
  return entries
    .map(([language, val]) => ({
      language,
      label: LANGUAGE_LABELS[language] || language.toUpperCase(),
      weight: Math.min(100, Math.round((val.weight / maxWeight) * 100)),
      count: val.count
    }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 6);
}

/**
 * Derive 2-4 distinct Interest Clusters so eclectic viewers (e.g., fans of both
 * dark Sci-Fi thrillers and cozy Ghibli/shonen anime) keep separate coherent taste pockets.
 */
export function deriveInterestClusters(params: {
  observations: Array<{
    id: number;
    title: string;
    type: 'movie' | 'tv';
    bucket: FormatBucket;
    genreIds: number[];
    language?: string;
    recentWeight: number;
    longTermWeight: number;
  }>;
  favoriteGenreIds: number[];
}): InterestCluster[] {
  const { observations, favoriteGenreIds } = params;
  if (observations.length === 0) {
    if (favoriteGenreIds.length === 0) return [];
    const primaryName = TMDB_GENRE_NAMES[favoriteGenreIds[0]] || 'Curated';
    return [
      {
        id: `cluster_seed_${favoriteGenreIds[0]}`,
        label: `${primaryName} Spotlight`,
        genreIds: favoriteGenreIds.slice(0, 3),
        subgenres: favoriteGenreIds.slice(0, 2).map((id) => TMDB_GENRE_NAMES[id] || '').filter(Boolean),
        languages: ['en'],
        formatFocus: 'mixed',
        weight: 100,
        recentScore: 10,
        longTermScore: 10,
        anchorTitles: []
      }
    ];
  }

  interface BucketGroup {
    id: string;
    label: string;
    genreCounts: Map<number, number>;
    languageCounts: Map<string, number>;
    formatFocus: InterestCluster['formatFocus'];
    recentScore: number;
    longTermScore: number;
    titles: string[];
  }

  const groups = new Map<string, BucketGroup>();

  const pickClusterArchetype = (obs: (typeof observations)[number]): { key: string; label: string; focus: InterestCluster['formatFocus'] } => {
    const gSet = new Set(obs.genreIds);
    if (obs.bucket === 'anime_movie' || obs.bucket === 'anime_series') {
      const hasActionOrFantasy = gSet.has(28) || gSet.has(10759) || gSet.has(14) || gSet.has(878) || gSet.has(10765);
      return hasActionOrFantasy
        ? { key: 'anime_epic', label: 'Anime Action & Fantasy', focus: 'anime' }
        : { key: 'anime_drama', label: 'Character-Driven Anime', focus: 'anime' };
    }
    if (gSet.has(878) || gSet.has(10765) || gSet.has(14)) {
      return { key: 'scifi_speculative', label: 'Sci-Fi & Speculative Worlds', focus: 'mixed' };
    }
    if (gSet.has(53) || gSet.has(80) || gSet.has(9648) || gSet.has(27)) {
      return { key: 'thriller_noir', label: 'Dark Thrillers & Mystery', focus: 'mixed' };
    }
    if (gSet.has(28) || gSet.has(12) || gSet.has(10759) || gSet.has(10752)) {
      return { key: 'action_blockbuster', label: 'High-Stakes Action & Adventure', focus: 'mixed' };
    }
    if (gSet.has(35) || gSet.has(10749) || gSet.has(10751)) {
      return { key: 'comedy_warmth', label: 'Comedy, Romance & Feel-Good', focus: 'mixed' };
    }
    if (gSet.has(18) || gSet.has(36) || gSet.has(99)) {
      return { key: 'prestige_drama', label: 'Prestige Drama & True Stories', focus: 'mixed' };
    }
    return {
      key: `format_${obs.type}`,
      label: obs.type === 'tv' ? 'Binge-Worthy Series' : 'Feature Cinema',
      focus: obs.type
    };
  };

  for (const obs of observations) {
    const arch = pickClusterArchetype(obs);
    let grp = groups.get(arch.key);
    if (!grp) {
      grp = {
        id: `cluster_${arch.key}`,
        label: arch.label,
        genreCounts: new Map(),
        languageCounts: new Map(),
        formatFocus: arch.focus,
        recentScore: 0,
        longTermScore: 0,
        titles: []
      };
      groups.set(arch.key, grp);
    }
    grp.recentScore += obs.recentWeight;
    grp.longTermScore += obs.longTermWeight;
    for (const gid of obs.genreIds) {
      grp.genreCounts.set(gid, (grp.genreCounts.get(gid) || 0) + Math.max(obs.recentWeight, obs.longTermWeight));
    }
    if (obs.language) {
      grp.languageCounts.set(obs.language, (grp.languageCounts.get(obs.language) || 0) + 1);
    }
    if (obs.title && grp.titles.length < 3 && !grp.titles.includes(obs.title)) {
      grp.titles.push(obs.title);
    }
  }

  const rawList = Array.from(groups.values())
    .map((g) => ({
      group: g,
      total: g.recentScore * 0.65 + g.longTermScore * 0.55
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 4);

  const totalEnergy = rawList.reduce((acc, x) => acc + x.total, 0) || 1;

  return rawList.map(({ group, total }) => {
    const topGenres = Array.from(group.genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id]) => id);

    const topLangs = Array.from(group.languageCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([lang]) => lang);

    return {
      id: group.id,
      label: group.label,
      genreIds: topGenres,
      subgenres: topGenres.map((id) => TMDB_GENRE_NAMES[id] || '').filter(Boolean).slice(0, 3),
      languages: topLangs.length > 0 ? topLangs : ['en'],
      formatFocus: group.formatFocus,
      weight: Math.max(8, Math.round((total / totalEnergy) * 100)),
      recentScore: Math.round(group.recentScore * 10) / 10,
      longTermScore: Math.round(group.longTermScore * 10) / 10,
      anchorTitles: group.titles,
      isShortTermMood: group.recentScore > group.longTermScore * 0.85
    };
  });
}

/**
 * Maximal Marginal Relevance (MMR) Diversity Reranker
 * Balances pure relevance score against genre, format/anime, era, and franchise diversity
 * so rows feel curated like Netflix rather than 10 near-identical clones in a row.
 */
export function rerankWithDiversity(
  scoredItems: Array<{ item: ContentItem; score: number }>,
  options?: {
    limit?: number;
    lambda?: number; // 0.65 favors relevance, 0.45 favors diversity
    maxSamePrimaryGenreStreak?: number;
    maxItemsPerFranchisePrefix?: number;
  }
): ContentItem[] {
  const limit = options?.limit ?? 15;
  const lambda = options?.lambda ?? 0.72;
  const maxPerPrefix = options?.maxItemsPerFranchisePrefix ?? 2;

  if (scoredItems.length <= 2) {
    return scoredItems.slice(0, limit).map((s) => s.item);
  }

  const maxScore = Math.max(...scoredItems.map((s) => s.score), 1);
  const minScore = Math.min(...scoredItems.map((s) => s.score), 0);
  const span = Math.max(1, maxScore - minScore);

  const selected: Array<{
    item: ContentItem;
    genreSet: Set<number>;
    prefix: string;
    bucket: FormatBucket;
  }> = [];
  const pool = [...scoredItems];
  const prefixCounts = new Map<string, number>();

  const titlePrefix = (title?: string) => {
    const clean = (title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
    return clean.split(/\s+/).slice(0, 2).join(' ');
  };

  while (selected.length < limit && pool.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < pool.length; i++) {
      const cand = pool[i];
      const normRel = (cand.score - minScore) / span;
      const candGenres = new Set(extractGenreIds(cand.item));
      const candPrefix = titlePrefix(cand.item.title);
      const candBucket = classifyContentFormatBucket(cand.item).bucket;

      // Soft franchise cap
      const pCount = candPrefix ? prefixCounts.get(candPrefix) || 0 : 0;
      if (candPrefix && candPrefix.length >= 4 && pCount >= maxPerPrefix && pool.length > limit - selected.length) {
        continue;
      }

      let maxSim = 0;
      const recentWindow = selected.slice(-4);
      for (let sIdx = 0; sIdx < recentWindow.length; sIdx++) {
        const chosen = recentWindow[sIdx];
        // Genre Jaccard similarity
        let intersection = 0;
        candGenres.forEach((g) => {
          if (chosen.genreSet.has(g)) intersection++;
        });
        const union = candGenres.size + chosen.genreSet.size - intersection;
        let sim = union > 0 ? intersection / union : 0;
        if (candBucket === chosen.bucket) sim += 0.12;
        if (candPrefix && chosen.prefix === candPrefix) sim += 0.35;
        // Immediate neighbor similarity matters most
        if (sIdx === recentWindow.length - 1) sim *= 1.25;
        if (sim > maxSim) maxSim = sim;
      }

      const mmrScore = lambda * normRel - (1 - lambda) * Math.min(1.2, maxSim);
      if (mmrScore > bestMmr) {
        bestMmr = mmrScore;
        bestIdx = i;
      }
    }

    const [picked] = pool.splice(bestIdx, 1);
    const pfx = titlePrefix(picked.item.title);
    if (pfx) prefixCounts.set(pfx, (prefixCounts.get(pfx) || 0) + 1);
    selected.push({
      item: picked.item,
      genreSet: new Set(extractGenreIds(picked.item)),
      prefix: pfx,
      bucket: classifyContentFormatBucket(picked.item).bucket
    });
  }

  return selected.map((s) => s.item);
}

/**
 * Rich, transparent multi-signal explanation builder for WhyRecommendedModal & cards.
 */
export function buildRichRecommendationReasons(
  item: ContentItem,
  tasteProfile: TasteProfile,
  score: number
): string[] {
  const reasons: string[] = [];
  if (!item || !tasteProfile) return reasons;

  const formatInfo = classifyContentFormatBucket(item);
  const genres = resolveGenreList(item);
  const countries = extractCountryCodes(item);

  if (tasteProfile.savedTitles?.includes(item.id) || (item.tmdbId && tasteProfile.savedTitles?.includes(item.tmdbId))) {
    reasons.push('Saved in your My List');
  }

  if (
    tasteProfile.moreLikeThisTitles?.length &&
    tasteProfile.explicitFeedback?.some(
      (f) => f.action === 'more_like_this' && f.genres?.some((gid) => genres.some((g) => g.id === gid))
    )
  ) {
    const anchor = tasteProfile.explicitFeedback.find(
      (f) => f.action === 'more_like_this' && f.genres?.some((gid) => genres.some((g) => g.id === gid))
    );
    if (anchor) {
      reasons.push(`Similar feel to "${anchor.title}"`);
    }
  }

  if (
    formatInfo.isConfirmedAnime &&
    tasteProfile.formatBreakdown &&
    tasteProfile.formatBreakdown.animeAffinityScore >= 20
  ) {
    reasons.push('Matches your interest in anime films & series');
  } else if (
    formatInfo.bucket === 'western_animation' &&
    (tasteProfile.formatBreakdown?.westernAnimationShare || 0) >= 0.16
  ) {
    reasons.push('Matches your taste for animated storytelling');
  }

  // Country / Regional cinema match
  if (countries.length > 0 && tasteProfile.preferredCountries?.length) {
    const countryMatch = tasteProfile.preferredCountries.find(
      (c) => c.weight >= 35 && countries.includes(c.code)
    );
    if (countryMatch && (countryMatch.code !== 'US' || tasteProfile.preferredCountries[0]?.code === 'US')) {
      reasons.push(`Matches your interest in ${countryMatch.label} ${item.type === 'tv' ? 'series' : 'cinema'}`);
    }
  }

  // Favorite Genre match
  for (const g of genres) {
    const fg = tasteProfile.favoriteGenres.find(
      (f) => f.genreId === g.id || f.genreName.toLowerCase() === g.name.toLowerCase()
    );
    if (fg && !reasons.some((r) => r.includes(fg.genreName))) {
      reasons.push(`Fits your love for ${fg.genreName}`);
      break;
    }
  }

  // Cluster match
  const matchedCluster = tasteProfile.interestClusters?.find((cluster) =>
    cluster.genreIds.some((gid) => genres.some((g) => g.id === gid))
  );
  if (matchedCluster && reasons.length < 3) {
    const anchor = matchedCluster.anchorTitles[0];
    reasons.push(
      anchor
        ? `Inspired by ${anchor}`
        : `Fits your "${matchedCluster.label}" picks`
    );
  }

  // Recent mood overlap
  if (
    reasons.length < 3 &&
    tasteProfile.currentTaste?.genres?.length > 0 &&
    genres.some((g) => tasteProfile.currentTaste.genres.includes(g.name))
  ) {
    reasons.push('Matches what you have been watching lately');
  }

  // Language affinity
  if (item.originalLanguage && item.originalLanguage !== 'en') {
    const langMatch = tasteProfile.weightedLanguages?.find(
      (l) => l.language === item.originalLanguage && l.weight >= 30
    );
    if (langMatch && !reasons.some((r) => r.includes(langMatch.label))) {
      reasons.push(`Matches your interest in ${langMatch.label} storytelling`);
    }
  }

  // Hidden gem / niche preference match
  if (
    (tasteProfile.popularityPreference ?? 55) <= 42 &&
    (item.voteCount || 0) >= 40 &&
    (item.voteCount || 0) <= 3000 &&
    (item.rating || 0) >= 7.2
  ) {
    reasons.push('Well-reviewed lesser-known gem');
  }

  if ((item.rating || 0) >= 8.0 && reasons.length < 4) {
    reasons.push(`Highly rated (${item.rating.toFixed(1)}/10)`);
  } else if (score >= 82 && reasons.length === 0) {
    reasons.push('Strong match across your viewing history');
  }

  return Array.from(new Set(reasons)).slice(0, 4);
}
