/**
 * Bounded reading of a page: a deeply nested page, or one with hundreds of thousands of tags, takes quadratic time and
 * freezes the whole server. The parser itself counts what it opens and stops midway: a separate count, before it, could
 * be fooled (unclosed tags, scripts, SVG).
 */
import * as cheerio from 'cheerio';

import { FetchError } from './fetcher.js';

/** Real pages rarely exceed 50 levels and 10,000 elements */
export const MAX_HTML_DEPTH = 512;
export const MAX_HTML_ELEMENTS = 30_000;

/** Cheerio's usual tree builder */
const baseAdapter = cheerio.load('')._options.treeAdapter!;

export function loadLimited(html: string): cheerio.CheerioAPI {
  let depth = 0;
  let elements = 0;
  // Afterwards, cheerio reuses this builder on every change to the page: we stop counting
  let loading = true;
  const $ = cheerio.load(html, {
    treeAdapter: {
      ...baseAdapter,
      createElement(...args) {
        elements += 1;
        if (loading && elements > MAX_HTML_ELEMENTS)
          throw new FetchError('Page trop lourde à lire : elle a trop d’éléments.');
        return baseAdapter.createElement(...args);
      },
      onItemPush() {
        depth += 1;
        if (loading && depth > MAX_HTML_DEPTH)
          throw new FetchError('Page trop compliquée à lire : ses éléments sont trop imbriqués.');
      },
      onItemPop() {
        depth -= 1;
      },
    },
  });
  loading = false;
  return $;
}
