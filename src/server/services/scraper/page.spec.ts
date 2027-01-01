import { describe, expect, it } from 'vitest';

import { FetchError } from './fetcher.js';
import { MAX_HTML_DEPTH, MAX_HTML_ELEMENTS } from './limited-load.js';
import { parsePage } from './page.js';

const parse = (html: string) => parsePage(html, 'https://studio.fr/', true);

describe('parsePage', () => {
  it('keeps the rest of the page when a link is badly encoded', () => {
    const page = parse(
      '<a href="mailto:contact%ZZ@studio.fr">a</a><a href="tel:%E9">b</a><a href="mailto:ok%40studio.fr">c</a><p>Bonjour<br>toi</p>',
    );
    expect(page.emails).toContain('ok@studio.fr');
    expect(page.text).toContain('Bonjour\ntoi');
  });

  // Without a limit, each of these pages freezes the server for several seconds, or even hours
  it.each([
    ['deep nesting', '<div>'.repeat(200_000)],
    ['deep nesting caused by badly closed tags', '<b><div></b>'.repeat(100_000)],
    ['deep nesting inside an SVG', `<svg>${'<td>'.repeat(200_000)}`],
    ['deep nesting after a script', `<script>"</div>"</script>${'<div>'.repeat(200_000)}`],
  ])('refuses a page with %s', (_, html) => {
    expect(() => parse(html)).toThrow(FetchError);
    expect(() => parse(html)).toThrow('nested too deeply');
  });

  it('refuses a page with too many elements', () => {
    expect(() => parse('<br>'.repeat(MAX_HTML_ELEMENTS + 1))).toThrow('too many elements');
  });

  it('accepts a large ordinary page, even with unclosed tags', () => {
    const rows = '<tr><td>Room<td>€12'.repeat(2_000);
    const items = '<li>Micro<p>Ampli'.repeat(2_000);
    const nested = '<div>'.repeat(MAX_HTML_DEPTH / 4) + 'fond';
    const page = parse(`<table>${rows}</table><ul>${items}</ul>${nested}`);
    expect(page.text).toContain('Room\n€12');
  });
});
