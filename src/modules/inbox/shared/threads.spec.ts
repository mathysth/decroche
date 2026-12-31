import { describe, expect, it } from 'vitest';

import { threadsOf } from './threads.js';

const mail = (messageId: string, ...references: string[]) => ({ messageId, references });

describe('threadsOf', () => {
  it('réunit un message et ses réponses, même quand l’original manque', () => {
    expect(threadsOf([mail('<c>', '<a>', '<b>'), mail('<x>'), mail('<b>', '<a>')])).toEqual([
      0, 1, 0,
    ]);
  });

  it('rejoint deux morceaux reliés après coup', () => {
    expect(threadsOf([mail('<a>'), mail('<b>'), mail('<c>', '<a>', '<b>')])).toEqual([0, 0, 0]);
  });

  it('garde séparés deux échanges avec la même personne, et les messages sans identifiant', () => {
    expect(threadsOf([mail('<a>'), mail('<b>'), mail(''), mail('')])).toEqual([0, 1, 2, 3]);
  });
});
