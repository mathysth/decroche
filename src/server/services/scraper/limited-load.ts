/**
 * Lecture bornée d'une page : une page très imbriquée ou aux centaines de milliers de balises prend un temps
 * quadratique et fige tout le serveur. L'analyseur compte lui-même ce qu'il ouvre et s'arrête en route : un comptage à
 * part, avant lui, se laisserait tromper (balises non fermées, scripts, SVG).
 */
import * as cheerio from 'cheerio';

import { FetchError } from './fetcher.js';

/** Les vraies pages dépassent rarement 50 niveaux et 10 000 éléments */
export const MAX_HTML_DEPTH = 512;
export const MAX_HTML_ELEMENTS = 30_000;

/** Constructeur d'arbre habituel de cheerio */
const baseAdapter = cheerio.load('')._options.treeAdapter!;

export function loadLimited(html: string): cheerio.CheerioAPI {
  let depth = 0;
  let elements = 0;
  // Ensuite, cheerio réutilise ce constructeur à chaque modification de la page : on ne compte plus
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
