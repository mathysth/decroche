import { describe, expect, it } from 'vitest';

import { grouped, inWords } from './format';

describe('inWords', () => {
  it('lists items the way you’d say them', () => {
    expect(inWords([])).toBe('');
    expect(inWords(['the name'])).toBe('the name');
    expect(inWords(['the name', 'the website', 'la ville'])).toBe(
      'the name, the website and the city',
    );
  });
});

describe('grouped', () => {
  it('separates thousands, and only them', () => {
    expect(grouped('4812 rows')).toMatch(/^4\s812 rows$/);
    expect(grouped('128 rows')).toBe('128 rows');
  });
});
