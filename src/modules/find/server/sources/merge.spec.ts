import { describe, expect, it } from 'vitest';

import '../../../../testing/search-targets.js';
import './builtin.js';

import {
  absorb,
  candidateScore,
  clusterRecords,
  mergedKeys,
  mergeGroup,
  mergeRecords,
  nameSimilarity,
  prefilterReason,
} from './merge.js';
import type { SourceRecord } from './types.js';

const record = (overrides: Partial<SourceRecord>): SourceRecord => ({
  source: 'osm',
  externalId: 'node/1',
  name: 'Studio Bleu',
  entityType: 'studio',
  category: null,
  website: null,
  phone: null,
  email: null,
  address: null,
  postcode: null,
  city: 'Lyon',
  country: 'FR',
  latitude: 45.76,
  longitude: 4.83,
  siret: null,
  closed: false,
  confidence: null,
  url: null,
  license: 'test',
  ...overrides,
});

const area = { bbox: [4.7, 45.7, 4.9, 45.8] as [number, number, number, number] };

describe('nameSimilarity', () => {
  it('is 1 for the same name, ignoring accents and case', () => {
    expect(nameSimilarity('Le Périscope', 'LE PERISCOPE')).toBe(1);
  });

  it('recognises a name contained in the other', () => {
    expect(nameSimilarity('Studio Vago', 'Studio Vago Lyon')).toBe(0.9);
  });

  it('ignores generic words', () => {
    expect(nameSimilarity('Studio Bleu', 'Salle Rouge')).toBe(0);
  });
});

