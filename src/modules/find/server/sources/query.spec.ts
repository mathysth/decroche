import { afterEach, describe, expect, it } from 'vitest';

import './builtin.js';

import { giveOwnKinds } from '../../../../testing/own-kinds.js';
import type { DiscoveryPlan, ResolvedArea } from '../../shared/types.js';
import { asKind } from '../business-types/store.js';
import { defaultSourcesConfig } from './config.js';
import { sourceQuery, wordsOfQueries } from './query.js';

const area: ResolvedArea = {
  query: 'Nantes',
  label: 'Nantes',
  bbox: [-1.64, 47.18, -1.47, 47.29],
  countryCode: 'FR',
  departements: ['44'],
  kind: 'city',
};
const plan = (more: Partial<DiscoveryPlan> = {}): DiscoveryPlan => ({
  entityType: 'business',
  geography: 'Nantes',
  countries: ['FR'],
  criteria: [],
  enrichments: [],
  searchQueries: ['garage automobile Nantes', 'annuaire garages Nantes', 'carrosserie à Nantes'],
  ...more,
});
const garage = asKind({
  id: 'my-garage',
  label: 'Garage',
  plural: 'Garages',
  words: ['garage', 'carrosserie'],
  osm: ['shop=car_repair'],
  naf: ['45.20A'],
  overture: [],
  google: null,
});
afterEach(() => giveOwnKinds());

describe('wordsOfQueries', () => {
  it('removes the city, the small words and the directories', () => {
    expect(wordsOfQueries(plan().searchQueries, 'Nantes')).toEqual([
      'garage automobile',
      'carrosserie',
    ]);
  });
});

describe('sourceQuery', () => {
  it('with no trade described, takes the words from the plan', () => {
    const query = sourceQuery(
      defaultSourcesConfig(),
      plan({
        terms: { words: ['garage'], osm: ['shop=car_repair'], naf: ['45.20A'], overture: [] },
      }),
      area,
    );
    expect(query.words).toEqual({ business: ['garage'] });
    expect(query.config.osm.tags.business).toEqual(['shop=car_repair']);
    expect(query.config.sirene.naf.map(({ code }) => code)).toEqual(['45.20A']);
    expect(query.queries).toEqual([{ text: 'garage', kind: 'business' }]);
  });

  it('an old plan, with no words of its own, gives those of its searches', () => {
    const { queries } = sourceQuery(defaultSourcesConfig(), plan(), area);
    expect(queries.map(({ text }) => text)).toEqual(['garage automobile', 'carrosserie']);
  });

  it('a type written in the settings describes the request instead of the plan', () => {
    giveOwnKinds(garage);
    const query = sourceQuery(
      defaultSourcesConfig(),
      plan({
        entityType: 'my-garage',
        terms: { words: ['other'], osm: [], naf: [], overture: [] },
      }),
      area,
    );
    expect(query.words).toEqual({ 'my-garage': ['garage', 'carrosserie'] });
    expect(query.config.osm.tags['my-garage']).toEqual(['shop=car_repair']);
    expect(query.queries.map(({ text }) => text)).toEqual(['garage', 'carrosserie']);
  });
});
