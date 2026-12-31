import { describe, expect, it } from 'vitest';

import { fieldLabel, valueText } from './values';

describe('valueText', () => {
  it('ne montre jamais de JSON', () => {
    expect(valueText({ field: 'status' }, 'sold')).toBe('Vendu');
    expect(valueText({ field: 'depositPercent' }, 30)).toBe('30 %');
    expect(
      valueText({ field: 'lines' }, [
        { productId: null, label: 'Site', description: null, amountCents: 50000, billing: 'once' },
      ]),
    ).toMatch(/^Site : 500.€, une fois$/);
  });

  it('est vide quand il n’y avait rien', () => {
    expect(valueText({ field: 'notes' }, null)).toBe('');
    expect(valueText({ field: 'lines' }, [])).toBe('');
  });
});

it('donne un nom lisible à chaque champ', () => {
  expect(fieldLabel('soldOn')).toBe('Date de vente');
});
