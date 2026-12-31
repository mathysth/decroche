import { describe, expect, it } from 'vitest';

import { journal } from './journal';

describe('journal des contrats', () => {
  it('écrit le client sur plusieurs lignes, sans ce qui manque', () => {
    expect(
      journal.fields?.contractClient?.text?.({ name: 'Alma', address: null, email: 'a@b.fr' }),
    ).toBe('Alma\na@b.fr');
  });
});
