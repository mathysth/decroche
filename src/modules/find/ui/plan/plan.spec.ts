import { describe, expect, it } from 'vitest';

import '../../../../testing/trade';

import type { DiscoveryPlan } from '../../shared/types';
import { cleanPlan, headFacts, otherColumns, withUsualColumns, withWish } from './plan';

const plan = (extra: Partial<DiscoveryPlan> = {}): DiscoveryPlan => ({
  entityType: 'venue',
  geography: 'Lyon',
  countries: ['FR'],
  criteria: ['Accueille 100 à 300 personnes'],
  enrichments: [{ key: 'salles', label: 'Nombre de salles estimé', description: '' }],
  searchQueries: ['château mariage Lyon'],
  ...extra,
});

describe('withUsualColumns', () => {
  it('demande la capacité et le prix d’un lieu', () => {
    const keys = withUsualColumns(plan()).enrichments.map(({ key }) => key);
    expect(keys).toEqual(['salles', 'capacite', 'prix']);
  });

  it('ne double pas une colonne déjà prévue, et laisse les studios tranquilles', () => {
    const known = plan({
      enrichments: [
        { key: 'jauge', label: 'Jauge debout', description: '' },
        { key: 'tarif_journee', label: 'Tarif journée', description: '' },
      ],
    });
    expect(withUsualColumns(known)).toBe(known);
    const studios = plan({ entityType: 'studio' });
    expect(withUsualColumns(studios)).toBe(studios);
  });

  it('respecte la limite du serveur', () => {
    const columns = Array.from({ length: 7 }, (_, i) => ({
      key: `c${i}`,
      label: `Colonne ${i}`,
      description: '',
    }));
    expect(withUsualColumns(plan({ enrichments: columns })).enrichments).toHaveLength(8);
  });
});

describe('headFacts', () => {
  it('lit la valeur dans la bonne colonne', () => {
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

describe('cleanPlan et withWish', () => {
  it('retire les lignes vides et refuse un plan sans critère', () => {
    expect(cleanPlan(plan({ criteria: [' ', 'A un parc '] }))?.criteria).toEqual(['A un parc']);
    expect(cleanPlan(plan({ criteria: ['  '] }))).toBeNull();
  });

  it('ajoute une demande comme critère, une seule fois', () => {
    expect(withWish(plan(), ' Avec un parc ').criteria).toEqual([
      'Accueille 100 à 300 personnes',
      'Avec un parc',
    ]);
    const same = plan();
    expect(withWish(same, '  ')).toBe(same);
    expect(withWish(same, 'Accueille 100 à 300 personnes')).toBe(same);
  });
});