describe('clusterRecords', () => {
  it('groups two records with the same SIRET', () => {
    const groups = clusterRecords([
      record({ source: 'sirene', externalId: '1', siret: '73282932000074', name: 'Sarl Bleu' }),
      record({
        source: 'osm',
        externalId: 'node/2',
        siret: '73282932000074',
        name: 'Other name',
        latitude: 45.79,
      }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('groups the same website within 5 km, not beyond', () => {
    const near = clusterRecords([
      record({ externalId: 'a', website: 'https://bleu.fr', name: 'A' }),
      record({
        source: 'overture',
        externalId: 'b',
        website: 'http://www.bleu.fr/',
        name: 'B',
        latitude: 45.77,
      }),
    ]);
    expect(near).toHaveLength(1);
    const far = clusterRecords([
      record({ externalId: 'a', website: 'https://chaine.fr', name: 'A' }),
      record({
        source: 'overture',
        externalId: 'b',
        website: 'https://chaine.fr',
        name: 'B',
        latitude: 46.5,
      }),
    ]);
    expect(far).toHaveLength(2);
  });

  it('groups by E.164 phone number (different formats)', () => {
    const groups = clusterRecords([
      record({ externalId: 'a', phone: '04 78 00 00 00', name: 'A' }),
      record({ source: 'overture', externalId: 'b', phone: '+33478000000', name: 'B' }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('groups a similar name very close by, not a similar name far away', () => {
    expect(
      clusterRecords([
        record({ externalId: 'a', name: 'Le Sonic' }),
        record({ source: 'overture', externalId: 'b', name: 'Sonic', latitude: 45.7605 }),
      ]),
    ).toHaveLength(1);
    expect(
      clusterRecords([
        record({ externalId: 'a', name: 'Le Sonic' }),
        record({ source: 'overture', externalId: 'b', name: 'Sonic Bar Club', latitude: 45.78 }),
      ]),
    ).toHaveLength(2);
  });

  it('attaches a record without coordinates with the same name and city', () => {
    const groups = clusterRecords([
      record({ externalId: 'a', name: 'Studio Bleu' }),
      record({
        source: 'sirene',
        externalId: '1',
        name: 'STUDIO BLEU',
        latitude: null,
        longitude: null,
      }),
    ]);
    expect(groups).toHaveLength(1);
  });
});

describe('mergeGroup', () => {
  it('takes each value from the preferred source and keeps where it came from', () => {
    const merged = mergeGroup([
      record({
        source: 'sirene',
        externalId: '73282932000074',
        name: 'Sarl Studio Bleu',
        siret: '73282932000074',
        address: '1 Rue Neuve 69001 Lyon',
        url: 'https://annuaire-entreprises.data.gouv.fr/etablissement/73282932000074',
      }),
      record({
        source: 'osm',
        externalId: 'node/9',
        website: 'studiobleu.fr',
        phone: '+33478000000',
      }),
      record({
        source: 'overture',
        externalId: 'g1',
        phone: '+33400000000',
        email: 'Contact@StudioBleu.fr',
      }),
    ]);
    expect(merged.name).toBe('Studio Bleu');
    expect(merged.website).toBe('https://studiobleu.fr/');
    expect(merged.phone).toBe('+33478000000');
    expect(merged.email).toBe('contact@studiobleu.fr');
    expect(merged.siret).toBe('73282932000074');
    expect(merged.fieldSources).toMatchObject({
      name: 'osm',
      website: 'osm',
      phone: 'osm',
      email: 'overture',
      siret: 'sirene',
      address: 'sirene',
    });
    expect(merged.origins.map((origin) => origin.source)).toEqual(['sirene', 'osm', 'overture']);
  });

  it('flags the source that says it is closed', () => {
    const merged = mergeGroup([
      record({}),
      record({ source: 'overture', externalId: 'g', closed: true }),
    ]);
    expect(merged.closed).toBe(true);
    expect(merged.closedBy).toBe('overture');
  });
});

describe('removed source', () => {
  it('keeps its trace once removed, without going ahead of the others', () => {
    const merged = mergeGroup([
      record({ phone: '+33478000000', name: 'Studio Bleu' }),
      record({ source: 'own-9', externalId: 'x', phone: '+33400000000', email: 'a@bleu.fr' }),
    ]);
    expect(merged.phone).toBe('+33478000000');
    expect(merged.email).toBe('a@bleu.fr');
    expect(merged.fieldSources.email).toBe('own-9');
  });
});

describe('absorb', () => {
  it('adds the records and only fills in the missing data', () => {
    const [target] = mergeRecords([record({ website: 'https://bleu.fr' })]);
    const [other] = mergeRecords([
      record({
        source: 'google',
        externalId: 'p1',
        website: 'https://autre.fr',
        phone: '+33478000000',
      }),
    ]);
    const result = absorb(target!, other!);
    expect(result.website).toBe('https://bleu.fr/');
    expect(result.phone).toBe('+33478000000');
    expect(result.fieldSources.phone).toBe('google');
    expect(result.origins).toHaveLength(2);
  });
});

describe('mergedKeys', () => {
  it('gives the SIRET, website, phone and name + city keys', () => {
    const [candidate] = mergeRecords([
      record({
        siret: '73282932000074',
        website: 'https://www.bleu.fr/contact',
        phone: '0478000000',
      }),
    ]);
    expect(mergedKeys(candidate!)).toEqual([
      'siret:73282932000074',
      'site:bleu.fr',
      'phone:+33478000000',
      'name:studio bleu|lyon',
    ]);
  });
});

describe('prefilterReason', () => {
  const input = { area, kinds: ['studio' as const], minConfidence: 0.5 };
  const one = (overrides: Partial<SourceRecord>) => mergeRecords([record(overrides)])[0]!;

  it('keeps a plausible candidate', () => {
    expect(prefilterReason(one({}), input)).toBeNull();
  });

  it('discards a business that is closed, outside the area or of the wrong type', () => {
    expect(prefilterReason(one({ closed: true }), input)).toBe('Closed according to OpenStreetMap');
    expect(prefilterReason(one({ latitude: 48.85, longitude: 2.35 }), input)).toBe(
      'Outside the area',
    );
    expect(prefilterReason(one({ entityType: 'venue' }), input)).toMatch(/search is for studios/);
  });

  it('discards a radio studio and an unreliable Overture record', () => {
    expect(prefilterReason(one({ name: 'Radio Campus Lyon' }), input)).toBe(
      'Radio or television studio',
    );
    expect(
      prefilterReason(one({ source: 'overture', externalId: 'g', confidence: 0.2 }), input),
    ).toBe('Overture confidence too low');
  });
});

describe('candidateScore', () => {
  it('favours candidates found by several sources, with a website and phone number', () => {
    const [single] = mergeRecords([record({ source: 'sirene', externalId: '1' })]);
    const [rich] = mergeRecords([
      record({ website: 'https://bleu.fr', phone: '+33478000000' }),
      record({ source: 'overture', externalId: 'g', website: 'https://bleu.fr', confidence: 0.9 }),
    ]);
    expect(candidateScore(rich!)).toBeGreaterThan(candidateScore(single!));
  });
});
