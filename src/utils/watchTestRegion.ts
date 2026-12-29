export type WatchTestRegion = 'all' | 'hollywood' | 'international';

export type WatchTestRegionClassification = 'hollywood' | 'international' | 'unknown';

export interface ProductionCountryEntry {
  iso_3166_1: string;
  name?: string;
}

export interface WatchTestRegionCounts {
  all: number;
  hollywood: number;
  international: number;
  unknown: number;
}

export interface WatchTestRegionInfo {
  classification: WatchTestRegionClassification;
  productionCountryCodes: string[];
  primaryCountryCode: string | null;
  primaryCountryName: string | null;
  isCoProduction: boolean;
  label: string;
}

export const WATCH_TEST_REGION_STORAGE_KEY = 'ultra_watch_test_region_v1';

export const WATCH_TEST_REGION_OPTIONS: Array<{
  value: WatchTestRegion;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: 'all',
    label: 'All Regions',
    shortLabel: 'All Regions',
    description: 'Eligible movies from every country, including co-productions and unverified metadata.'
  },
  {
    value: 'hollywood',
    label: 'Hollywood Only',
    shortLabel: 'Hollywood',
    description: 'US-produced films based on TMDB production-country metadata.'
  },
  {
    value: 'international',
    label: 'International Only',
    shortLabel: 'International',
    description: 'Films primarily produced outside the US (British, Korean, Japanese, Indian, Nigerian, European & more).'
  }
];

/**
 * International cinema origin buckets used when querying TMDB /discover/movie
 * so random testing genuinely explores diverse world cinema instead of US releases.
 */
export const INTERNATIONAL_ORIGIN_COUNTRY_BUCKETS: string[][] = [
  ['GB', 'IE', 'CA', 'AU', 'NZ'],
  ['KR', 'JP', 'HK', 'TW', 'CN', 'TH', 'ID', 'PH', 'SG', 'MY', 'VN'],
  ['IN', 'PK', 'BD', 'LK'],
  ['NG', 'GH', 'KE', 'ZA', 'EG', 'MA', 'TN', 'DZ'],
  ['FR', 'DE', 'ES', 'IT', 'BE', 'NL', 'CH', 'AT', 'PT'],
  ['SE', 'DK', 'NO', 'FI', 'PL', 'CZ', 'HU', 'RO', 'GR', 'TR', 'UA'],
  ['BR', 'MX', 'AR', 'CO', 'CL', 'PE']
];

export const ALL_INTERNATIONAL_ORIGIN_COUNTRIES = Array.from(
  new Set(INTERNATIONAL_ORIGIN_COUNTRY_BUCKETS.flat())
);

const COUNTRY_NAME_FALLBACKS: Record<string, string> = {
  US: 'United States',
  GB: 'United Kingdom',
  UK: 'United Kingdom',
  KR: 'South Korea',
  JP: 'Japan',
  IN: 'India',
  NG: 'Nigeria',
  FR: 'France',
  DE: 'Germany',
  CN: 'China',
  ES: 'Spain',
  IT: 'Italy',
  CA: 'Canada',
  AU: 'Australia',
  NZ: 'New Zealand',
  IE: 'Ireland',
  BR: 'Brazil',
  MX: 'Mexico',
  AR: 'Argentina',
  CO: 'Colombia',
  CL: 'Chile',
  PE: 'Peru',
  HK: 'Hong Kong',
  TW: 'Taiwan',
  TH: 'Thailand',
  ID: 'Indonesia',
  PH: 'Philippines',
  SG: 'Singapore',
  MY: 'Malaysia',
  VN: 'Vietnam',
  SE: 'Sweden',
  DK: 'Denmark',
  NO: 'Norway',
  FI: 'Finland',
  PL: 'Poland',
  CZ: 'Czechia',
  HU: 'Hungary',
  RO: 'Romania',
  GR: 'Greece',
  TR: 'Turkey',
  UA: 'Ukraine',
  BE: 'Belgium',
  NL: 'Netherlands',
  CH: 'Switzerland',
  AT: 'Austria',
  PT: 'Portugal',
  ZA: 'South Africa',
  GH: 'Ghana',
  KE: 'Kenya',
  EG: 'Egypt',
  MA: 'Morocco',
  TN: 'Tunisia',
  DZ: 'Algeria',
  PK: 'Pakistan',
  BD: 'Bangladesh',
  LK: 'Sri Lanka',
  IR: 'Iran',
  IL: 'Israel'
};

export function normalizeWatchTestRegion(raw: unknown): WatchTestRegion {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'hollywood' || val === 'us' || val === 'usa') return 'hollywood';
  if (val === 'international' || val === 'intl' || val === 'non_us' || val === 'world') {
    return 'international';
  }
  return 'all';
}

export function getSavedWatchTestRegion(): WatchTestRegion {
  if (typeof window === 'undefined') return 'all';
  try {
    return normalizeWatchTestRegion(localStorage.getItem(WATCH_TEST_REGION_STORAGE_KEY));
  } catch {
    return 'all';
  }
}

