/** Where a candidate comes from: who found it, and the page that gives each contact detail. Pure, tested. */
import { pageLabel, quoted, safeUrl, tr, trServer } from '../../../../sdk/ui';
import type { DiscoveryEnrichment, DiscoveryItem } from '../../shared/types';
import { fieldSources, foundBy, urlConnector, webFound, type AttributedField } from './attribution';
import { sourceName } from '../source-names';
import { safeLinks, textFact, type Fact } from './candidate';

const FIELDS: [AttributedField, string][] = [
  ['website', tr('Their website')],
  ['phone', tr('Their number')],
  ['email', tr('Their email')],
  ['instagram', tr('Instagram')],
  ['address', tr('Their address')],
  ['siret', tr('SIRET')],
];

/** `columns`: what the plan asked to note, with the page where it was written */
export function originOf(item: DiscoveryItem, columns: readonly DiscoveryEnrichment[]): Fact[] {
  const links = (label: string, urls: readonly string[]): Fact => ({
    label,
    parts: safeLinks([...new Set(urls)]).map((href) => ({ text: pageLabel(href), href })),
  });
  /** Web pages only: the open database records have their own row */
  const pages = (label: string, urls: readonly string[]) =>
    links(
      label,
      urls.filter((url) => urlConnector(item, url) === 'claude'),
    );
  const sourceOf = ([field, label]: [AttributedField, string]): Fact[] => {
    if (!item[field]) return [];
    if (item.manualFields.some((manual) => manual === field))
      return textFact(label, tr('added by hand'));
    const parts = fieldSources(item, field).map(({ note, url }) => ({ text: note, href: url }));
    return [{ label, parts }];
  };

  return [
    ...textFact(
      tr('Found by'),
      foundBy(item)
        .map((source) => sourceName(source))
        .join(', '),
    ),
    ...textFact(tr('Searching for'), item.foundVia?.query && quoted(item.foundVia.query)),
    pages(tr('First seen on'), item.foundVia?.sources ?? []),
    ...textFact(tr('Picked because'), webFound(item) ? item.discoveryNote : null),
    ...FIELDS.flatMap(sourceOf),
    ...columns.map(({ key, label }) => {
      const noted = item.enrichments[key];
      return links(trServer(label), noted?.value ? noted.sources : []);
    }),
    ...item.origins.map(({ source, category, externalId, url }) => ({
      label: sourceName(source),
      parts: [{ text: category ?? externalId, href: safeUrl(url) }],
    })),
    pages(tr('Pages read'), [...item.pagesRead, ...item.sources]),
  ].filter(({ parts }) => parts.length > 0);
}
