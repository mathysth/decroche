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
  criteria: ['Compte au moins 2 salles', 'compte au moins 2 salles !', '', 'Situé à Lyon'],
  enrichments: [
    { key: 'Parking', label: 'Parking', description: 'Places de parking' },
    { key: 'salles', label: 'Doublon', description: '' },
  ],
  searchQueries: ['studio répétition Lyon', 'Studio répétition Lyon', 'rehearsal studio Lyon'],
};

describe('normalizePlan', () => {
  const plan = normalizePlan(basePlan);

  it('dédoublonne et nettoie les critères et les requêtes', () => {
    expect(plan.criteria).toEqual(['Compte au moins 2 salles', 'Situé à Lyon']);
    expect(plan.searchQueries).toEqual(['studio répétition Lyon', 'rehearsal studio Lyon']);
    expect(plan.geography).toBe('Lyon');
  });

  it('garde des codes pays ISO en majuscules, sans doublon', () => {
    expect(plan.countries).toEqual(['FR']);
  });

  it('met toujours les colonnes par défaut en premier et refuse les clés en double', () => {
    expect(plan.enrichments.map((e) => e.key)).toEqual([
      ...defaultEnrichments().map((e) => e.key),
      'parking',
    ]);
  });

  it('borne le nombre de critères', () => {
    const many = normalizePlan({
      ...basePlan,
      criteria: Array.from({ length: 20 }, (_, i) => `Critère ${i}`),
    });
    expect(many.criteria).toHaveLength(8);
  });
});

it('enrichmentKey produit une clé snake_case', () => {
  expect(enrichmentKey('Capacité (places)')).toBe('capacite_places');
  expect(enrichmentKey('!!!')).toBe('colonne');
});

it('clampTarget borne l’objectif entre 1 et 100', () => {
  expect(clampTarget(0)).toBe(1);
  expect(clampTarget(25.4)).toBe(25);
  expect(clampTarget(1000)).toBe(100);
});