export function saveWatchTestRegion(region: WatchTestRegion): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(WATCH_TEST_REGION_STORAGE_KEY, normalizeWatchTestRegion(region));
  } catch {
    // ignore storage quota errors
  }
}

export function normalizeCountryCodes(
  productionCountries?: Array<ProductionCountryEntry | string> | null,
  originCountry?: string[] | null
): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  const pushCode = (raw: unknown) => {
    const code = String(raw || '').trim().toUpperCase();
    if (!code || !/^[A-Z]{2}$/.test(code)) return;
    if (seen.has(code)) return;
    seen.add(code);
    ordered.push(code);
  };

  if (Array.isArray(productionCountries) && productionCountries.length > 0) {
    for (const entry of productionCountries) {
      if (typeof entry === 'string') {
        pushCode(entry);
      } else if (entry && typeof entry === 'object') {
        pushCode(entry.iso_3166_1);
      }
    }
  }

  // Fallback to TMDB origin_country only when production_countries is missing/empty
  if (ordered.length === 0 && Array.isArray(originCountry) && originCountry.length > 0) {
    for (const code of originCountry) {
      pushCode(code);
    }
  }

  return ordered;
}

export function resolveCountryDisplayName(
  code: string | null,
  productionCountries?: ProductionCountryEntry[] | null
): string | null {
  if (!code) return null;
  const upper = code.toUpperCase();
  if (Array.isArray(productionCountries)) {
    const found = productionCountries.find(
      (c) => String(c?.iso_3166_1 || '').toUpperCase() === upper && typeof c?.name === 'string' && c.name.trim()
    );
    if (found?.name) {
      if (found.name === 'United States of America') return 'United States';
      return found.name;
    }
  }
  return COUNTRY_NAME_FALLBACKS[upper] || upper;
}

/**
 * Pure, deterministic movie region classifier based strictly on TMDB production-country
 * metadata (with origin_country fallback when production_countries is empty).
 * Never uses original_language so English-language non-US films (GB, NG, CA, AU, etc.)
 * are accurately classified as international.
 *
 * Mutually exclusive rule for co-productions:
 * - Only US -> 'hollywood'
 * - Only non-US -> 'international'
 * - US + non-US co-production -> classified by the primary (first) listed production country,
 *   preventing duplicate placement across Hollywood Only and International Only.
 * - Missing metadata -> 'unknown' (included in 'all' only).
 */
export function classifyMovieRegion(input: {
  productionCountries?: ProductionCountryEntry[] | null;
  originCountry?: string[] | null;
}): WatchTestRegionInfo {
  const codes = normalizeCountryCodes(input.productionCountries, input.originCountry);
  if (codes.length === 0) {
    return {
      classification: 'unknown',
      productionCountryCodes: [],
      primaryCountryCode: null,
      primaryCountryName: null,
      isCoProduction: false,
      label: 'Country Unlisted'
    };
  }

  const primaryCountryCode = codes[0];
  const primaryCountryName = resolveCountryDisplayName(primaryCountryCode, input.productionCountries);
  const hasUS = codes.includes('US');
  const hasNonUS = codes.some((c) => c !== 'US');
  const isCoProduction = hasUS && hasNonUS;

  let classification: WatchTestRegionClassification;
  if (hasUS && !hasNonUS) {
    classification = 'hollywood';
  } else if (!hasUS && hasNonUS) {
    classification = 'international';
  } else {
    // Co-production: deterministic assignment by primary (first listed) production country
    classification = primaryCountryCode === 'US' ? 'hollywood' : 'international';
  }

  const label =
    classification === 'hollywood'
      ? isCoProduction
        ? `US Co-production${codes[1] ? ` (${primaryCountryCode}/${codes[1]})` : ''}`
        : 'United States'
      : isCoProduction
      ? `International Co-production (${codes.slice(0, 2).join('/')})`
      : primaryCountryName || primaryCountryCode;

  return {
    classification,
    productionCountryCodes: codes,
    primaryCountryCode,
    primaryCountryName,
    isCoProduction,
    label
  };
}

export function matchesWatchTestRegion(
  classification: WatchTestRegionClassification | undefined,
  filterRegion: WatchTestRegion
): boolean {
  if (filterRegion === 'all') return true;
  return classification === filterRegion;
}

export function countMoviesByRegion(
  items: Array<{ regionClassification?: WatchTestRegionClassification }>
): WatchTestRegionCounts {
  const counts: WatchTestRegionCounts = {
    all: items.length,
    hollywood: 0,
    international: 0,
    unknown: 0
  };
  for (const item of items) {
    if (item.regionClassification === 'hollywood') {
      counts.hollywood++;
    } else if (item.regionClassification === 'international') {
      counts.international++;
    } else {
      counts.unknown++;
    }
  }
  return counts;
}
