import { describe, expect, it } from 'vitest';

import { instagramHref, safeInstagram, safeUrl } from '../../shared/safe-url.js';

describe('safeUrl', () => {
  it('garde les adresses http et https', () => {
    expect(safeUrl('https://maps.google.com/?q=studio')).toBe('https://maps.google.com/?q=studio');
    expect(safeUrl(' HTTP://Studio.fr ')).toBe('http://studio.fr/');
  });

  it('refuse javascript:, data:, les schémas relatifs et le vide', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(' JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeUrl('//evil.example')).toBeNull();
    expect(safeUrl('studio.fr')).toBeNull();
    expect(safeUrl('https://')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});

describe('safeInstagram et instagramHref', () => {
  it('accepte un pseudo ou un lien http(s)', () => {
    expect(safeInstagram('@le.studio_42')).toBe('@le.studio_42');
    expect(safeInstagram('lestudio')).toBe('@lestudio');
    expect(safeInstagram('https://instagram.com/lestudio')).toBe('https://instagram.com/lestudio');
    expect(instagramHref('@lestudio')).toBe('https://instagram.com/lestudio');
  });

  it('refuse le reste', () => {
    expect(safeInstagram('javascript:alert(1)')).toBeNull();
    expect(safeInstagram('pas un pseudo')).toBeNull();
    expect(instagramHref('javascript:alert(1)')).toBeNull();
  });
});
