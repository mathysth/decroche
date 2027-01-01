/**
 * Origin of a lead's photos: where each displayed photo comes from (their website and the page, or unknown). Modules
 * add what they know about it. Pure functions, tested in photos.spec.ts; used by the viewer (PhotoViewer.vue), the
 * preview and the record.
 *
 * Nothing is guessed: a photo missing from the website collection is “Unknown origin”. The “Google Maps” and “Added by
 * hand” kinds have their label ready, but no step of the tool produces them today (no Google photos in the sources, no
 * adding a photo by link in the record).
 */
import type { CollectionSummary, LeadRecord } from '../shared/types';
import { tr } from '../shared/i18n';
import { capitalize } from './format';
import type { PhotoMark } from './modules/types';

export type PhotoOriginKind = 'site' | 'maps' | 'manual' | 'unknown';

export interface PhotoOrigin {
  kind: PhotoOriginKind;
  /** “Their website, Home page”, “Their website”, “Unknown origin”… */
  label: string;
  /** Page of the website where the photo was found, if the collection noted it */
  pageUrl: string | null;
  /** Size declared in the page (width / height attributes), not necessarily the real one */
  width: number | null;
  height: number | null;
  alt: string | null;
}

/** Photo shown in the viewer */
export interface ViewerPhoto {
  url: string;
  origin: PhotoOrigin;
  /** “Business”, room name… */
  caption: string | null;
  /** What modules say about it: “Already live” */
  marks: PhotoMark[];
}

export const ORIGIN_LABELS: Record<PhotoOriginKind, string> = {
  site: tr('Leur site'),
  maps: tr('Google Maps'),
  manual: tr('Ajoutée à la main'),
  unknown: tr('Origine inconnue'),
};

type Pages = CollectionSummary['pages'];

/** Address without the # or the trailing slash, to compare two pages */
function samePage(a: string, b: string): boolean {
  const clean = (value: string) => value.replace(/#.*$/, '').replace(/\/+$/, '');
  return clean(a) === clean(b);
}

/**
 * Short name of a website page: “Home” for the first page read (or the root), otherwise the last segment of the path
 * (“/nos-salles.html” → “Nos salles”), failing that the page title.
 */
export function pageName(pageUrl: string, pages: Pages = []): string {
  const home = pages[0]?.url;
  if (home && samePage(home, pageUrl)) return tr('Accueil');
  const title = pages.find((page) => samePage(page.url, pageUrl))?.title ?? null;
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return title ?? pageUrl;
  }
  const segment = url.pathname.split('/').filter(Boolean).pop() ?? '';
  // “/?p=12” (WordPress): the path says nothing, use the title if we have it
  if (!segment) return url.search && title ? title : tr('Accueil');
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Badly encoded segment: kept as is
  }
  const words = decoded
    .replace(/\.(html?|php|aspx?)$/i, '')
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return title ?? tr('Accueil');
  return capitalize(words);
}

export function photoOrigin(
  url: string,
  collection: CollectionSummary | null | undefined,
): PhotoOrigin {
  const candidate = collection?.photos.find((photo) => photo.url === url);
  if (!candidate) {
    return {
      kind: 'unknown',
      label: ORIGIN_LABELS.unknown,
      pageUrl: null,
      width: null,
      height: null,
      alt: null,
    };
  }
  const pageUrl = candidate.pageUrl ?? null;
  return {
    kind: 'site',
    label: pageUrl
      ? tr('{site}, page {pageName}', {
          site: ORIGIN_LABELS.site,
          pageName: pageName(pageUrl, collection?.pages),
        })
      : ORIGIN_LABELS.site,
    pageUrl,
    width: candidate.width,
    height: candidate.height,
    alt: candidate.alt,
  };
}

/** Photos kept in the record: business then rooms, without duplicates */
export function recordPhotos(record: LeadRecord | null | undefined): ViewerPhotoInput[] {
  if (!record) return [];
  const seen = new Set<string>();
  const out: ViewerPhotoInput[] = [];
  const add = (url: string, caption: string) => {
    if (seen.has(url)) return;
    seen.add(url);
    out.push({ url, caption });
  };
  record.studioPhotoUrls.forEach((url) => add(url, tr('Établissement')));
  record.rooms.forEach((room, index) =>
    room.photoUrls.forEach((url) =>
      add(url, room.name.trim() || tr('Salle {index}', { index: index + 1 })),
    ),
  );
  return out;
}

export interface ViewerPhotoInput {
  url: string;
  caption?: string | null;
}

/**
 * All known photos of a lead: those kept in the record first (with their room), then the others found on the website.
 */
export function allLeadPhotos(
  record: LeadRecord | null | undefined,
  collection: CollectionSummary | null | undefined,
): ViewerPhotoInput[] {
  const chosen = recordPhotos(record);
  const seen = new Set(chosen.map((photo) => photo.url));
  const others = (collection?.photos ?? [])
    .filter((photo) => !seen.has(photo.url))
    .map((photo) => ({ url: photo.url, caption: null }));
  return [...chosen, ...others];
}

export function viewerPhotos(
  inputs: readonly ViewerPhotoInput[],
  collection: CollectionSummary | null | undefined,
  marksOf: (url: string) => PhotoMark | readonly PhotoMark[] | null = () => null,
): ViewerPhoto[] {
  return inputs.map((input) => ({
    url: input.url,
    caption: input.caption ?? null,
    origin: photoOrigin(input.url, collection),
    marks: [marksOf(input.url) ?? []].flat(),
  }));
}
