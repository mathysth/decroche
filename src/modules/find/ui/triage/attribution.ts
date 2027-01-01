/**
 * Attribution of a candidate's data to their connectors: who found it, which connector provided each contact detail
 * (with the cited page), which connector a read page belongs to. Pure functions, no guessing: a value with no recorded
 * trace is reported as “source not recorded”.
 *
 * Data used (see DiscoveryItem):
 * - origins: records from the open sources attached to the candidate (Sirene, OSM, Overture, Foursquare, Google);
 * - fieldSources: connector that provided each piece of data taken from an open source, “claude” when the AI web
 *   search replaced it with a different value;
 * - contactSources: page cited by the AI web search for each contact detail (or the open source record when the
 *   open data was kept for lack of a cited page).
 */
import { pageLabel, safeUrl, tr } from '../../../../sdk/ui';
import type { DiscoveryItem, DiscoverySourceId } from '../../shared/types';
import { sourceName } from '../source-names';

export type AttributedField =
  'website' | 'phone' | 'email' | 'instagram' | 'googleMapsUrl' | 'address' | 'siret';

export interface FieldSource {
  source: DiscoverySourceId;
  /** Cited page or source record */
  url: string | null;
  /** Short detail (“seen on lamarbrerie.fr/privatisation”, “confirmed by…”) */
  note: string;
}

type ItemLike = Pick<
  DiscoveryItem,
  'origins' | 'fieldSources' | 'contactSources' | 'manualFields' | 'discoveryNote' | 'foundVia'
>;

/**
 * Start of the written note, always in French, for a candidate from the open sources (sources/merge.ts discoveryNoteOf)
 */
const OPEN_DATA_NOTE = 'Données ouvertes';

/**
 * Found (also) by the AI web search: no open record, or a discovery note written by the web search (the candidate was
 * found on the web then attached to open records).
 */
export function webFound(item: ItemLike): boolean {
  return (
    item.origins.length === 0 ||
    (!!item.discoveryNote && !item.discoveryNote.startsWith(OPEN_DATA_NOTE))
  );
}

/** Connectors that found the candidate, AI web search first */
export function foundBy(item: ItemLike): DiscoverySourceId[] {
  const list: DiscoverySourceId[] = webFound(item) ? ['claude'] : [];
  for (const origin of item.origins) if (!list.includes(origin.source)) list.push(origin.source);
  return list;
}

/** Page (record) of an open source → its connector */
function originUrls(item: ItemLike): Map<string, DiscoverySourceId> {
  const map = new Map<string, DiscoverySourceId>();
  for (const origin of item.origins) {
    const url = safeUrl(origin.url);
    if (url && !map.has(url)) map.set(url, origin.source);
  }
  return map;
}

/** Connector of a page seen or read: the record of an open source, otherwise the AI web search */
export function urlConnector(item: ItemLike, url: string): DiscoverySourceId {
  return originUrls(item).get(safeUrl(url) ?? url) ?? 'claude';
}

/**
 * Connectors that provided a piece of the candidate's data, in order: the one that gave it, then the one that confirmed
 * it. Empty list: the value exists but its source wasn't recorded.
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
        ? tr('fiche {source}', { source: sourceName(fromOpen) })
        : tr('fiche {sourceNames} (sans lien public)', { sourceNames: sourceName(fromOpen) }),
    });
    // The AI web search found the same value on a page: it confirms it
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
            note: tr('fiche {source}', { source: sourceName(viaOrigin) }),
          }
        : {
            source: 'claude',
            url: cited,
            note: tr('vu sur {pageLabel}', { pageLabel: pageLabel(cited) }),
          },
    );
    return out;
  }
  // No cited page: attribute it to the web search only if nothing else could have given it
  if (fromOpen === 'claude' || item.origins.length === 0)
    out.push({ source: 'claude', url: null, note: tr('page non citée') });
  return out;
}
