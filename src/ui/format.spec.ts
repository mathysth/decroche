import { describe, expect, it } from 'vitest';

import { grouped, inWords } from './format';

describe('inWords', () => {
  it('énumère comme on parle', () => {
    expect(inWords([])).toBe('');
    expect(inWords(['le nom'])).toBe('le nom');
    expect(inWords(['le nom', 'le site', 'la ville'])).toBe('le nom, le site et la ville');
  });
});

describe('grouped', () => {
  it('sépare les milliers, et seulement eux', () => {
    expect(grouped('4812 lignes')).toMatch(/^4\s812 lignes$/);
    expect(grouped('128 lignes')).toBe('128 lignes');
  });
});