describe('candidateKeys et dedupeCandidates', () => {
  it('donne les clés site, téléphone et nom + ville', () => {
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

  it('écarte les doublons par domaine, téléphone ou nom + ville, entre eux et avec les connus', () => {
    const known = new Set(['site:deja.fr']);
    const { fresh, duplicates } = dedupeCandidates(
      [
        { name: 'A', website: 'https://studio-a.fr' },
        { name: 'A bis', website: 'http://www.studio-a.fr/contact' },
        { name: 'Déjà', website: 'deja.fr' },
        { name: 'Studio B', city: 'Lyon' },
        { name: 'studio b', city: 'lyon', website: 'https://autre.fr' },
        { name: 'Studio B', city: 'Paris' },
      ],
      known,
    );
    expect(fresh.map((c) => c.name)).toEqual(['A', 'Studio B', 'Studio B']);
    expect(duplicates.map((c) => c.name)).toEqual(['A bis', 'Déjà', 'studio b']);
    expect(known.has('site:studio-a.fr')).toBe(true);
  });

  it('distingue deux pages Facebook différentes', () => {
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
    'pas une url',
  ]);

  it('normalise les URL (schéma, www, / final, ancre)', () => {
    expect(normalizeSourceUrl('HTTP://WWW.Studio.fr/Tarifs/#prix')).toBe('studio.fr/Tarifs');
    expect(normalizeSourceUrl('pas une url')).toBeNull();
  });

  it('reconnaît une URL vue (les paramètres de requête ne comptent pas)', () => {
    expect(wasSeen('http://studio.fr/tarifs', seen)).toBe(true);
    expect(wasSeen('https://annuaire.fr/liste', seen)).toBe(true);
    expect(wasSeen('https://annuaire.fr/liste?page=3', seen)).toBe(true);
    expect(wasSeen('https://studio.fr/contact', seen)).toBe(false);
  });

  it('retire les sources inventées et les doublons', () => {
    expect(
      keepSeenSources(
        ['https://studio.fr/tarifs', 'https://www.studio.fr/tarifs/', 'https://invente.fr/page'],
        seen,
      ),
    ).toEqual(['https://studio.fr/tarifs']);
  });

  it('liste les hôtes vus', () => {
    expect([...seenHosts(seen)].sort()).toEqual(['annuaire.fr', 'studio.fr']);
  });
});

describe('alignCriteria', () => {
  const criteria = ['Compte au moins 2 salles', 'Situé à Lyon', 'En activité'];

  it('remet les verdicts dans l’ordre des critères, par texte puis par position', () => {
    const aligned = alignCriteria(criteria, [
      { criterion: 'situé à Lyon', verdict: 'yes', evidence: 'Adresse à Lyon 7e', sources: [] },
      { criterion: 'Autre texte', verdict: 'no', evidence: 'Une seule salle', sources: [] },
    ]);
    expect(aligned.map((r) => [r.criterion, r.verdict])).toEqual([
      ['Compte au moins 2 salles', 'no'],
      ['Situé à Lyon', 'yes'],
      ['En activité', 'unclear'],
    ]);
  });

  it('marque « unclear » un critère sans verdict', () => {
    const aligned = alignCriteria(['A'], []);
    expect(aligned[0]).toEqual({
      criterion: 'A',
      verdict: 'unclear',
      evidence: 'Non vérifié',
      sources: [],
    });
  });
});

describe('aggregateFit', () => {
  it('garde le score de Claude quand tout est conforme', () => {
    expect(aggregateFit([{ verdict: 'yes' }, { verdict: 'yes' }], 85)).toEqual({
      score: 85,
      yes: 2,
      no: 0,
      unclear: 0,
      qualifies: true,
    });
  });

  it('plafonne à 30 et disqualifie dès qu’un critère est contredit', () => {
    const fit = aggregateFit([{ verdict: 'yes' }, { verdict: 'no' }], 90);
    expect(fit.score).toBe(30);
    expect(fit.qualifies).toBe(false);
  });

  it('baisse le score selon la part d’incertains (20 % au plus)', () => {
    expect(aggregateFit([{ verdict: 'unclear' }, { verdict: 'yes' }], 80).score).toBe(72);
    expect(aggregateFit([{ verdict: 'unclear' }], 100).score).toBe(80);
  });

  it('borne un score hors limites ou illisible', () => {
    expect(aggregateFit([{ verdict: 'yes' }], 250).score).toBe(100);
    expect(aggregateFit([{ verdict: 'yes' }], Number.NaN).score).toBe(0);
  });
});

describe('buildExclusionText', () => {
  it('liste les domaines puis les noms sans site', () => {
    expect(
      buildExclusionText([
        { name: 'A', domain: 'a.fr', city: 'Lyon' },
        { name: 'A2', domain: 'a.fr', city: 'Lyon' },
        { name: 'B', domain: null, city: 'Lyon' },
        { name: 'C', domain: null, city: null },
      ]),
    ).toBe('- a.fr\n- B (Lyon)\n- C');
  });

  it('borne la liste et dit combien restent', () => {
    const found = Array.from({ length: 5 }, (_, i) => ({
      name: `S${i}`,
      domain: `s${i}.fr`,
      city: null,
    }));
    expect(buildExclusionText(found, 2)).toBe('- s0.fr\n- s1.fr\n(et 3 autres déjà trouvés)');
  });

  it('le dit quand rien n’a été trouvé', () => {
    expect(buildExclusionText([])).toBe('Aucun établissement trouvé pour l’instant.');
  });
});

it('discoveryBatchSize demande entre 5 et 15 candidats', () => {
  expect(discoveryBatchSize(1)).toBe(5);
  expect(discoveryBatchSize(8)).toBe(12);
  expect(discoveryBatchSize(40)).toBe(15);
});

describe('budget', () => {
  it('canAfford garde la réserve d’un appel sous le plafond', () => {
    expect(canAfford(4.5, 5, 0.4)).toBe(true);
    expect(canAfford(4.7, 5, 0.4)).toBe(false);
    expect(canAfford(5, 5, 0)).toBe(true);
  });

  it('effectiveCapUsd prend le plafond de la recherche, sinon le plafond par défaut', () => {
    expect(effectiveCapUsd(null, 5)).toBe(5);
    expect(effectiveCapUsd(12, 5)).toBe(12);
    expect(effectiveCapUsd(0.5, 5)).toBe(0.5);
  });

  it('estimateSearchCost grandit avec l’objectif et compte les recherches web', () => {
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
    // Une moitié des candidats vérifiés est qualifiée (QUALIFY_RATE)
    expect(small.candidates).toBe(10);
    expect(large.candidates).toBe(50);
    expect(large.highUsd).toBeGreaterThan(small.highUsd);
    expect(large.lowUsd).toBeLessThan(large.highUsd);
    // 5 tours × 8 recherches + 50 vérifications × 2 recherches
    expect(large.webSearches).toBe(5 * 8 + 50 * 2);
    expect(large.capUsd).toBe(5);
    expect(large.capIsCustom).toBe(false);
  });
});

describe('findOriginQuery', () => {
  const queries = [
    {
      query: 'studio répétition Lyon',
      urls: ['https://www.annuaire.fr/lyon', 'https://studio-b.fr/'],
    },
    { query: 'local de répète Villeurbanne', urls: ['https://c.fr/tarifs'] },
  ];

  it('retrouve la requête qui a fait apparaître une source ou le site du candidat', () => {
    expect(findOriginQuery(['https://annuaire.fr/lyon'], null, queries)).toBe(
      'studio répétition Lyon',
    );
    expect(findOriginQuery([], 'https://c.fr', queries)).toBe('local de répète Villeurbanne');
    expect(findOriginQuery(['https://d.fr/'], 'https://d.fr', queries)).toBeNull();
  });
});
