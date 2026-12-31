/**
 * Fusion des fiches des sources ouvertes en candidats : un établissement = un candidat, avec la source de
 * chaque donnée et la liste des fiches qui l'ont trouvé. Deux fiches désignent le même établissement si elles partagent
 * un SIRET, un site (siteKey) ou un téléphone (E.164) à moins de 5 km, ou un nom proche tout près l'un de l'autre.
 * Puis pré-filtre gratuit (fermé, hors zone, studio de radio…) et score de priorité avant la vérification payante.
 * Fonctions pures, testées dans merge.spec.ts.
 */
import {
  kindLabel,
  kindPlural,
  leadKinds,
  normalizePhone,
  normalizeSiret,
  normalizeUrl,
  searchTargets,
  simplifyText,
  siteKey,
} from '../../../../sdk/server.js';
import type {
  DiscoveryOrigin,
  DiscoverySourceId,
  FreeSourceId,
  ResolvedArea,
} from '../../shared/types.js';
import { distanceMeters, inArea } from './area-logic.js';
import type { EntityKind, SourceRecord } from './types.js';

export const MERGE_FIELDS = [
  'name',
  'website',
  'phone',
  'email',
  'address',
  'siret',
  'location',
] as const;
export type MergeField = (typeof MERGE_FIELDS)[number];

/** Ordre de préférence des sources pour chaque donnée (la première qui en a une l'emporte) */
export const FIELD_PRIORITY: Record<MergeField, readonly FreeSourceId[]> = {
  name: ['osm', 'google', 'overture', 'foursquare', 'sirene'],
  website: ['osm', 'google', 'overture', 'foursquare'],
  phone: ['google', 'osm', 'overture', 'foursquare'],
  email: ['osm', 'overture', 'foursquare'],
  address: ['sirene', 'osm', 'google', 'overture', 'foursquare'],
  siret: ['sirene', 'osm'],
  location: ['osm', 'google', 'overture', 'foursquare', 'sirene'],
};

/** Candidat fusionné, prêt à entrer dans la réserve d'une recherche */
export interface MergedCandidate {
  name: string;
  entityType: EntityKind | null;
  categories: string[];
  website: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  postcode: string | null;
  city: string | null;
  country: string | null;
  latitude: number | null;
  longitude: number | null;
  siret: string | null;
  closed: boolean;
  /** Source qui le dit fermé */
  closedBy: FreeSourceId | null;
  confidence: number | null;
  fieldSources: Partial<Record<MergeField, FreeSourceId>>;
  origins: DiscoveryOrigin[];
}

// --- Similarité des noms ------------------------------------------------------------------------------------------------

/** Mots trop génériques pour distinguer deux établissements */
const GENERIC = new Set([
  'le',
  'la',
  'les',
  'l',
  'de',
  'du',
  'des',
  'd',
  'et',
  'the',
  'and',
  'a',
  'au',
  'aux',
  'en',
  'studio',
  'studios',
  'salle',
  'salles',
  'sarl',
  'sas',
  'sasu',
  'eurl',
  'association',
  'asso',
  'music',
  'musique',
  'club',
  'bar',
  'espace',
  'lieu',
]);

export function nameTokens(name: string): string[] {
  return simplifyText(name)
    .split(' ')
    .filter((word) => word.length >= 2 && !GENERIC.has(word));
}

/**
 * Similarité de deux noms, de 0 à 1 : 1 si mêmes mots significatifs ; 0,9 si l'un contient l'autre (5 lettres au
 * moins) ; sinon indice de Jaccard sur les mots significatifs.
 */
