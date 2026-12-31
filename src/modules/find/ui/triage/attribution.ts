/**
 * Attribution des données d'un candidat à leurs connecteurs : qui l'a trouvé, quel connecteur a fourni chaque
 * coordonnée (avec la page citée), à quel connecteur appartient une page lue. Fonctions pures, sans deviner : une valeur
 * sans trace enregistrée est rendue comme « source non enregistrée ».
 *
 * Données utilisées (voir DiscoveryItem) :
 * - origins : fiches des sources ouvertes rattachées au candidat (Sirene, OSM, Overture, Foursquare, Google) ;
 * - fieldSources : connecteur qui a fourni chaque donnée reprise d'une source ouverte, « claude » quand la recherche web
 *   IA l'a remplacée par une valeur différente ;
 * - contactSources : page citée par la recherche web IA pour chaque coordonnée (ou fiche de la source ouverte quand la
 *   donnée ouverte a été gardée faute de page citée).
 */
import { pageLabel, safeUrl, tr } from '../../../../sdk/ui';
import type { DiscoveryItem, DiscoverySourceId } from '../../shared/types';
import { SOURCE_NAMES } from '../source-names';

export type AttributedField =
  'website' | 'phone' | 'email' | 'instagram' | 'googleMapsUrl' | 'address' | 'siret';

export interface FieldSource {
  source: DiscoverySourceId;
  /** Page citée ou fiche de la source */
  url: string | null;
  /** Précision courte (« vu sur lamarbrerie.fr/privatisation », « confirmé par… ») */
  note: string;
}

type ItemLike = Pick<
  DiscoveryItem,
  'origins' | 'fieldSources' | 'contactSources' | 'manualFields' | 'discoveryNote' | 'foundVia'
>;

/** Début de la note écrite, toujours en français, pour un candidat des sources ouvertes (sources/merge.ts discoveryNoteOf) */
const OPEN_DATA_NOTE = 'Données ouvertes';

/**
 * Trouvé (aussi) par la recherche web IA : aucune fiche ouverte, ou une note de découverte écrite par la recherche web
 * (le candidat a été trouvé sur le web puis rattaché à des fiches ouvertes).
 */
export function webFound(item: ItemLike): boolean {
  return (
    item.origins.length === 0 ||
    (!!item.discoveryNote && !item.discoveryNote.startsWith(OPEN_DATA_NOTE))
  );
}

/** Connecteurs qui ont trouvé le candidat, recherche web IA d'abord */
export function foundBy(item: ItemLike): DiscoverySourceId[] {
  const list: DiscoverySourceId[] = webFound(item) ? ['claude'] : [];
  for (const origin of item.origins) if (!list.includes(origin.source)) list.push(origin.source);
  return list;
}

/** Page (fiche) d'une source ouverte → son connecteur */
function originUrls(item: ItemLike): Map<string, DiscoverySourceId> {
  const map = new Map<string, DiscoverySourceId>();
  for (const origin of item.origins) {
    const url = safeUrl(origin.url);
    if (url && !map.has(url)) map.set(url, origin.source);
  }
  return map;
}

/** Connecteur d'une page vue ou lue : la fiche d'une source ouverte, sinon la recherche web IA */
export function urlConnector(item: ItemLike, url: string): DiscoverySourceId {
  return originUrls(item).get(safeUrl(url) ?? url) ?? 'claude';
}

/**
 * Connecteurs qui ont fourni une donnée du candidat, dans l'ordre : celui qui l'a donnée, puis celui qui l'a confirmée.
 * Liste vide : la valeur existe mais sa source n'a pas été enregistrée.
 */
export function fieldSources(item: ItemLike, field: AttributedField): FieldSource[] {
  if ((field === 'phone' || field === 'email') && item.manualFields.includes(field)) return [];
  const opened = originUrls(item);
  const fromOpen = item.fieldSources[field];
  const cited = safeUrl(item.contactSources[field] ?? null);
  const out: FieldSource[] = [];
  if (fromOpen && fromOpen !== 'claude') {
    const url = safeUrl(item.origins.find((origin) => origin.source === fromOpen)?.url ?? null);
    out.push({
      source: fromOpen,
      url,
      note: url
        ? tr('fiche {source}', { source: SOURCE_NAMES[fromOpen] })
        : tr('fiche {sourceNames} (sans lien public)', { sourceNames: SOURCE_NAMES[fromOpen] }),
    });
    // La recherche web IA a retrouvé la même valeur sur une page : elle la confirme
    if (cited && !opened.has(cited))
      out.push({
        source: 'claude',
        url: cited,
        note: tr('confirmé sur {pageLabel}', { pageLabel: pageLabel(cited) }),
      });
    return out;
  }
  if (cited) {
    const viaOrigin = opened.get(cited);
    out.push(
      viaOrigin
        ? {
            source: viaOrigin,
            url: cited,
            note: tr('fiche {source}', { source: SOURCE_NAMES[viaOrigin] }),
          }
        : {
            source: 'claude',
            url: cited,
            note: tr('vu sur {pageLabel}', { pageLabel: pageLabel(cited) }),
          },
    );
    return out;
  }
  // Pas de page citée : on ne l'attribue à la recherche web que si elle seule a pu la donner
  if (fromOpen === 'claude' || item.origins.length === 0)
    out.push({ source: 'claude', url: null, note: tr('page non citée') });
  return out;
}
