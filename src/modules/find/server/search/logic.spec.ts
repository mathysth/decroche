import { describe, expect, it } from 'vitest';

import { normalizeSourceUrl, seenUrlSet, wasSeen } from '../../../../sdk/server.js';

import '../../../../testing/trade.js';

import type { DiscoveryPlan } from '../../shared/types.js';
import {
  aggregateFit,
  alignCriteria,
  buildExclusionText,
  canAfford,
  effectiveCapUsd,
  candidateKeys,
  clampTarget,
  dedupeCandidates,
  defaultEnrichments,
  discoveryBatchSize,
  enrichmentKey,
  estimateSearchCost,
  findOriginQuery,
  keepSeenSources,
  normalizePlan,
  seenHosts,
} from './logic.js';

const basePlan: DiscoveryPlan = {
  entityType: 'studio',
  geography: ' Lyon ',
  countries: ['fr', 'FR', 'xx1'],
  criteria: ['Has at least 2 rooms', 'has at least 2 rooms!', '', 'Located in Lyon'],
  enrichments: [
    { key: 'Parking', label: 'Parking', description: 'Parking spaces' },
    { key: 'salles', label: 'Duplicate', description: '' },
  ],
  searchQueries: ['band practice room Lyon', 'Band practice room Lyon', 'rehearsal studio Lyon'],
};

describe('normalizePlan', () => {
  const plan = normalizePlan(basePlan);

  it('removes duplicates from the criteria and queries, and cleans them', () => {
    expect(plan.criteria).toEqual(['Has at least 2 rooms', 'Located in Lyon']);
    expect(plan.searchQueries).toEqual(['band practice room Lyon', 'rehearsal studio Lyon']);
    expect(plan.geography).toBe('Lyon');
  });

  it('keeps ISO country codes in upper case, without duplicates', () => {
    expect(plan.countries).toEqual(['FR']);
  });

  it('always puts the default columns first and refuses duplicate keys', () => {
    expect(plan.enrichments.map((e) => e.key)).toEqual([
      ...defaultEnrichments().map((e) => e.key),
      'parking',
    ]);
  });

  it('caps the number of criteria', () => {
    const many = normalizePlan({
      ...basePlan,
      criteria: Array.from({ length: 20 }, (_, i) => `Criterion ${i}`),
    });
    expect(many.criteria).toHaveLength(8);
  });
});

it('enrichmentKey produces a snake_case key', () => {
  expect(enrichmentKey('Capacité (places)')).toBe('capacite_places');
  expect(enrichmentKey('!!!')).toBe('colonne');
});

it('clampTarget keeps the target between 1 and 100', () => {
  expect(clampTarget(0)).toBe(1);
  expect(clampTarget(25.4)).toBe(25);
  expect(clampTarget(1000)).toBe(100);
});

describe('candidateKeys and dedupeCandidates', () => {
  it('gives the website, phone and name + city keys', () => {
    expect(
      candidateKeys({
        name: 'Le Studio Été',
        website: 'https://www.lestudio.fr/tarifs',
        city: 'Lyon',
        phone: '04 78 12 34 56',
        country: 'FR',
      }),
    ).toEqual(['site:lestudio.fr', 'phone:+33478123456', 'name:le studio ete|lyon']);
  });

  it('drops duplicates by domain, phone or name + city, among themselves and against known ones', () => {
    const known = new Set(['site:deja.fr']);
    const { fresh, duplicates } = dedupeCandidates(
      [
        { name: 'A', website: 'https://studio-a.fr' },
        { name: 'A bis', website: 'http://www.studio-a.fr/contact' },
        { name: 'Known', website: 'deja.fr' },
        { name: 'Studio B', city: 'Lyon' },
        { name: 'studio b', city: 'lyon', website: 'https://autre.fr' },
        { name: 'Studio B', city: 'Paris' },
      ],
      known,
    );
    expect(fresh.map((c) => c.name)).toEqual(['A', 'Studio B', 'Studio B']);
    expect(duplicates.map((c) => c.name)).toEqual(['A bis', 'Known', 'studio b']);
    expect(known.has('site:studio-a.fr')).toBe(true);
  });

  it('tells two different Facebook pages apart', () => {
    const { fresh } = dedupeCandidates(
      [
        { name: 'X', website: 'https://facebook.com/studiox' },
        { name: 'Y', website: 'https://facebook.com/studioy' },
      ],
      new Set(),
    );
    expect(fresh).toHaveLength(2);
  });
});

describe('sources vues', () => {
  const seen = seenUrlSet([
    'https://www.studio.fr/tarifs/',
    'https://annuaire.fr/liste?page=2',
    'not a url',
  ]);

  it('normalizes URLs (scheme, www, trailing /, anchor)', () => {
    expect(normalizeSourceUrl('HTTP://WWW.Studio.fr/Tarifs/#prix')).toBe('studio.fr/Tarifs');
    expect(normalizeSourceUrl('not a url')).toBeNull();
  });

  it('recognizes a URL already seen (query parameters do not count)', () => {
    expect(wasSeen('http://studio.fr/tarifs', seen)).toBe(true);
    expect(wasSeen('https://annuaire.fr/liste', seen)).toBe(true);
    expect(wasSeen('https://annuaire.fr/liste?page=3', seen)).toBe(true);
    expect(wasSeen('https://studio.fr/contact', seen)).toBe(false);
  });

  it('removes made-up sources and duplicates', () => {
    expect(
      keepSeenSources(
        ['https://studio.fr/tarifs', 'https://www.studio.fr/tarifs/', 'https://invente.fr/page'],
        seen,
      ),
    ).toEqual(['https://studio.fr/tarifs']);
  });

  it('lists the hosts seen', () => {
    expect([...seenHosts(seen)].sort()).toEqual(['annuaire.fr', 'studio.fr']);
  });
});