export function nameSimilarity(a: string, b: string): number {
  const left = simplifyText(a);
  const right = simplifyText(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const tokensA = new Set(nameTokens(a));
  const tokensB = new Set(nameTokens(b));
  const shortest = left.length < right.length ? left : right;
  if (shortest.length >= 5 && (left.includes(right) || right.includes(left))) return 0.9;
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  const common = [...tokensA].filter((token) => tokensB.has(token)).length;
  return common / (tokensA.size + tokensB.size - common);
}

// --- Regroupement ---------------------------------------------------------------------------------------------------

const hasPoint = (record: SourceRecord) => record.latitude !== null && record.longitude !== null;

function closeEnough(a: SourceRecord, b: SourceRecord, meters: number): boolean {
  if (!hasPoint(a) || !hasPoint(b)) return true;
  return (
    distanceMeters(
      { latitude: a.latitude!, longitude: a.longitude! },
      { latitude: b.latitude!, longitude: b.longitude! },
    ) <= meters
  );
}

/** Même établissement d'après le nom et la position (ou la ville sans coordonnées) */
export function sameByName(a: SourceRecord, b: SourceRecord): boolean {
  const similarity = nameSimilarity(a.name, b.name);
  if (hasPoint(a) && hasPoint(b)) {
    const meters = distanceMeters(
      { latitude: a.latitude!, longitude: a.longitude! },
      { latitude: b.latitude!, longitude: b.longitude! },
    );
    return (
      (similarity >= 1 && meters <= 1_000) ||
      (similarity >= 0.75 && meters <= 400) ||
      (similarity >= 0.6 && meters <= 150)
    );
  }
  const cityA = simplifyText(a.city);
  return similarity >= 1 && cityA !== '' && cityA === simplifyText(b.city);
}

class UnionFind {
  private readonly parent: number[];
  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, index) => index);
  }
  find(index: number): number {
    let root = index;
    while (this.parent[root] !== root) root = this.parent[root]!;
    let current = index;
    while (this.parent[current] !== root) {
      const next = this.parent[current]!;
      this.parent[current] = root;
      current = next;
    }
    return root;
  }
  union(a: number, b: number): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) this.parent[Math.max(rootA, rootB)] = Math.min(rootA, rootB);
  }
}

/** Identifiants forts d'une fiche : SIRET, site, téléphone */
export function recordIdentifiers(record: SourceRecord): {
  siret: string | null;
  site: string | null;
  phone: string | null;
} {
  const siret = normalizeSiret(record.siret);
  return {
    siret: siret && siret.length === 14 ? siret : null,
    site: siteKey(record.website),
    phone: record.phone ? normalizePhone(record.phone, record.country) : null,
  };
}

/** Regroupe les fiches qui désignent le même établissement (indices des fiches par groupe) */
export function clusterRecords(records: readonly SourceRecord[]): number[][] {
  const union = new UnionFind(records.length);
  const ids = records.map(recordIdentifiers);
  const bySiret = new Map<string, number>();
  const bySite = new Map<string, number[]>();
  const byPhone = new Map<string, number[]>();
  records.forEach((record, index) => {
    const { siret, site, phone } = ids[index]!;
    if (siret) {
      const other = bySiret.get(siret);
      if (other === undefined) bySiret.set(siret, index);
      else union.union(other, index);
    }
    // Site ou téléphone partagé (chaîne, agence…) : seulement à moins de 5 km
    for (const [map, key] of [
      [bySite, site],
      [byPhone, phone],
    ] as const) {
      if (!key) continue;
      const others = map.get(key) ?? [];
      for (const other of others)
        if (closeEnough(records[other]!, record, 5_000)) union.union(other, index);
      others.push(index);
      map.set(key, others);
    }
  });
  // Nom et position : comparaison avec les voisins d'une grille de ≈ 1 km
  const grid = new Map<string, number[]>();
  const cell = (lat: number, lon: number) => `${Math.floor(lat * 100)}:${Math.floor(lon * 100)}`;
  const byCity = new Map<string, number[]>();
  records.forEach((record, index) => {
    if (hasPoint(record)) {
      const lat = Math.floor(record.latitude! * 100);
      const lon = Math.floor(record.longitude! * 100);
      for (let dLat = -1; dLat <= 1; dLat += 1)
        for (let dLon = -1; dLon <= 1; dLon += 1)
          for (const other of grid.get(`${lat + dLat}:${lon + dLon}`) ?? [])
            if (sameByName(records[other]!, record)) union.union(other, index);
      const key = cell(record.latitude!, record.longitude!);
      grid.set(key, [...(grid.get(key) ?? []), index]);
    } else {
      const key = `${simplifyText(record.name)}|${simplifyText(record.city)}`;
      for (const other of byCity.get(key) ?? []) union.union(other, index);
      byCity.set(key, [...(byCity.get(key) ?? []), index]);
    }
  });
  // Une fiche sans coordonnées rejoint un groupe localisé de même nom et même ville
  records.forEach((record, index) => {
    if (hasPoint(record)) return;
    const name = simplifyText(record.name);
    const city = simplifyText(record.city);
    if (!name || !city) return;
    const match = records.findIndex(
      (other) =>
        hasPoint(other) && simplifyText(other.name) === name && simplifyText(other.city) === city,
    );
    if (match >= 0) union.union(match, index);
  });
  const groups = new Map<number, number[]>();
  records.forEach((_, index) => {
    const root = union.find(index);
    groups.set(root, [...(groups.get(root) ?? []), index]);
  });
  return [...groups.values()];
}

