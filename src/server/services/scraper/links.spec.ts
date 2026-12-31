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
  it('garde les pages internes utiles, sans doublon, les plus utiles d’abord', () => {
    expect(selectInternalLinks('https://www.studio.fr/', anchors)).toEqual([
      'https://www.studio.fr/mentions-legales',
      'https://www.studio.fr/tarifs',
      'https://studio.fr/salles/',
      'https://www.studio.fr/contact',
    ]);
  });

  it('respecte le maximum demandé', () => {
    expect(selectInternalLinks('https://www.studio.fr/', anchors, 2)).toHaveLength(2);
  });
});

describe('linkScore', () => {
  it('lit les chemins encodés et ignore les accents', () => {
    expect(linkScore(new URL('https://x.fr/r%C3%A9servation'), '')).toBe(1);
    expect(linkScore(new URL('https://x.fr/blog'), 'Actualités')).toBe(0);
  });

  it('lit quand même une adresse mal encodée', () => {
    expect(linkScore(new URL('https://x.fr/tarifs-100%'), '')).toBe(2);
    expect(linkScore(new URL('https://x.fr/r%E9servation'), 'Contact')).toBe(2);
  });
});
