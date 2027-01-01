import { describe, expect, it } from 'vitest';

import { blockedBy, recognisedBy } from './reasons';

describe('recognisedBy', () => {
  it('says what an imported row was recognized as, without the client’s number', () => {
    expect(recognisedBy('same website (alma.fr), client no. 12')).toBe('website alma.fr');
    expect(recognisedBy('same email (a@alma.fr)')).toBe('email a@alma.fr');
  });
});

describe('blockedBy', () => {
  it('says what each rule blocks, and why', () => {
    expect(blockedBy('email a@alma.fr, domain alma.fr (said no)')).toBe(
      'email a@alma.fr, website alma.fr (said no)',
    );
    expect(blockedBy('SIRET 12345678900011')).toBe('SIRET 12345678900011');
  });
});