// --- Fusion ---------------------------------------------------------------------------------------------------------

function pick<K extends keyof SourceRecord>(
  group: readonly SourceRecord[],
  field: MergeField,
  read: (record: SourceRecord) => SourceRecord[K] | null,
): { value: SourceRecord[K] | null; source: FreeSourceId | null; record: SourceRecord | null } {
  for (const source of FIELD_PRIORITY[field]) {
    for (const record of group) {
      if (record.source !== source) continue;
      const value = read(record);
      if (value !== null && value !== undefined && value !== '') return { value, source, record };
    }
  }
  return { value: null, source: null, record: null };
}

/** Fiches d'un même établissement → candidat, avec la source de chaque donnée */
export function mergeGroup(group: readonly SourceRecord[]): MergedCandidate {
  const fieldSources: Partial<Record<MergeField, FreeSourceId>> = {};
  const take = <K extends keyof SourceRecord>(
    field: MergeField,
    read: (record: SourceRecord) => SourceRecord[K] | null,
  ) => {
    const result = pick<K>(group, field, read);
    if (result.source) fieldSources[field] = result.source;
    return result;
  };
  const name = take<'name'>('name', (record) => record.name.trim() || null);
  const website = take<'website'>('website', (record) => normalizeUrl(record.website));
  const phone = take<'phone'>('phone', (record) => record.phone?.trim() || null);
  const email = take<'email'>('email', (record) => record.email?.trim().toLowerCase() || null);
  const address = take<'address'>('address', (record) => record.address);
  const siret = take<'siret'>('siret', (record) => recordIdentifiers(record).siret);
  const location = take<'latitude'>('location', (record) =>
    hasPoint(record) ? record.latitude : null,
  );
  const closedRecord = group.find((record) => record.closed) ?? null;
  const kinds = new Set(group.map((record) => record.entityType).filter((kind) => kind !== null));
  const confidences = group.map((record) => record.confidence).filter((value) => value !== null);
  const seen = new Set<string>();
  const origins: DiscoveryOrigin[] = [];
  for (const record of group) {
    const key = `${record.source}:${record.externalId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    origins.push({
      source: record.source,
      externalId: record.externalId,
      url: record.url,
      license: record.license,
      category: record.category,
    });
  }
  const addressRecord = address.record;
  return {
    name: name.value ?? group[0]!.name,
    entityType:
      // Plusieurs avis : l'ordre des types tranche
      leadKinds().find(({ id }) => kinds.has(id))?.id ?? [...kinds][0] ?? null,
    categories: [
      ...new Set(
        group.map((record) => record.category).filter((value): value is string => !!value),
      ),
    ],
    website: website.value,
    phone: phone.value,
    email: email.value,
    address: address.value,
    postcode: addressRecord?.postcode ?? group.find((record) => record.postcode)?.postcode ?? null,
    city: addressRecord?.city ?? group.find((record) => record.city)?.city ?? null,
    country: group.find((record) => record.country)?.country ?? null,
    latitude: location.record?.latitude ?? null,
    longitude: location.record?.longitude ?? null,
    siret: siret.value,
    closed: closedRecord !== null,
    closedBy: closedRecord?.source ?? null,
    confidence: confidences.length ? Math.max(...confidences) : null,
    fieldSources,
    origins,
  };
}

/** Toutes les fiches → candidats fusionnés */
export function mergeRecords(records: readonly SourceRecord[]): MergedCandidate[] {
  return clusterRecords(records).map((indexes) =>
    mergeGroup(indexes.map((index) => records[index]!)),
  );
}

/** Ajoute à un candidat les fiches d'un autre (même établissement) sans écraser ses données */
export function absorb(target: MergedCandidate, other: MergedCandidate): MergedCandidate {
  const known = new Set(target.origins.map((origin) => `${origin.source}:${origin.externalId}`));
  const merged: MergedCandidate = {
    ...target,
    origins: [
      ...target.origins,
      ...other.origins.filter((origin) => !known.has(`${origin.source}:${origin.externalId}`)),
    ],
    categories: [...new Set([...target.categories, ...other.categories])],
    fieldSources: { ...target.fieldSources },
  };
  for (const field of ['website', 'phone', 'email', 'address', 'siret'] as const) {
    if (!merged[field] && other[field]) {
      merged[field] = other[field];
      const source = other.fieldSources[field];
      if (source) merged.fieldSources[field] = source;
    }
  }
  return merged;
}

// --- Identité face aux candidats et prospects existants --------------------------------------------------------------

/** Clés compatibles avec candidateKeys (site:, phone:, name:nom|ville) + siret: */
export function mergedKeys(candidate: MergedCandidate): string[] {
  const keys: string[] = [];
  if (candidate.siret) keys.push(`siret:${candidate.siret}`);
  const site = siteKey(candidate.website);
  if (site) keys.push(`site:${site}`);
  const phone = normalizePhone(candidate.phone, candidate.country);
  if (phone) keys.push(`phone:${phone}`);
  const name = simplifyText(candidate.name);
  if (name) keys.push(`name:${name}|${simplifyText(candidate.city)}`);
  return keys;
}

// --- Pré-filtre et priorité -------------------------------------------------------------------------------------------

/**
 * Raison d'écarter un candidat avant toute vérification payante, ou null s'il mérite d'être vérifié : fermé selon une
 * source, sans nom, hors zone, hors du type cherché, écarté par un module, confiance trop faible.
 */
export function prefilterReason(
  candidate: MergedCandidate,
  input: { area: Pick<ResolvedArea, 'bbox'>; kinds: readonly EntityKind[]; minConfidence: number },
): string | null {
  if (!candidate.name.trim()) return 'Sans nom';
  if (candidate.closed)
    return `Fermé selon ${candidate.closedBy ? SOURCE_NAMES[candidate.closedBy] : 'une source'}`;
  if (!inArea(input.area, candidate.latitude, candidate.longitude)) return 'Hors de la zone';
  if (candidate.entityType && !input.kinds.includes(candidate.entityType))
    return `${kindLabel(candidate.entityType)} (la recherche vise des ${input.kinds.map((kind) => kindPlural(kind).toLowerCase()).join(' et des ')})`;
  const rejected = searchTargets().reject({ name: candidate.name, kind: candidate.entityType });
  if (rejected) return rejected;
  const onlyOverture = candidate.origins.every((origin) => origin.source === 'overture');
  if (onlyOverture && candidate.confidence !== null && candidate.confidence < input.minConfidence)
    return 'Confiance Overture trop faible';
  return null;
}

const SOURCE_NAMES: Record<FreeSourceId, string> = {
  sirene: 'Sirene',
  osm: 'OpenStreetMap',
  overture: 'Overture',
  foursquare: 'Foursquare',
  google: 'Google',
};

/** Priorité de vérification (plus haut d'abord) : plusieurs sources, site, téléphone, SIRET, confiance */
export function candidateScore(candidate: MergedCandidate): number {
  const sources = new Set(candidate.origins.map((origin) => origin.source)).size;
  let score = sources * 20;
  if (candidate.website) score += 15;
  if (candidate.phone) score += 10;
  if (candidate.siret) score += 5;
  if (candidate.email) score += 3;
  if (candidate.confidence !== null) score += candidate.confidence * 10;
  if (sources === 1 && candidate.origins[0]?.source === 'sirene') score -= 10;
  return Math.round(score * 10) / 10;
}

/** Note de découverte lisible : sources et catégories */
export function discoveryNoteOf(candidate: MergedCandidate): string {
  const parts = candidate.origins.map(
    (origin) => `${SOURCE_NAMES[origin.source]}${origin.category ? ` (${origin.category})` : ''}`,
  );
  return `Données ouvertes : ${[...new Set(parts)].join(' ; ')}`.slice(0, 600);
}

/** Libellé court d'une source pour les raisons et les notes */
export const sourceName = (source: DiscoverySourceId) =>
  source === 'claude' ? 'Claude' : SOURCE_NAMES[source];
