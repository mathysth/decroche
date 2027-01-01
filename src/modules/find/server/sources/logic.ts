/**
 * Pure logic around sources: sources of a search, identity keys of candidates and existing leads, enriched verification
 * prompt and preservation of open data after verification by Claude. Tested in logic.spec.ts.
 */
import { normalizeSiret, simplifyText } from '../../../../sdk/server.js';
import {
  type DiscoveryItem,
  type DiscoveryOrigin,
  type DiscoverySourceId,
  type SearchSourcesSelection,
  type SourcesConfig,
} from '../../shared/types.js';
import { candidateKeys } from '../search/logic.js';

/** Sources of a search: those saved for it, otherwise the sources ticked by default. Removed ones disappear. */
export function resolveSelection(
  stored: Partial<SearchSourcesSelection> | null,
  config: SourcesConfig,
): SearchSourcesSelection {
  const sources = { ...config.enabled };
  for (const [source, value] of Object.entries(stored?.sources ?? {}))
    if (source in sources && typeof value === 'boolean') sources[source] = value;
  const areaQuery =
    typeof stored?.areaQuery === 'string' && stored.areaQuery.trim()
      ? stored.areaQuery.trim().slice(0, 200)
      : null;
  return { sources, areaQuery };
}

/** Keys of a candidate or an existing lead (site:, phone:, name:name|city, siret:) */
export function identityKeys(input: {
  name: string | null;
  website: string | null;
  city: string | null;
  phone: string | null;
  country: string | null;
  siret: string | null;
}): string[] {
  const keys = input.name
    ? candidateKeys({
        name: input.name,
        website: input.website,
        city: input.city,
        phone: input.phone,
        country: input.country,
      })
    : [];
  const siret = normalizeSiret(input.siret);
  if (siret && siret.length === 14) keys.push(`siret:${siret}`);
  return keys;
}

/** Keys of a lead (columns already normalized: site_key, phone_key) */
export function leadKeys(row: {
  name: string | null;
  city: string | null;
  site_key: string | null;
  phone_key: string | null;
  siret: string | null;
}): string[] {
  const keys: string[] = [];
  if (row.site_key) keys.push(`site:${row.site_key}`);
  if (row.phone_key) keys.push(`phone:${row.phone_key}`);
  const name = simplifyText(row.name);
  if (name && row.city) keys.push(`name:${name}|${simplifyText(row.city)}`);
  const siret = normalizeSiret(row.siret);
  if (siret && siret.length === 14) keys.push(`siret:${siret}`);
  return keys;
}

/** Merges two lists of records (without duplicates) */
export function unionOrigins(
  a: readonly DiscoveryOrigin[],
  b: readonly DiscoveryOrigin[],
): DiscoveryOrigin[] {
  const seen = new Set(a.map((origin) => `${origin.source}:${origin.externalId}`));
  return [...a, ...b.filter((origin) => !seen.has(`${origin.source}:${origin.externalId}`))];
}

/** Lines added to the verification prompt: what the open sources already say about the candidate */
export function openDataPrompt(
  item: Pick<DiscoveryItem, 'origins' | 'phone' | 'email' | 'address' | 'siret' | 'fieldSources'>,
): string {
  if (item.origins.length === 0) return '';
  const lines = item.origins.map(
    (origin) =>
      `- ${origin.source}${origin.category ? ` (${origin.category})` : ''}${origin.url ? ` : ${origin.url}` : ''}`,
  );
  const facts = [
    item.address ? `adresse ${item.address}` : null,
    item.phone ? `téléphone ${item.phone}` : null,
    item.email ? `e-mail ${item.email}` : null,
    item.siret ? `SIRET ${item.siret}` : null,
  ].filter(Boolean);
  return [
    `Trouvé dans des données ouvertes (à confirmer, elles peuvent être anciennes) :\n${lines.join('\n')}`,
    facts.length ? `Données ouvertes : ${facts.join(' ; ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const KEPT_FIELDS = ['website', 'phone', 'email', 'siret'] as const;
type KeptField = (typeof KEPT_FIELDS)[number];

/**
 * After verification by Claude: a piece of data Claude could not source (null) but that an open source gave is kept,
 * with the record's page as the source. Data found by Claude becomes “claude”. Pure: returns the fields to write on top
 * of the verification update.
 */
export function keepOpenData(
  item: Pick<DiscoveryItem, 'origins' | 'fieldSources' | KeptField>,
  update: Partial<Record<KeptField, string | null>> & { contact_sources_json?: string | null },
): {
  values: Partial<Record<KeptField, string | null>>;
  contactSources: Record<string, string | null>;
  fieldSources: Record<string, DiscoverySourceId>;
} {
  const contactSources = update.contact_sources_json
    ? (JSON.parse(update.contact_sources_json) as Record<string, string | null>)
    : {};
  const fieldSources: Record<string, DiscoverySourceId> = { ...item.fieldSources };
  const values: Partial<Record<KeptField, string | null>> = {};
  for (const field of KEPT_FIELDS) {
    const found = update[field];
    const previous = item[field];
    const source = item.fieldSources[field];
    if (found) {
      if (!previous || simplifyText(found) !== simplifyText(previous))
        fieldSources[field] = 'claude';
      continue;
    }
    if (previous && source && source !== 'claude') {
      values[field] = previous;
      const origin = item.origins.find((entry) => entry.source === source);
      contactSources[field] = origin?.url ?? null;
    }
  }
  return { values, contactSources, fieldSources };
}
