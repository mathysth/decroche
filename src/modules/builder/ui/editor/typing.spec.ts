import { describe, expect, it } from 'vitest';

import { leftUnder } from './typing';

describe('leftUnder', () => {
  const old = 'one\ntwo\nthree';

  it('keeps the lines the new text has not reached', () => {
    expect(leftUnder(old, '')).toBe('\ntwo\nthree');
    expect(leftUnder(old, 'ONE, longer')).toBe('\ntwo\nthree');
    expect(leftUnder(old, 'ONE\nTW')).toBe('\nthree');
  });

  it('leaves nothing once the new text has as many lines', () => {
    expect(leftUnder(old, 'ONE\nTWO\nTHR')).toBe('');
    expect(leftUnder(old, 'a\nb\nc\nd\ne')).toBe('');
    expect(leftUnder('', 'new\nfile')).toBe('');
  });
});
