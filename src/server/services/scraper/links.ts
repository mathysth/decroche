/**
 * Choice of internal pages to visit after the home page: pricing, rooms, contact, legal notice, opening hours… Pure
 * functions, tested in links.spec.ts.
 */

export interface Anchor {
  href: string;
  text: string;
}

/** Keywords searched in the URL and the link text (simplified: lowercase, no accents) */
export const LINK_KEYWORDS = [
  'tarif',
  'prix',
  'price',
  'pricing',
  'salle',
  'room',
  'studio',
  'contact',
  'mentions',
  'legal',
  'about',
  'a propos',
  'apropos',
  'qui sommes',
  'reserv',
  'booking',
  'horaire',
  'hours',
  'equipement',
  'materiel',
  'gear',
  'privatis',
  'location',
  'cgv',
] as const;

/** Priority keywords (the data we want most) */
const PRIORITY = [
  'tarif',
  'prix',
  'price',
  'pricing',
  'salle',
  'room',
  'mentions',
  'legal',
  'contact',
];

export interface LinkScoring {
  keywords: readonly string[];
  priority: readonly string[];
}
const LEAD_SCORING: LinkScoring = { keywords: LINK_KEYWORDS, priority: PRIORITY };

const SKIPPED_EXTENSIONS = /\.(pdf|jpe?g|png|gif|webp|avif|svg|mp3|mp4|wav|zip|docx?|xlsx?)$/i;

function simplify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Decoded address; as is if badly encoded (“100%”, Latin-1 page): one link does not block the crawl */
export function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function sameSite(a: URL, b: URL): boolean {
  const strip = (host: string) => host.toLowerCase().replace(/^www\./, '');
  return strip(a.hostname) === strip(b.hostname);
}

/** Score of a link: number of keywords found, priority ones counting double; 0 if none */
export function linkScore(url: URL, text: string, scoring = LEAD_SCORING): number {
  const haystack = `${simplify(safeDecode(url.pathname))} ${simplify(text)}`;
  let score = 0;
  for (const keyword of scoring.keywords) {
    if (haystack.includes(keyword)) score += scoring.priority.includes(keyword) ? 2 : 1;
  }
  return score;
}

/**
 * Up to `max` internal links of the same site (www or not), http(s), excluding files and anchors, no duplicates, sorted
 * by score then by order of appearance. The starting page is excluded.
 */
export function selectInternalLinks(
  base: string,
  anchors: readonly Anchor[],
  max = 8,
  scoring = LEAD_SCORING,
): string[] {
  const baseUrl = new URL(base);
  const seen = new Set<string>([normalizeForVisit(baseUrl)]);
  const candidates: { url: string; score: number; index: number }[] = [];
  anchors.forEach((anchor, index) => {
    const href = anchor.href.trim();
    if (!href || href.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(href)) return;
    let url: URL;
    try {
      url = new URL(href, baseUrl);
    } catch {
      return;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
    if (!sameSite(url, baseUrl) || SKIPPED_EXTENSIONS.test(url.pathname)) return;
    const key = normalizeForVisit(url);
    if (seen.has(key)) return;
    const score = linkScore(url, anchor.text, scoring);
    if (score === 0) return;
    seen.add(key);
    url.hash = '';
    candidates.push({ url: url.href, score, index });
  });
  return candidates
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, max)
    .map((candidate) => candidate.url);
}

/** Key of a page: no anchor, no trailing “/”, no www */
export function normalizeForVisit(url: URL): string {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return `${host}${path}${url.search}`;
}
