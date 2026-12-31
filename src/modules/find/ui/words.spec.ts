import { describe, expect, it } from 'vitest';

import '../../../testing/trade';

import type { DiscoveryItem, DiscoverySearchSummary } from '../shared/types';
import { isToSort } from './triage/queue';
import {
  byAttention,
  checkingCost,
  countsAfter,
  foundText,
  isSpent,
  outcomeText,
  progressShare,
  progressText,
  stateOf,
  toSort,
} from './words';

const none: DiscoverySearchSummary['counts'] = {
  total: 0,
  pending: 0,
  accepted: 0,
  rejected: 0,
  duplicate: 0,
  blocked: 0,
  qualified: 0,
  toReview: 0,
  notQualified: 0,
  verifying: 0,
};
const search = (
  status: DiscoverySearchSummary['status'],
  counts: Partial<DiscoverySearchSummary['counts']> = {},
  progress: string | null = null,
) => ({ status, progress, counts: { ...none, ...counts } });
const item = (
  status: DiscoveryItem['status'],
  verdict: string | null,
  verifyState: DiscoveryItem['verifyState'] = 'done',
) =>
  ({
    status,
    verifyState,
    qualification: verdict && { status: verdict, reasons: [] },
  }) as unknown as DiscoveryItem;

describe('stateOf', () => {
  it('dit où en est une recherche, et si un geste est attendu', () => {
    expect(stateOf(search('draft'))).toEqual({ text: 'Plan à relire', waiting: true });
    expect(stateOf(search('running', { qualified: 8 }))).toEqual({
      text: 'Je cherche, 8 trouvés',
      waiting: false,
    });
    expect(stateOf(search('done', { total: 20, pending: 15, notQualified: 3 })).text).toBe(
      '12 lieux à trier',
    );
    expect(
      stateOf(search('done', { total: 20, pending: 3, notQualified: 3, accepted: 14 })),
    ).toEqual({ text: '14 gardés', waiting: false });
    expect(stateOf(search('interrupted')).text).toBe('Arrêtée avant la fin');
    expect(stateOf(search('done')).text).toBe('Rien trouvé');
  });

  it('ne compte pas à trier ce qui est encore en vérification', () => {
    expect(stateOf(search('running', { pending: 5, verifying: 5 })).waiting).toBe(false);
  });

  it('distingue attendre son tour, chercher et relire', () => {
    expect(stateOf(search('queued', { qualified: 8 }, 'En attente')).text).toBe(
      'Je m’y mets bientôt',
    );
    expect(
      stateOf(search('running', { qualified: 8 }, 'Revérification : vérification 1 / 3')).text,
    ).toBe('Je revérifie');
  });
});

describe('byAttention', () => {
  it('met ce qui attend un geste devant, sans mélanger le reste', () => {
    const sorted = byAttention([
      { id: 1, ...search('done', { accepted: 2, total: 2 }) },
      { id: 2, ...search('running') },
      { id: 3, ...search('draft') },
      { id: 4, ...search('done', { pending: 2 }) },
    ]);
    expect(sorted.map(({ id }) => id)).toEqual([3, 4, 2, 1]);
  });
});

describe('progressShare', () => {
  const share = (qualified: number, progress: string | null = null) =>
    progressShare({ ...search('running', { qualified }, progress), targetCount: 20 });

  it('compte ce qui correspond, et les lieux relus quand il ne fait que relire', () => {
    expect(share(5, 'Tour 2 : vérification 3 / 12')).toBe(0.25);
    expect(share(24)).toBe(1);
    expect(share(5, 'Revérification : vérification 3 / 4')).toBe(0.75);
  });
});

describe('progressText et outcomeText', () => {
  const running = (progress: string) => ({ status: 'running' as const, progress });

  it('parle à la première personne', () => {
    expect(progressText(running('Tour 2 : vérification 3 / 12'), false)).toBe(
      'Je vérifie ce que j’ai trouvé : 3 sur 12.',
    );
    expect(progressText(running('Revérification : vérification 0 / 4'), false)).toBe(
      'Je revérifie : 0 sur 4.',
    );
    expect(progressText(running('Tour 2 : recherche de candidats (8 / 25 trouvés)'), false)).toBe(
      'Je cherche des lieux qui correspondent.',
    );
    expect(progressText({ status: 'queued', progress: 'En attente' }, false)).toBe(
      'Je m’y mets dès que j’ai les mains libres.',
    );
  });

  it('s’arrête même quand le serveur écrit autre chose entre-temps', () => {
    expect(progressText(running('Tour 2 : vérification 3 / 12'), true)).toBe(
      'Je finis ce que je lis et je m’arrête.',
    );
    expect(progressText({ status: 'queued', progress: 'Arrêt demandé…' }, true)).toBe(
      'D’accord, je ne m’y mets pas.',
    );
  });

  it('dit pourquoi il s’est arrêté', () => {
    const ended = { status: 'done' as const, error: null, progress: null, targetCount: 25 };
    expect(outcomeText(ended)).toBeNull();
    expect(
      outcomeText({ ...ended, progress: 'Objectif non atteint : 8 sur 25 (plus de nouveaux…).' }),
    ).toContain('J’en ai 8 sur les 25 demandés');
    expect(
      outcomeText({
        ...ended,
        status: 'stopped_budget',
        error: 'Plafond de la recherche atteint (3,00 $ dépensés sur 3,00 $).',
      }),
    ).toContain('tout ce que tu m’avais donné');
    expect(
      outcomeText({ ...ended, status: 'stopped_budget', error: 'Budget IA du mois atteint…' }),
    ).toBe('Le budget du mois est dépensé, je m’arrête là.');
    expect(outcomeText({ ...ended, status: 'error', error: 'Clé API refusée' })).toBe(
      'Clé API refusée',
    );
  });
});

