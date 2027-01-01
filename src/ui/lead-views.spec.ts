import { expect, it } from 'vitest';

import '../testing/trade';

import type { LeadSummary } from '../shared/types';
import { EMPTY_FILTERS, ViewFiltersSchema, type ViewFilters } from '../shared/views';
import { at, lead as summary, NOW } from './lead-fixture';
import { countForView, hasOwnWebsite, matchesView, sameFilters } from './lead-views';

it('trouve les prospects à qui on compte vendre un des produits choisis', () => {
  const lead = (productIds: number[] | null) =>
    ({ salesPlan: productIds && { productIds } }) as unknown as LeadSummary;
  const filters = { ...EMPTY_FILTERS, products: [2, 3] };
  expect(matchesView(lead([1, 2]), filters)).toBe(true);
  expect(matchesView(lead([1]), filters)).toBe(false);
  expect(matchesView(lead(null), filters)).toBe(false);
  expect(matchesView(lead(null), EMPTY_FILTERS)).toBe(true);
  expect(matchesView(lead(null), { ...EMPTY_FILTERS, link: 'sent' })).toBe(false);
  expect(matchesView(lead(null), { ...EMPTY_FILTERS, link: 'not_sent' })).toBe(true);
});

it('sépare les produits déjà faits de ceux qui restent à remplir', () => {
  const lead = (values?: Record<string, string>) =>
    ({ salesPlan: { productIds: [2], values } }) as unknown as LeadSummary;
  const filled = { ...EMPTY_FILTERS, productFields: ['2/website-link/filled'] };
  const empty = { ...EMPTY_FILTERS, productFields: ['2/website-link/empty'] };
  const online = lead({ 'website-link': 'https://halle.fr' });
  expect([matchesView(online, filled), matchesView(online, empty)]).toEqual([true, false]);
  for (const flagged of [lead(), lead({ 'website-link': ' ' })])
    expect([matchesView(flagged, filled), matchesView(flagged, empty)]).toEqual([false, true]);
  // Without this product, nothing to fill in
  expect(matchesView({ salesPlan: null } as unknown as LeadSummary, empty)).toBe(false);
});

it('retrouve un client intéressé, à rappeler, avec un site internet', () => {
  const filters = {
    ...EMPTY_FILTERS,
    statuses: ['interesse'],
    todos: ['callback' as const],
    website: 'with' as const,
  };
  const wanted = {
    status: 'interesse',
    nextActionAt: at(25),
    website: 'https://studio-test.fr',
  } as const;
  expect(matchesView(summary(wanted), filters, NOW)).toBe(true);
  expect(matchesView(summary({ ...wanted, website: null }), filters, NOW)).toBe(false);
  expect(matchesView(summary({ ...wanted, nextActionAt: null }), filters, NOW)).toBe(false);
  // Also waiting for an email doesn't remove them from the clients to call back
  const both = summary({ ...wanted, emailDueAt: at(20) });
  expect(matchesView(both, filters, NOW)).toBe(true);
  expect(matchesView(both, { ...filters, todos: ['callback', 'email'] }, NOW)).toBe(true);
});

it('ne prend pas une page Instagram pour un site internet', () => {
  expect(hasOwnWebsite({ website: 'https://www.instagram.com/studio' })).toBe(false);
  expect(hasOwnWebsite({ website: 'https://studio-test.fr' })).toBe(true);
});

it('compte les fiches trouvées par une recherche IA, sans celles supprimées depuis', () => {
  const list = [summary({ id: 1 }), summary({ id: 2 }), summary({ id: 3 })];
  const ai = {
    query: 'salles avec jardin',
    mode: 'records' as const,
    at: NOW.toISOString(),
    matches: [1, 3, 99].map((id) => ({ id, reason: '' })),
    reviewed: 3,
    available: 3,
  };
  expect(countForView(list, { filters: EMPTY_FILTERS, ai })).toBe(2);
  expect(countForView(list, { filters: EMPTY_FILTERS, ai: null })).toBe(3);
});

it('écarte ceux qui ont une des valeurs exclues, et se cumule avec les autres filtres', () => {
  const except = (excluded: Partial<ViewFilters['excluded']>, more: Partial<ViewFilters> = {}) => ({
    ...EMPTY_FILTERS,
    ...more,
    excluded: { ...EMPTY_FILTERS.excluded, ...excluded },
  });
  const lyon = summary({ city: 'Lyon', tagIds: [1, 2] });
  const paris = summary({ city: 'Paris', tagIds: [2] });
  const kept = (filters: ViewFilters) =>
    [lyon, paris].filter((lead) => matchesView(lead, filters, NOW)).map(({ city }) => city);
  expect(kept(except({ cities: ['Lyon'] }))).toEqual(['Paris']);
  expect(kept(except({ tags: [1, 3] }))).toEqual(['Paris']);
  expect(kept(except({ tags: [1] }, { tags: [2] }))).toEqual(['Paris']);
  expect(kept(except({ cities: ['Lyon', 'Paris'] }))).toEqual([]);
  // Nobody received an email: “never opened” excludes no one
  expect(kept(except({ opened: ['no'] }))).toEqual(['Lyon', 'Paris']);
  // Module off: no effect
  expect(kept(except({ modules: { 'gone:choice': [1] } }))).toEqual(['Lyon', 'Paris']);
  expect(sameFilters(except({ tags: [1, 2] }), except({ tags: [2, 1] }))).toBe(true);
  expect(sameFilters(except({ tags: [1] }), EMPTY_FILTERS)).toBe(false);
});

it('ouvre une vue enregistrée avant les exclusions', () => {
  const { excluded, ...old } = EMPTY_FILTERS;
  expect(ViewFiltersSchema.parse(old).excluded).toEqual(excluded);
});
