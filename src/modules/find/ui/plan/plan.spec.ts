import { describe, expect, it } from 'vitest';

import '../../../../testing/trade';

import type { DiscoveryPlan } from '../../shared/types';
import { cleanPlan, headFacts, otherColumns, withUsualColumns, withWish } from './plan';

const plan = (extra: Partial<DiscoveryPlan> = {}): DiscoveryPlan => ({
  entityType: 'venue',
  geography: 'Lyon',
  countries: ['FR'],
  criteria: ['Hosts 100 to 300 people'],
  enrichments: [{ key: 'salles', label: 'Estimated number of rooms', description: '' }],
  searchQueries: ['wedding venue Lyon'],
  ...extra,
});

describe('withUsualColumns', () => {
  it('asks for the capacity and price of a venue', () => {
    const keys = withUsualColumns(plan()).enrichments.map(({ key }) => key);
    expect(keys).toEqual(['salles', 'capacite', 'prix']);
  });

  it('doesn’t duplicate a column already planned, and leaves studios alone', () => {
    const known = plan({
      enrichments: [
        { key: 'jauge', label: 'Jauge debout', description: '' },
        { key: 'tarif_journee', label: 'Day rate', description: '' },
      ],
    });
    expect(withUsualColumns(known)).toBe(known);
    const studios = plan({ entityType: 'studio' });
    expect(withUsualColumns(studios)).toBe(studios);
  });

  it('respects the server limit', () => {
    const columns = Array.from({ length: 7 }, (_, i) => ({
      key: `c${i}`,
      label: `Colonne ${i}`,
      description: '',
    }));
    expect(withUsualColumns(plan({ enrichments: columns })).enrichments).toHaveLength(8);
  });
});

describe('headFacts', () => {
  it('reads the value in the right column', () => {
    const full = withUsualColumns(plan());
    const item = {
      enrichments: {
        capacite: { value: ' 250 assis ', sources: [] },
        prix: { value: null, sources: [] },
      },
    };
    expect(headFacts(item, full).map(({ key, value }) => [key, value])).toEqual([
      ['capacite', '250 assis'],
      ['prix', null],
    ]);
    expect(otherColumns(full).map(({ key }) => key)).toEqual(['salles']);
  });
});

describe('cleanPlan and withWish', () => {
  it('removes empty lines and refuses a plan with no criterion', () => {
    expect(cleanPlan(plan({ criteria: [' ', 'Has a garden '] }))?.criteria).toEqual([
      'Has a garden',
    ]);
    expect(cleanPlan(plan({ criteria: ['  '] }))).toBeNull();
  });

  it('adds a request as a criterion, only once', () => {
    expect(withWish(plan(), ' With a garden ').criteria).toEqual([
      'Hosts 100 to 300 people',
      'With a garden',
    ]);
    const same = plan();
    expect(withWish(same, '  ')).toBe(same);
    expect(withWish(same, 'Hosts 100 to 300 people')).toBe(same);
  });
});
