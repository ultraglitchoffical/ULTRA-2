import assert from 'node:assert/strict';
import {
  classifyMovieRegion,
  countMoviesByRegion,
  matchesWatchTestRegion,
  normalizeCountryCodes,
  normalizeWatchTestRegion,
  INTERNATIONAL_ORIGIN_COUNTRY_BUCKETS,
  ALL_INTERNATIONAL_ORIGIN_COUNTRIES
} from '../src/utils/watchTestRegion';

interface CaseResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: CaseResult[] = [];

function test(name: string, fn: () => void) {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`PASS: ${name}`);
  } catch (err: any) {
    results.push({ name, passed: false, error: err?.message || String(err) });
    console.error(`FAIL: ${name} -> ${err?.message || err}`);
  }
}

test('normalizeWatchTestRegion defaults cleanly to all', () => {
  assert.equal(normalizeWatchTestRegion(undefined), 'all');
  assert.equal(normalizeWatchTestRegion(''), 'all');
  assert.equal(normalizeWatchTestRegion('invalid'), 'all');
  assert.equal(normalizeWatchTestRegion('all'), 'all');
  assert.equal(normalizeWatchTestRegion('hollywood'), 'hollywood');
  assert.equal(normalizeWatchTestRegion('HOLLYWOOD'), 'hollywood');
  assert.equal(normalizeWatchTestRegion('international'), 'international');
  assert.equal(normalizeWatchTestRegion('INTL'), 'international');
});

test('US-only movie classifies as hollywood', () => {
  const info = classifyMovieRegion({
    productionCountries: [{ iso_3166_1: 'US', name: 'United States of America' }]
  });
  assert.equal(info.classification, 'hollywood');
  assert.equal(info.isCoProduction, false);
  assert.equal(info.primaryCountryCode, 'US');
  assert.equal(info.label, 'United States');
  assert.equal(matchesWatchTestRegion(info.classification, 'all'), true);
  assert.equal(matchesWatchTestRegion(info.classification, 'hollywood'), true);
  assert.equal(matchesWatchTestRegion(info.classification, 'international'), false);
});

test('English-language non-US films (GB, NG, CA, AU) classify as international (never by language)', () => {
  const british = classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'GB', name: 'United Kingdom' }] });
  const nigerian = classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'NG', name: 'Nigeria' }] });
  const canadian = classifyMovieRegion({ originCountry: ['CA'] });
  const australian = classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'AU', name: 'Australia' }] });

  for (const item of [british, nigerian, canadian, australian]) {
    assert.equal(item.classification, 'international');
    assert.equal(matchesWatchTestRegion(item.classification, 'hollywood'), false);
    assert.equal(matchesWatchTestRegion(item.classification, 'international'), true);
    assert.equal(matchesWatchTestRegion(item.classification, 'all'), true);
  }
});

test('World cinema countries (KR, JP, IN, FR, DE, CN, ES) classify as international', () => {
  for (const code of ['KR', 'JP', 'IN', 'FR', 'DE', 'CN', 'ES', 'IT', 'BR', 'MX']) {
    const info = classifyMovieRegion({ productionCountries: [{ iso_3166_1: code }] });
    assert.equal(info.classification, 'international', `Expected ${code} -> international`);
    assert.equal(info.isCoProduction, false);
  }
});

test('Co-productions are assigned deterministically by primary country with zero overlap', () => {
  const usPrimary = classifyMovieRegion({
    productionCountries: [
      { iso_3166_1: 'US', name: 'United States of America' },
      { iso_3166_1: 'GB', name: 'United Kingdom' }
    ]
  });
  const ukPrimary = classifyMovieRegion({
    productionCountries: [
      { iso_3166_1: 'GB', name: 'United Kingdom' },
      { iso_3166_1: 'US', name: 'United States of America' }
    ]
  });

  assert.equal(usPrimary.classification, 'hollywood');
  assert.equal(usPrimary.isCoProduction, true);
  assert.equal(matchesWatchTestRegion(usPrimary.classification, 'hollywood'), true);
  assert.equal(matchesWatchTestRegion(usPrimary.classification, 'international'), false);

  assert.equal(ukPrimary.classification, 'international');
  assert.equal(ukPrimary.isCoProduction, true);
  assert.equal(matchesWatchTestRegion(ukPrimary.classification, 'hollywood'), false);
  assert.equal(matchesWatchTestRegion(ukPrimary.classification, 'international'), true);
});

test('Missing country metadata classifies as unknown and appears in all only', () => {
  const empty = classifyMovieRegion({});
  assert.equal(empty.classification, 'unknown');
  assert.equal(empty.primaryCountryCode, null);
  assert.equal(empty.label, 'Country Unlisted');
  assert.equal(matchesWatchTestRegion(empty.classification, 'all'), true);
  assert.equal(matchesWatchTestRegion(empty.classification, 'hollywood'), false);
  assert.equal(matchesWatchTestRegion(empty.classification, 'international'), false);
});

test('production_countries takes precedence over origin_country fallback and deduplicates codes', () => {
  const codes = normalizeCountryCodes(
    [
      { iso_3166_1: 'jp' },
      { iso_3166_1: 'JP' },
      { iso_3166_1: 'fr' }
    ],
    ['US']
  );
  assert.deepEqual(codes, ['JP', 'FR']);

  const fallbackCodes = normalizeCountryCodes([], ['kr', 'KR', 'us']);
  assert.deepEqual(fallbackCodes, ['KR', 'US']);
});

test('countMoviesByRegion sums disjointly (all === hollywood + international + unknown)', () => {
  const sample = [
    classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'US' }] }),
    classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'US' }, { iso_3166_1: 'CA' }] }),
    classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'KR' }] }),
    classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'NG' }] }),
    classifyMovieRegion({ productionCountries: [{ iso_3166_1: 'GB' }, { iso_3166_1: 'US' }] }),
    classifyMovieRegion({})
  ].map((info) => ({ regionClassification: info.classification }));

  const counts = countMoviesByRegion(sample);
  assert.equal(counts.all, 6);
  assert.equal(counts.hollywood, 2);
  assert.equal(counts.international, 3);
  assert.equal(counts.unknown, 1);
  assert.equal(counts.all, counts.hollywood + counts.international + counts.unknown);
});

test('International discover buckets never include US and cover key world cinema regions', () => {
  assert.ok(!ALL_INTERNATIONAL_ORIGIN_COUNTRIES.includes('US'));
  for (const required of ['GB', 'KR', 'JP', 'IN', 'NG', 'FR', 'DE', 'CN', 'ES']) {
    assert.ok(ALL_INTERNATIONAL_ORIGIN_COUNTRIES.includes(required), `Missing ${required}`);
  }
  assert.ok(INTERNATIONAL_ORIGIN_COUNTRY_BUCKETS.length >= 5);
});

const failed = results.filter((r) => !r.passed);
console.log(`\nWatch Test Region Tests: ${results.length - failed.length}/${results.length} passed.`);
if (failed.length > 0) {
  process.exit(1);
}
