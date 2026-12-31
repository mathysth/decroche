import { describe, expect, it } from 'vitest';

import { blockedBy, recognisedBy } from './reasons';

describe('recognisedBy', () => {
  it('dit à quoi une ligne importée a été reconnue, sans le numéro du client', () => {
    expect(recognisedBy('même site (alma.fr), prospect n° 12')).toBe('site alma.fr');
    expect(recognisedBy('même e-mail (a@alma.fr)')).toBe('e-mail a@alma.fr');
  });
});

describe('blockedBy', () => {
  it('dit ce que chaque règle bloque, et pourquoi', () => {
    expect(blockedBy('e-mail a@alma.fr, domaine alma.fr (a dit non)')).toBe(
      'e-mail a@alma.fr, site alma.fr (a dit non)',
    );
    expect(blockedBy('SIRET 12345678900011')).toBe('SIRET 12345678900011');
  });
});
