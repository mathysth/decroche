/**
 * Logique pure autour des sources : sources d'une recherche, clés d'identité des candidats et prospects
 * existants, prompt de vérification enrichi et conservation des données ouvertes après la vérification par Claude.
 * Testé dans logic.spec.ts.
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

/** Sources d'une recherche : celles enregistrées pour elle, sinon les sources cochées par défaut. Les retirées disparaissent. */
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

/** Clés d'un candidat ou d'un prospect existant (site:, phone:, name:nom|ville, siret:) */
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

/** Clés d'un prospect (colonnes déjà normalisées : site_key, phone_key) */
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

/** Fusionne deux listes de fiches (sans doublon) */
export function unionOrigins(
  a: readonly DiscoveryOrigin[],
  b: readonly DiscoveryOrigin[],
): DiscoveryOrigin[] {
  const seen = new Set(a.map((origin) => `${origin.source}:${origin.externalId}`));
  return [...a, ...b.filter((origin) => !seen.has(`${origin.source}:${origin.externalId}`))];
}

/** Lignes ajoutées au prompt de vérification : ce que les sources ouvertes disent déjà du candidat */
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
 * Après la vérification par Claude : une donnée que Claude n'a pas pu sourcer (null) mais qu'une source ouverte donnait
 * est gardée, avec la page de la fiche comme source. Les données trouvées par Claude passent en « claude ».
 * Pur : renvoie les champs à écrire en plus de la mise à jour de la vérification.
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
