import { describe, expect, it } from 'vitest';

import { instagramHref, safeInstagram, safeUrl } from '../../shared/safe-url.js';

describe('safeUrl', () => {
  it('keeps http and https addresses', () => {
    expect(safeUrl('https://maps.google.com/?q=studio')).toBe('https://maps.google.com/?q=studio');
    expect(safeUrl(' HTTP://Studio.fr ')).toBe('http://studio.fr/');
  });

  it('refuses javascript:, data:, protocol-relative URLs and empty values', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(' JaVaScRiPt:alert(1)')).toBeNull();
    expect(safeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeUrl('//evil.example')).toBeNull();
    expect(safeUrl('studio.fr')).toBeNull();
    expect(safeUrl('https://')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
});

describe('safeInstagram and instagramHref', () => {
  it('accepts a handle or an http(s) link', () => {
    expect(safeInstagram('@le.studio_42')).toBe('@le.studio_42');
    expect(safeInstagram('lestudio')).toBe('@lestudio');
    expect(safeInstagram('https://instagram.com/lestudio')).toBe('https://instagram.com/lestudio');
    expect(instagramHref('@lestudio')).toBe('https://instagram.com/lestudio');
  });

  it('refuses everything else', () => {
    expect(safeInstagram('javascript:alert(1)')).toBeNull();
    expect(safeInstagram('not a handle')).toBeNull();
    expect(instagramHref('javascript:alert(1)')).toBeNull();
  });
});
