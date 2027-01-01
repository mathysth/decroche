import { describe, expect, it } from 'vitest';

import { blockedBy, recognisedBy } from './reasons';

describe('recognisedBy', () => {
  it('says what an imported row was recognized as, without the client’s number', () => {
    expect(recognisedBy('same website (alma.fr), client no. 12')).toBe('site alma.fr');
    expect(recognisedBy('same email (a@alma.fr)')).toBe('e-mail a@alma.fr');
  });
});

describe('blockedBy', () => {
  it('says what each rule blocks, and why', () => {
    expect(blockedBy('e-mail a@alma.fr, domaine alma.fr (a dit non)')).toBe(
      'e-mail a@alma.fr, site alma.fr (a dit non)',
    );
    expect(blockedBy('SIRET 12345678900011')).toBe('SIRET 12345678900011');
  });
});
