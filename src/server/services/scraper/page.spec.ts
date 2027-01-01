import { describe, expect, it } from 'vitest';

import { FetchError } from './fetcher.js';
import { MAX_HTML_DEPTH, MAX_HTML_ELEMENTS } from './limited-load.js';
import { parsePage } from './page.js';

const parse = (html: string) => parsePage(html, 'https://studio.fr/', true);

describe('parsePage', () => {
  it('garde le reste de la page quand un lien est mal encodé', () => {
    const page = parse(
      '<a href="mailto:contact%ZZ@studio.fr">a</a><a href="tel:%E9">b</a><a href="mailto:ok%40studio.fr">c</a><p>Bonjour<br>toi</p>',
    );
    expect(page.emails).toContain('ok@studio.fr');
    expect(page.text).toContain('Bonjour\ntoi');
  });

  // Without a limit, each of these pages freezes the server for several seconds, or even hours
  it.each([
    ['imbriquée', '<div>'.repeat(200_000)],
    ['imbriquée par des balises mal fermées', '<b><div></b>'.repeat(100_000)],
    ['imbriquée dans un SVG', `<svg>${'<td>'.repeat(200_000)}`],
    ['imbriquée après un script', `<script>"</div>"</script>${'<div>'.repeat(200_000)}`],
  ])('refuse une page %s', (_, html) => {
    expect(() => parse(html)).toThrow(FetchError);
    expect(() => parse(html)).toThrow('trop imbriqués');
  });

  it('refuse une page aux éléments trop nombreux', () => {
    expect(() => parse('<br>'.repeat(MAX_HTML_ELEMENTS + 1))).toThrow('trop d’éléments');
  });

  it('accepte une grande page ordinaire, même aux balises non fermées', () => {
    const rows = '<tr><td>Salle<td>12 €'.repeat(2_000);
    const items = '<li>Micro<p>Ampli'.repeat(2_000);
    const nested = '<div>'.repeat(MAX_HTML_DEPTH / 4) + 'fond';
    const page = parse(`<table>${rows}</table><ul>${items}</ul>${nested}`);
    expect(page.text).toContain('Salle\n12 €');
  });
});
