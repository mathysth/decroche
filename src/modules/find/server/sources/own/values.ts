/**
 * Valeurs reçues d'une source ajoutée ou d'un module distant : rien n'y est sûr. Chaque valeur est remise au propre,
 * raccourcie ou écartée avant d'entrer dans la base. Fonctions pures, testées dans values.spec.ts.
 */
import { createHash } from 'node:crypto';

import {
  normalizeEmail,
  normalizeSiret,
  normalizeUrl,
  safeUrl,
  simplifyText,
} from '../../../../../sdk/server.js';
import type { FieldMapping, FieldPath, OwnField } from '../../../shared/own-sources.js';
import type { SourceRecord } from '../types.js';

/** Valeur à ce chemin ; seulement ce que la réponse contient vraiment, jamais ce que JavaScript y ajoute */
export function valueAt(source: unknown, path: FieldPath): unknown {
  let value = source;
  for (const step of path) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, step))
      return undefined;
    value = (value as Record<string, unknown>)[step];
  }
  return value;
}

/** Texte, nombre, ou le premier d'une liste ; le reste ne se lit pas */
export function plainValue(value: unknown): string | null {
  if (Array.isArray(value)) return value.length ? plainValue(value[0]) : null;
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : null;
  if (typeof value === 'boolean') return String(value);
  return typeof value === 'string' ? value : null;
}

export function cleanText(value: unknown, max: number): string | null {
  const text = plainValue(value)
    ?.slice(0, max * 4)
    // Caractères invisibles et changements de sens d'écriture, qui peuvent maquiller un nom
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\s]+/gu, ' ')
    .trim()
    .slice(0, max)
    .trim();
  return text || null;
}

function webAddress(value: unknown): string | null {
  const text = cleanText(value, 500);
  if (!text) return null;
  // « exemple.fr » passe, « Voir le site » non
  if (!/^https?:\/\//i.test(text) && !/^[\p{L}\d-]+(\.[\p{L}\d-]+)+([/?#]|$)/u.test(text))
    return null;
  const url = safeUrl(normalizeUrl(text));
  return url && !/^https?:\/\/[^/]*@/i.test(url) ? url : null;
}
const phoneNumber = (value: unknown): string | null => {
  const text = cleanText(value, 60)?.replace(/^tel:/i, '') ?? null;
  return text && /^[+(]?\d[\d\s().+/-]{4,30}$/.test(text) ? text : null;
};
const coordinate = (value: unknown, max: number): number | null => {
  const text = cleanText(value, 40)?.replace(',', '.');
  const number = text ? Number(text) : NaN;
  return Number.isFinite(number) && Math.abs(number) <= max ? number : null;
};

export type RawLead = Partial<Record<OwnField, unknown>> & { closed?: boolean };

export function readMapping(item: unknown, mapping: FieldMapping): RawLead {
  return Object.fromEntries(
    Object.entries(mapping).map(([field, path]) => [field, valueAt(item, path)]),
  );
}

/** Une fiche propre ; null sans nom */
export function toRecord(
  raw: RawLead,
  from: { source: string; name: string; kind: string | null; country: string | null },
): SourceRecord | null {
  const name = cleanText(raw.name, 200);
  if (!name) return null;
  const latitude = coordinate(raw.latitude, 90);
  const longitude = coordinate(raw.longitude, 180);
  // 0, 0 est au milieu de l'océan : une position absente mal écrite
  const placed = latitude !== null && longitude !== null && (latitude !== 0 || longitude !== 0);
  const country = cleanText(raw.country, 60)?.toUpperCase() ?? null;
  const siret = normalizeSiret(cleanText(raw.siret, 30));
  const address = cleanText(raw.address, 300);
  const city = cleanText(raw.city, 120);
  return {
    source: from.source,
    externalId:
      cleanText(raw.externalId, 200) ??
      createHash('sha256')
        .update([name, address, city].map(simplifyText).join('|'))
        .digest('hex')
        .slice(0, 32),
    name,
    entityType: from.kind,
    category: cleanText(raw.category, 200),
    website: webAddress(raw.website),
    phone: phoneNumber(raw.phone),
    email: normalizeEmail(cleanText(raw.email, 254)),
    address,
    postcode: cleanText(raw.postcode, 20),
    city,
    country: country && /^[A-Z]{2}$/.test(country) ? country : from.country,
    latitude: placed ? latitude : null,
    longitude: placed ? longitude : null,
    siret: siret?.length === 14 ? siret : null,
    closed: raw.closed === true,
    confidence: null,
    url: webAddress(raw.url),
    license: from.name,
  };
}
