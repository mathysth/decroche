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
  it('vaut 1 pour le même nom, accents et casse mis à part', () => {
    expect(nameSimilarity('Le Périscope', 'LE PERISCOPE')).toBe(1);
  });

  it('reconnaît un nom contenu dans l’autre', () => {
    expect(nameSimilarity('Studio Vago', 'Studio Vago Lyon')).toBe(0.9);
  });

  it('ignore les mots génériques', () => {
    expect(nameSimilarity('Studio Bleu', 'Salle Rouge')).toBe(0);
  });
});

describe('clusterRecords', () => {
  it('regroupe deux fiches de même SIRET', () => {
    const groups = clusterRecords([
      record({ source: 'sirene', externalId: '1', siret: '73282932000074', name: 'Sarl Bleu' }),
      record({
        source: 'osm',
        externalId: 'node/2',
        siret: '73282932000074',
        name: 'Autre nom',
        latitude: 45.79,
      }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('regroupe un même site à moins de 5 km, pas au-delà', () => {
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

  it('regroupe par téléphone E.164 (formats différents)', () => {
    const groups = clusterRecords([
      record({ externalId: 'a', phone: '04 78 00 00 00', name: 'A' }),
      record({ source: 'overture', externalId: 'b', phone: '+33478000000', name: 'B' }),
    ]);
    expect(groups).toHaveLength(1);
  });

  it('regroupe un nom proche tout près, pas un nom proche loin', () => {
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

  it('rattache une fiche sans coordonnées de même nom et même ville', () => {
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
  it('prend chaque donnée dans la source préférée et garde sa provenance', () => {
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

  it('signale la source qui le dit fermé', () => {
    const merged = mergeGroup([
      record({}),
      record({ source: 'overture', externalId: 'g', closed: true }),
    ]);
    expect(merged.closed).toBe(true);
    expect(merged.closedBy).toBe('overture');
  });
});

describe('source retirée', () => {
  it('garde sa trace une fois retirée, sans passer devant les autres', () => {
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
  it('ajoute les fiches et ne remplit que les données manquantes', () => {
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
  it('donne les clés SIRET, site, téléphone et nom + ville', () => {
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

  it('garde un candidat plausible', () => {
    expect(prefilterReason(one({}), input)).toBeNull();
  });

  it('écarte un établissement fermé, hors zone ou hors type', () => {
    expect(prefilterReason(one({ closed: true }), input)).toBe('Fermé selon OpenStreetMap');
    expect(prefilterReason(one({ latitude: 48.85, longitude: 2.35 }), input)).toBe(
      'Hors de la zone',
    );
    expect(prefilterReason(one({ entityType: 'venue' }), input)).toMatch(/vise des studios/);
  });

  it('écarte un studio de radio et une fiche Overture peu sûre', () => {
    expect(prefilterReason(one({ name: 'Radio Campus Lyon' }), input)).toBe(
      'Studio de radio ou de télévision',
    );
    expect(
      prefilterReason(one({ source: 'overture', externalId: 'g', confidence: 0.2 }), input),
    ).toBe('Confiance Overture trop faible');
  });
});

describe('candidateScore', () => {
  it('favorise les candidats trouvés par plusieurs sources, avec site et téléphone', () => {
    const [single] = mergeRecords([record({ source: 'sirene', externalId: '1' })]);
    const [rich] = mergeRecords([
      record({ website: 'https://bleu.fr', phone: '+33478000000' }),
      record({ source: 'overture', externalId: 'g', website: 'https://bleu.fr', confidence: 0.9 }),
    ]);
    expect(candidateScore(rich!)).toBeGreaterThan(candidateScore(single!));
  });
});
