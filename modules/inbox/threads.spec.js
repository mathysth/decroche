import { describe, expect, it } from 'vitest';

import { threadsOf } from './threads.js';

const mail = (messageId, ...references) => ({ messageId, references });

describe('threadsOf', () => {
  it('groups a message and its replies, even when the original is missing', () => {
    expect(threadsOf([mail('<c>', '<a>', '<b>'), mail('<x>'), mail('<b>', '<a>')])).toEqual([
      0, 1, 0,
    ]);
  });

  it('joins two pieces linked afterwards', () => {
    expect(threadsOf([mail('<a>'), mail('<b>'), mail('<c>', '<a>', '<b>')])).toEqual([0, 0, 0]);
  });

  it('keeps two exchanges with the same person apart, and messages without an id', () => {
    expect(threadsOf([mail('<a>'), mail('<b>'), mail(''), mail('')])).toEqual([0, 1, 2, 3]);
  });
});