describe('foundText', () => {
  it('compte ce qui a été lu, pas ce qui a été trouvé', () => {
    expect(
      foundText([
        item('pending', 'qualifie'),
        item('accepted', 'qualifie'),
        item('pending', 'non_qualifie'),
        item('pending', null, 'queued'),
        item('duplicate', null),
      ]),
    ).toBe('J’ai regardé 3 lieux, 2 correspondent.');
  });

  it('ne dit pas « aucun ne correspond » quand il n’en sait rien', () => {
    expect(foundText([])).toContain('Je n’ai rien trouvé');
    expect(foundText([item('duplicate', null), item('blocked', null)])).toBe(
      'Je n’ai trouvé que des lieux que tu connais déjà.',
    );
    expect(foundText([item('pending', null, 'queued'), item('pending', null, 'error')])).toBe(
      'J’ai trouvé 2 lieux, sans pouvoir les vérifier.',
    );
    expect(foundText([item('pending', 'a_verifier'), item('pending', 'non_qualifie')])).toBe(
      'J’ai regardé 2 lieux, sans être sûr qu’un seul corresponde.',
    );
    expect(foundText([item('pending', 'non_qualifie')])).toBe(
      'J’ai regardé 1 lieu, il ne correspond pas.',
    );
  });
});

describe('countsAfter', () => {
  it('suit une décision que le serveur ne connaît pas encore', () => {
    const counts = countsAfter({ ...none, total: 3, pending: 3, qualified: 1 }, [
      item('accepted', 'qualifie'),
      item('pending', 'a_verifier'),
      item('rejected', 'non_qualifie'),
    ]);
    expect(counts).toMatchObject({
      total: 3,
      pending: 1,
      accepted: 1,
      rejected: 1,
      qualified: 1,
      toReview: 1,
      notQualified: 0,
    });
  });

  it('laisse à trier les mêmes lieux que la file, même après un arrêt', () => {
    const items = [
      item('pending', 'qualifie'),
      item('pending', null, 'error'),
      // Pas encore relu, déjà gardé en cours de vérification, et relu alors qu'il ne convenait pas
      item('pending', null, 'queued'),
      item('accepted', null, 'running'),
      item('pending', 'non_qualifie', 'queued'),
    ];
    expect(toSort(countsAfter({ ...none, verifying: 3 }, items))).toBe(2);
    expect(items.filter(isToSort)).toHaveLength(2);
  });
});

describe('isSpent', () => {
  const spent = (costUsd: number, capUsd: number, error: string | null) =>
    isSpent({
      status: error ? 'stopped_budget' : 'stopped',
      error,
      costUsd,
      // 10 centimes par lieu
      estimate: { capUsd, highUsd: 4, candidates: 40 },
    } as Parameters<typeof isSpent>[0]);

  it('compare ce qui est dépensé au maximum fixé', () => {
    expect(spent(3.02, 3, null)).toBe(true);
    expect(spent(2.9, 3, null)).toBe(false);
  });

  it('attend de quoi payer la suite quand le serveur s’est arrêté juste avant le maximum', () => {
    const reached = 'Plafond de la recherche atteint (2,90 $ dépensés sur 3,00 $).';
    expect(spent(2.9, 3, reached)).toBe(true);
    expect(spent(2.9, 5, reached)).toBe(false);
  });
});

describe('checkingCost', () => {
  it('compte au tarif annoncé pour la recherche', () => {
    expect(checkingCost({ highUsd: 4, candidates: 40 }, 3)).toBeCloseTo(0.3);
    expect(checkingCost({ highUsd: 4, candidates: 0 }, 1)).toBe(4);
  });
});
