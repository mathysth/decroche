/** D'où vient un candidat : qui l'a trouvé, et la page qui donne chaque coordonnée. Pur, testé. */
import { pageLabel, quoted, safeUrl, tr, trServer } from '../../../../sdk/ui';
import type { DiscoveryEnrichment, DiscoveryItem } from '../../shared/types';
import { fieldSources, foundBy, urlConnector, webFound, type AttributedField } from './attribution';
import { SOURCE_NAMES } from '../source-names';
import { safeLinks, textFact, type Fact } from './candidate';

const FIELDS: [AttributedField, string][] = [
  ['website', tr('Son site')],
  ['phone', tr('Son numéro')],
  ['email', tr('Son e-mail')],
  ['instagram', tr('Instagram')],
  ['address', tr('Son adresse')],
  ['siret', tr('SIRET')],
];

/** `columns` : ce que le plan demandait de noter, avec la page où c'était écrit */
export function originOf(item: DiscoveryItem, columns: readonly DiscoveryEnrichment[]): Fact[] {
  const links = (label: string, urls: readonly string[]): Fact => ({
    label,
    parts: safeLinks([...new Set(urls)]).map((href) => ({ text: pageLabel(href), href })),
  });
  /** Pages du web seulement : les fiches des bases ouvertes ont leur propre ligne */
  const pages = (label: string, urls: readonly string[]) =>
    links(
      label,
      urls.filter((url) => urlConnector(item, url) === 'claude'),
    );
  const sourceOf = ([field, label]: [AttributedField, string]): Fact[] => {
    if (!item[field]) return [];
    if (item.manualFields.some((manual) => manual === field))
      return textFact(label, tr('ajouté à la main'));
    const parts = fieldSources(item, field).map(({ note, url }) => ({ text: note, href: url }));
    return [{ label, parts }];
  };

  return [
    ...textFact(
      tr('Trouvé par'),
      foundBy(item)
        .map((source) => SOURCE_NAMES[source])
        .join(', '),
    ),
    ...textFact(tr('En cherchant'), item.foundVia?.query && quoted(item.foundVia.query)),
    pages(tr('Vu d’abord sur'), item.foundVia?.sources ?? []),
    ...textFact(tr('Retenu parce que'), webFound(item) ? item.discoveryNote : null),
    ...FIELDS.flatMap(sourceOf),
    ...columns.map(({ key, label }) => {
      const noted = item.enrichments[key];
      return links(trServer(label), noted?.value ? noted.sources : []);
    }),
    ...item.origins.map(({ source, category, externalId, url }) => ({
      label: SOURCE_NAMES[source],
      parts: [{ text: category ?? externalId, href: safeUrl(url) }],
    })),
    pages(tr('Pages lues'), [...item.pagesRead, ...item.sources]),
  ].filter(({ parts }) => parts.length > 0);
}
