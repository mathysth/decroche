import { describe, expect, it } from 'vitest';

import '../../../testing/trade';

import type { RefusalRow, RefusalsOverview, RefusalTheme } from '../shared/refusals';
import {
  emptyTitle,
  EVERYTHING,
  filtersOf,
  headline,
  mainReason,
  queryOf,
  reasonsOf,
  voicesOf,
} from './reasons';

const theme = (id: number, slug: string, label: string): RefusalTheme => ({
  id,
  slug,
  label,
  description: '',
  status: 'active',
  solutionAvailable: false,
  solutionText: null,
  solutionAt: null,
  createdAt: '2026-12-19T10:00:00Z',
});
const THEMES = [
  theme(1, 'price', 'Prix, budget'),
  theme(2, 'already_equipped', 'Déjà équipé'),
  theme(3, 'other', 'Autre'),
];

/** `counts` : refus de la période et de la période d'avant, dans l'ordre des raisons */
function reasons(total: number, ...counts: [count: number, previous?: number][]) {
  return reasonsOf({
    filters: { period: '90d', activity: null, city: null, themeId: null },
    themes: THEMES,
    totalInPeriod: total,
    stats: counts.map(([count, previousCount = 0], index) => ({
      themeId: index + 1,
      count,
      recentCount: count,
      previousCount,
    })),
  });
}

describe('filtres dans l’adresse', () => {
  it('relit ce qu’il a écrit', () => {
    const filters = { period: '30d', activity: 'studio', city: 'Lyon', themeId: 4 } as const;
    expect(queryOf(filters)).toEqual({ period: '30d', activity: 'studio', city: 'Lyon', theme: 4 });
    expect(filtersOf({ period: '30d', activity: 'studio', city: 'Lyon', theme: '4' })).toEqual(
      filters,
    );
  });

  it('n’écrit pas ce qui est réglé par défaut et ignore ce qu’il ne connaît pas', () => {
    const byDefault = { period: '90d', activity: null, city: null, themeId: null } as const;
    expect(queryOf(byDefault)).toEqual({});
    expect(filtersOf({ period: '12d', activity: 'bar', city: ' ', theme: '-1' })).toEqual(
      byDefault,
    );
  });

  it('disent pourquoi il n’y a rien : jamais aucun refus, une période calme ou un filtre', () => {
    expect(emptyTitle(EVERYTHING)).toBe('Personne ne t’a encore dit non');
    expect(emptyTitle({ ...EVERYTHING, period: '90d' })).toBe('Aucun refus sur cette période');
    expect(emptyTitle({ ...EVERYTHING, city: 'Lyon' })).toBe('Aucun refus avec ces filtres');
  });
});

describe('raisons', () => {
  it('vont de la plus entendue à la moins entendue, avec leur part des refus', () => {
    const [first, second] = reasons(10, [2], [5], [1]);
    expect(first).toMatchObject({ label: 'Déjà équipé', count: 5, share: 0.5 });
    expect(second).toMatchObject({ label: 'Prix, budget', count: 2, share: 0.2 });
  });

  it('ne se comparent à la période d’avant que s’il y avait déjà des refus', () => {
    expect(reasons(3, [3])[0]?.trend).toBe('');
    const [heard, silent] = reasons(3, [3, 1], [0]);
    expect(heard?.trend).toBe('3 ces 90 derniers jours, 1 les 90 jours d’avant.');
    expect(silent?.trend).toBe('');
  });
});

describe('raisons comptées en clients', () => {
  const row = (id: number, leadId: number, ...themeIds: number[]) =>
    ({ id, leadId, themeIds }) as RefusalRow;
  const overview = {
    filters: EVERYTHING,
    themes: THEMES,
    stats: [],
    totalInPeriod: 4,
    // Le client 7 l'a dit deux fois, dont une sans raison claire ; le client 9 n'a rien expliqué
    rows: [row(4, 7, 3), row(3, 7, 1), row(2, 8, 1, 2), row(1, 9, 3)],
  } as unknown as RefusalsOverview;

  it('compte une personne une fois et met à part ceux qui n’ont rien expliqué', () => {
    const { voices, vague, people } = voicesOf(overview);
    expect(people).toBe(3);
    expect(voices.map(({ theme, count }) => [theme.slug, count])).toEqual([
      ['price', 2],
      ['already_equipped', 1],
    ]);
    expect(vague.map(({ leadId }) => leadId)).toEqual([9]);
  });
});

describe('réponse en une phrase', () => {
  it('nomme la raison qui passe devant les autres', () => {
    expect(headline(reasons(10, [2], [5]), 10)).toContain('Déjà équipé');
  });

  it('ne prend pas « Autre » pour une raison', () => {
    expect(mainReason(reasons(10, [2], [1], [7]))?.label).toBe('Prix, budget');
  });

  it('ne tranche pas entre deux raisons à égalité, ni sur un seul refus', () => {
    expect(mainReason(reasons(6, [3], [3]))).toBeNull();
    expect(headline(reasons(6, [3], [3]), 6)).toBe('6 clients t’ont dit non.');
    expect(headline(reasons(1, [1]), 1)).toBe('1 client t’a dit non.');
  });
});
