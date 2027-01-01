import { describe, expect, it } from 'vitest';

import { fieldLabel, valueText } from './values';

describe('valueText', () => {
  it('never shows JSON', () => {
    expect(valueText({ field: 'status' }, 'sold')).toBe('Sold');
    expect(valueText({ field: 'depositPercent' }, 30)).toBe('30 %');
    expect(
      valueText({ field: 'lines' }, [
        {
          productId: null,
          label: 'Website',
          description: null,
          amountCents: 50000,
          billing: 'once',
        },
      ]),
    ).toMatch(/^Website : 500.€, once$/);
  });

  it('is empty when there was nothing', () => {
    expect(valueText({ field: 'notes' }, null)).toBe('');
    expect(valueText({ field: 'lines' }, [])).toBe('');
  });
});

it('gives each field a readable name', () => {
  expect(fieldLabel('soldOn')).toBe('Sale date');
});
