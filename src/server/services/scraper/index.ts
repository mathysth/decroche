/**
 * Crawl of a lead's website: the home page, then up to 8 useful internal pages, text limited to ~40,000 characters in
 * total. The text of each page is kept in the database (pages table).
 */
import type { CollectionSummary, PhotoCandidate } from '../../../shared/types.js';
import { fetchHtml } from './fetcher.js';
import { selectInternalLinks } from './links.js';
import { parsePage } from './page.js';

export const MAX_INTERNAL_PAGES = 8;
export const MAX_TOTAL_TEXT = 40_000;
const MAX_PHOTOS = 60;

export interface CollectedPage {
  url: string;
  title: string | null;
  text: string;
}

export interface CollectionResult {
  summary: CollectionSummary;
  pages: CollectedPage[];
  jsonLd: unknown[];
}

export async function collectSite(
  website: string,
  onProgress: (step: string) => void,
): Promise<CollectionResult> {
  const pages: CollectedPage[] = [];
  const errors: string[] = [];
  const emails = new Set<string>();
  const phones = new Set<string>();
  const photos: PhotoCandidate[] = [];
  const photoUrls = new Set<string>();
  const jsonLd: unknown[] = [];
  let totalChars = 0;

  const absorb = (url: string, html: string, keepChrome: boolean) => {
    const parsed = parsePage(html, url, keepChrome);
    const room = MAX_TOTAL_TEXT - totalChars;
    const text = parsed.text.slice(0, Math.max(0, room));
    totalChars += text.length;
    pages.push({ url, title: parsed.title, text });
    parsed.emails.forEach((email) => emails.add(email));
    parsed.phones.forEach((phone) => phones.add(phone));
    jsonLd.push(...parsed.jsonLd);
    for (const photo of parsed.photos) {
      if (photos.length < MAX_PHOTOS && !photoUrls.has(photo.url)) {
        photoUrls.add(photo.url);
        photos.push(photo);
      }
    }
    return parsed;
  };

  onProgress("Lecture de la page d'accueil");
  const home = await fetchHtml(website);
  const homePage = absorb(home.url, home.body.toString('utf8'), true);
  const links = selectInternalLinks(home.url, homePage.anchors, MAX_INTERNAL_PAGES);

  for (const [index, link] of links.entries()) {
    if (totalChars >= MAX_TOTAL_TEXT) break;
    onProgress(`Lecture des pages (${index + 1}/${links.length})`);
    try {
      const page = await fetchHtml(link);
      absorb(page.url, page.body.toString('utf8'), false);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  return {
    pages,
    jsonLd,
    summary: {
      pages: pages.map((page) => ({ url: page.url, title: page.title, chars: page.text.length })),
      emails: [...emails],
      phones: [...phones],
      photos,
      errors,
    },
  };
}
