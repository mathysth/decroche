/**
 * Origine des photos d'un prospect : d'où vient chaque photo affichée (leur site et la page, ou inconnue).
 * Les modules ajoutent ce qu'ils en savent. Fonctions pures, testées dans photos.spec.ts ; utilisées par la visionneuse
 * (PhotoViewer.vue), l'aperçu et la fiche.
 *
 * On ne devine rien : une photo absente de la collecte du site est « Origine inconnue ». Les sortes « Google Maps » et
 * « Ajoutée à la main » ont leur libellé prêt, mais aucune étape de l'outil n'en produit aujourd'hui (pas de photos
 * Google dans les sources, pas d'ajout de photo par lien dans la fiche).
 */
import type { CollectionSummary, LeadRecord } from '../shared/types';
import { tr } from '../shared/i18n';
import { capitalize } from './format';
import type { PhotoMark } from './modules/types';

export type PhotoOriginKind = 'site' | 'maps' | 'manual' | 'unknown';

export interface PhotoOrigin {
  kind: PhotoOriginKind;
  /** « Leur site, page Accueil », « Leur site », « Origine inconnue »… */
  label: string;
  /** Page du site où la photo a été trouvée, si la collecte l'a notée */
  pageUrl: string | null;
  /** Taille déclarée dans la page (attributs width / height), pas forcément la vraie */
  width: number | null;
  height: number | null;
  alt: string | null;
}

/** Photo montrée dans la visionneuse */
export interface ViewerPhoto {
  url: string;
  origin: PhotoOrigin;
  /** « Établissement », nom de la salle… */
  caption: string | null;
  /** Ce que les modules en disent : « Déjà en ligne » */
  marks: PhotoMark[];
}

export const ORIGIN_LABELS: Record<PhotoOriginKind, string> = {
  site: tr('Leur site'),
  maps: tr('Google Maps'),
  manual: tr('Ajoutée à la main'),
  unknown: tr('Origine inconnue'),
};

type Pages = CollectionSummary['pages'];

/** Adresse sans le # ni la barre finale, pour comparer deux pages */
function samePage(a: string, b: string): boolean {
  const clean = (value: string) => value.replace(/#.*$/, '').replace(/\/+$/, '');
  return clean(a) === clean(b);
}

/**
 * Nom court d'une page du site : « Accueil » pour la première page lue (ou la racine), sinon le dernier morceau du
 * chemin (« /nos-salles.html » → « Nos salles »), à défaut le titre de la page.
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
  // « /?p=12 » (WordPress) : le chemin ne dit rien, le titre si on l'a
  if (!segment) return url.search && title ? title : tr('Accueil');
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Morceau mal encodé : gardé tel quel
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

/** Photos retenues dans la fiche : établissement puis salles, sans doublon */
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
 * Toutes les photos connues d'un prospect : celles retenues dans la fiche d'abord (avec leur salle), puis les autres
 * trouvées sur le site.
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
