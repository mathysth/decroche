import { describe, expect, it } from 'vitest';

import { linkScore, selectInternalLinks, type Anchor } from './links.js';

const anchors: Anchor[] = [
  { href: '/tarifs', text: 'Nos tarifs' },
  { href: 'https://studio.fr/salles/', text: 'Les salles' },
  { href: 'https://autre.fr/tarifs', text: 'Tarifs ailleurs' },
  { href: '/blog/article', text: 'Article' },
  { href: '#contact', text: 'Contact' },
  { href: 'mailto:a@studio.fr', text: 'Écrire' },
  { href: '/plaquette.pdf', text: 'Tarifs PDF' },
  { href: '/tarifs#haut', text: 'Tarifs' },
  { href: '/', text: 'Accueil' },
  { href: '/mentions-legales', text: 'Mentions légales' },
  { href: '/contact', text: 'Contact' },
];

describe('selectInternalLinks', () => {
  it('keeps the useful internal pages, without duplicates, most useful first', () => {
    expect(selectInternalLinks('https://www.studio.fr/', anchors)).toEqual([
      'https://www.studio.fr/mentions-legales',
      'https://www.studio.fr/tarifs',
      'https://studio.fr/salles/',
      'https://www.studio.fr/contact',
    ]);
  });

  it('respects the requested maximum', () => {
    expect(selectInternalLinks('https://www.studio.fr/', anchors, 2)).toHaveLength(2);
  });
});

describe('linkScore', () => {
  it('reads encoded paths and ignores accents', () => {
    expect(linkScore(new URL('https://x.fr/r%C3%A9servation'), '')).toBe(1);
    expect(linkScore(new URL('https://x.fr/blog'), 'Actualités')).toBe(0);
  });

  it('still reads a badly encoded address', () => {
    expect(linkScore(new URL('https://x.fr/tarifs-100%'), '')).toBe(2);
    expect(linkScore(new URL('https://x.fr/r%E9servation'), 'Contact')).toBe(2);
  });
});