describe('alignCriteria', () => {
  const criteria = ['Has at least 2 rooms', 'Located in Lyon', 'In business'];

  it('puts the verdicts back in the order of the criteria, by text then by position', () => {
    const aligned = alignCriteria(criteria, [
      {
        criterion: 'located in Lyon',
        verdict: 'yes',
        evidence: 'Address in Lyon, 7th district',
        sources: [],
      },
      { criterion: 'Other text', verdict: 'no', evidence: 'Only one room', sources: [] },
    ]);
    expect(aligned.map((r) => [r.criterion, r.verdict])).toEqual([
      ['Has at least 2 rooms', 'no'],
      ['Located in Lyon', 'yes'],
      ['In business', 'unclear'],
    ]);
  });

  it('marks a criterion without a verdict as “unclear”', () => {
    const aligned = alignCriteria(['A'], []);
    expect(aligned[0]).toEqual({
      criterion: 'A',
      verdict: 'unclear',
      evidence: 'Not verified',
      sources: [],
    });
  });
});

describe('aggregateFit', () => {
  it('keeps Claude’s score when everything matches', () => {
    expect(aggregateFit([{ verdict: 'yes' }, { verdict: 'yes' }], 85)).toEqual({
      score: 85,
      yes: 2,
      no: 0,
      unclear: 0,
      qualifies: true,
    });
  });

  it('caps at 30 and disqualifies as soon as one criterion is contradicted', () => {
    const fit = aggregateFit([{ verdict: 'yes' }, { verdict: 'no' }], 90);
    expect(fit.score).toBe(30);
    expect(fit.qualifies).toBe(false);
  });

  it('lowers the score by the share of uncertain criteria (20% at most)', () => {
    expect(aggregateFit([{ verdict: 'unclear' }, { verdict: 'yes' }], 80).score).toBe(72);
    expect(aggregateFit([{ verdict: 'unclear' }], 100).score).toBe(80);
  });

  it('clamps a score that is out of range or unreadable', () => {
    expect(aggregateFit([{ verdict: 'yes' }], 250).score).toBe(100);
    expect(aggregateFit([{ verdict: 'yes' }], Number.NaN).score).toBe(0);
  });
});

describe('buildExclusionText', () => {
  it('lists the domains, then the names without a website', () => {
    expect(
      buildExclusionText([
        { name: 'A', domain: 'a.fr', city: 'Lyon' },
        { name: 'A2', domain: 'a.fr', city: 'Lyon' },
        { name: 'B', domain: null, city: 'Lyon' },
        { name: 'C', domain: null, city: null },
      ]),
    ).toBe('- a.fr\n- B (Lyon)\n- C');
  });

  it('caps the list and says how many are left', () => {
    const found = Array.from({ length: 5 }, (_, i) => ({
      name: `S${i}`,
      domain: `s${i}.fr`,
      city: null,
    }));
    expect(buildExclusionText(found, 2)).toBe('- s0.fr\n- s1.fr\n(and 3 more already found)');
  });

  it('says so when nothing was found', () => {
    expect(buildExclusionText([])).toBe('No businesses found yet.');
  });
});

it('discoveryBatchSize asks for between 5 and 15 candidates', () => {
  expect(discoveryBatchSize(1)).toBe(5);
  expect(discoveryBatchSize(8)).toBe(12);
  expect(discoveryBatchSize(40)).toBe(15);
});

describe('budget', () => {
  it('canAfford keeps the reserve for one call under the cap', () => {
    expect(canAfford(4.5, 5, 0.4)).toBe(true);
    expect(canAfford(4.7, 5, 0.4)).toBe(false);
    expect(canAfford(5, 5, 0)).toBe(true);
  });

  it('effectiveCapUsd takes the search’s cap, or else the default cap', () => {
    expect(effectiveCapUsd(null, 5)).toBe(5);
    expect(effectiveCapUsd(12, 5)).toBe(12);
    expect(effectiveCapUsd(0.5, 5)).toBe(0.5);
  });

  it('estimateSearchCost grows with the target and counts the web searches', () => {
    const small = estimateSearchCost({
      target: 5,
      discoveryModel: 'claude-opus-5-5',
      verifyModel: 'claude-sonnet-5-5',
      capUsd: 5,
    });
    const large = estimateSearchCost({
      target: 25,
      discoveryModel: 'claude-opus-5-5',
      verifyModel: 'claude-sonnet-5-5',
      capUsd: 5,
    });
    // Half of the verified candidates are qualified (QUALIFY_RATE)
    expect(small.candidates).toBe(10);
    expect(large.candidates).toBe(50);
    expect(large.highUsd).toBeGreaterThan(small.highUsd);
    expect(large.lowUsd).toBeLessThan(large.highUsd);
    // 5 rounds × 8 searches + 50 verifications × 2 searches
    expect(large.webSearches).toBe(5 * 8 + 50 * 2);
    expect(large.capUsd).toBe(5);
    expect(large.capIsCustom).toBe(false);
  });
});

describe('findOriginQuery', () => {
  const queries = [
    {
      query: 'band practice room Lyon',
      urls: ['https://www.annuaire.fr/lyon', 'https://studio-b.fr/'],
    },
    { query: 'practice space Villeurbanne', urls: ['https://c.fr/tarifs'] },
  ];

  it('finds the query that brought up a source or the candidate’s website', () => {
    expect(findOriginQuery(['https://annuaire.fr/lyon'], null, queries)).toBe(
      'band practice room Lyon',
    );
    expect(findOriginQuery([], 'https://c.fr', queries)).toBe('practice space Villeurbanne');
    expect(findOriginQuery(['https://d.fr/'], 'https://d.fr', queries)).toBeNull();
  });
});
