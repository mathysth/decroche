/**
 * Lecture d'une page HTML avec cheerio : texte visible, liens, e-mails, téléphones, JSON-LD et photos candidates.
 */
import type { PhotoCandidate } from '../../../shared/types.js';
import { fullSizeImageUrl } from '../../../shared/normalize.js';
import { loadLimited } from './limited-load.js';
import { safeDecode, type Anchor } from './links.js';

export interface ParsedPage {
  title: string | null;
  text: string;
  anchors: Anchor[];
  emails: string[];
  phones: string[];
  jsonLd: unknown[];
  photos: PhotoCandidate[];
}

/** Au plus ce nombre de caractères de texte par page */
export const MAX_PAGE_TEXT = 12_000;

const EMAIL_IN_TEXT = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi;
const IMAGE_NOISE =
  /(logo|icon|favicon|sprite|avatar|pixel|spacer|placeholder|badge|emoji|loader|arrow|picto)/i;

function absolute(src: string | undefined, base: URL): string | null {
  if (!src || src.startsWith('data:')) return null;
  try {
    const url = new URL(src.trim(), base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Plus grande image d'un srcset (« a.jpg 480w, b.jpg 1200w ») */
function largestFromSrcset(srcset: string | undefined): string | undefined {
  if (!srcset) return undefined;
  let best: { url: string; size: number } | undefined;
  for (const part of srcset.split(',')) {
    const [url, descriptor] = part.trim().split(/\s+/);
    if (!url) continue;
    const size = Number.parseFloat(descriptor ?? '1') || 1;
    if (!best || size > best.size) best = { url, size };
  }
  return best?.url;
}

function imagesFromJsonLd(value: unknown, out: string[]): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item) => imagesFromJsonLd(item, out));
    return;
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if ((key === 'image' || key === 'photo') && typeof child === 'string') out.push(child);
    else if (
      (key === 'image' || key === 'photo') &&
      child &&
      typeof child === 'object' &&
      'url' in child
    ) {
      const url = (child as { url?: unknown }).url;
      if (typeof url === 'string') out.push(url);
    }
    if (child && typeof child === 'object') imagesFromJsonLd(child, out);
  }
}

/**
 * @param keepChrome garder l'en-tête et le pied de page (page d'accueil : adresse, téléphone) ; ailleurs ils
 * répètent l'accueil et sont retirés
 */
export function parsePage(html: string, pageUrl: string, keepChrome: boolean): ParsedPage {
  const $ = loadLimited(html);
  const base = new URL(pageUrl);

  const jsonLd: unknown[] = [];
  $('script[type="application/ld+json"]').each((_, element) => {
    try {
      jsonLd.push(JSON.parse($(element).text()));
    } catch {
      // JSON-LD mal formé : ignoré
    }
  });

  const anchors: Anchor[] = [];
  const emails = new Set<string>();
  const phones = new Set<string>();
  $('a[href]').each((_, element) => {
    const href = $(element).attr('href') ?? '';
    const text = $(element).text().replace(/\s+/g, ' ').trim();
    if (/^mailto:/i.test(href)) {
      const email = safeDecode(href.replace(/^mailto:/i, '').split('?')[0] ?? '').trim();
      if (email) emails.add(email.toLowerCase());
    } else if (/^tel:/i.test(href)) {
      const phone = safeDecode(href.replace(/^tel:/i, '')).trim();
      if (phone) phones.add(phone);
    } else {
      anchors.push({ href, text: text || ($(element).attr('title') ?? '') });
    }
  });

  const photos: PhotoCandidate[] = [];
  const seenPhotos = new Set<string>();
  const addPhoto = (found: PhotoCandidate) => {
    // Vignette d'hébergeur (Wix) : on garde l'adresse de l'image en grand
    const candidate = { ...found, url: fullSizeImageUrl(found.url) };
    if (
      seenPhotos.has(candidate.url) ||
      IMAGE_NOISE.test(candidate.url) ||
      /\.svg(\?|$)/i.test(candidate.url)
    )
      return;
    seenPhotos.add(candidate.url);
    // Page où la photo a été vue, pour dire d'où elle vient
    photos.push({ ...candidate, pageUrl });
  };
  for (const selector of [
    'meta[property="og:image"]',
    'meta[name="og:image"]',
    'meta[name="twitter:image"]',
  ]) {
    const url = absolute($(selector).attr('content'), base);
    if (url) addPhoto({ url, alt: null, width: null, height: null, source: 'og' });
  }
  const ldImages: string[] = [];
  imagesFromJsonLd(jsonLd, ldImages);
  for (const raw of ldImages) {
    const url = absolute(raw, base);
    if (url) addPhoto({ url, alt: null, width: null, height: null, source: 'jsonld' });
  }
  $('img').each((_, element) => {
    const img = $(element);
    const src =
      largestFromSrcset(img.attr('srcset') ?? img.attr('data-srcset')) ??
      img.attr('data-src') ??
      img.attr('data-lazy-src') ??
      img.attr('src');
    const url = absolute(src, base);
    if (!url) return;
    const width = Number.parseInt(img.attr('width') ?? '', 10);
    const height = Number.parseInt(img.attr('height') ?? '', 10);
    // Vignettes et icônes déclarées petites : écartées
    if ((Number.isFinite(width) && width < 300) || (Number.isFinite(height) && height < 200))
      return;
    const alt = img.attr('alt')?.trim() || null;
    if (alt && IMAGE_NOISE.test(alt)) return;
    addPhoto({
      url,
      alt,
      width: Number.isFinite(width) ? width : null,
      height: Number.isFinite(height) ? height : null,
      source: 'img',
    });
  });

  const title = $('title').first().text().replace(/\s+/g, ' ').trim() || null;
  $('script, style, noscript, svg, iframe, template, form select, [aria-hidden="true"]').remove();
  if (!keepChrome) $('nav, header, footer, [role="navigation"]').remove();
  else $('nav, [role="navigation"]').remove();
  // Retours à la ligne pour les blocs, pour garder la structure (tarifs en tableau, horaires)
  $('br').replaceWith('\n');
  $('p, div, li, tr, h1, h2, h3, h4, h5, h6, section, article, td, th, dd, dt').each(
    (_, element) => {
      $(element).append('\n');
    },
  );
  const text = $('body')
    .text()
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter((line, index, lines) => line !== '' && line !== lines[index - 1])
    .join('\n')
    .slice(0, MAX_PAGE_TEXT);

  for (const match of text.match(EMAIL_IN_TEXT) ?? []) {
    if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(match)) emails.add(match.toLowerCase());
  }

  return { title, text, anchors, emails: [...emails], phones: [...phones], jsonLd, photos };
}
