/**
 * Check of a SIRET/SIREN with the public API “Recherche d'entreprises” (recherche-entreprises.api.gouv.fr, free, no
 * key): official company name, address, NAF code, establishment active or closed.
 */
import { FetchError } from '../scraper/fetcher.js';
import { z } from 'zod';

import type { LeadRecord, SiretCheck } from '../../../shared/types.js';
import { simplifyText } from '../../../shared/normalize.js';
import { USER_AGENT } from '../scraper/fetcher.js';

const API_URL = 'https://recherche-entreprises.api.gouv.fr/search';

const EtablissementSchema = z
  .object({
    siret: z.string().nullish(),
    adresse: z.string().nullish(),
    activite_principale: z.string().nullish(),
    etat_administratif: z.string().nullish(),
    libelle_commune: z.string().nullish(),
    /** Trade names of the establishment */
    liste_enseignes: z.array(z.string()).nullish(),
  })
  .passthrough();

const ResultSchema = z
  .object({
    siren: z.string(),
    nom_complet: z.string().nullish(),
    nom_raison_sociale: z.string().nullish(),
    activite_principale: z.string().nullish(),
    etat_administratif: z.string().nullish(),
    siege: EtablissementSchema.nullish(),
    matching_etablissements: z.array(EtablissementSchema).nullish(),
  })
  .passthrough();

const ResponseSchema = z.object({ results: z.array(ResultSchema) }).passthrough();

type Result = z.infer<typeof ResultSchema>;

/** Establishment matching the SIRET searched for (or the head office for a SIREN) */
function pickEtablissement(result: Result, query: string) {
  if (query.length === 14) {
    const match = [
      ...(result.matching_etablissements ?? []),
      ...(result.siege ? [result.siege] : []),
    ].find((e) => e.siret === query);
    if (match) return match;
  }
  return result.siege ?? null;
}

function statusOf(
  result: Result,
  etablissement: z.infer<typeof EtablissementSchema> | null,
): SiretCheck['status'] {
  // Legal unit: A active, C ceased; establishment: A active, F closed
  if (result.etat_administratif === 'C' || etablissement?.etat_administratif === 'F')
    return 'closed';
  if (result.etat_administratif === 'A' || etablissement?.etat_administratif === 'A')
    return 'active';
  return 'unknown';
}

/** Differences between the record and the register (name, city); pure, tested in siret.spec.ts */
export function siretMismatches(
  check: Pick<SiretCheck, 'officialName' | 'address' | 'status'>,
  record: Pick<LeadRecord, 'name' | 'legalName' | 'city'>,
): string[] {
  const mismatches: string[] = [];
  if (check.status === 'closed')
    mismatches.push('Établissement fermé ou entreprise cessée au registre');
  const official = simplifyText(check.officialName);
  if (official) {
    const names = [record.name, record.legalName].map((name) => simplifyText(name)).filter(Boolean);
    const words = (value: string) => new Set(value.split(' ').filter((word) => word.length >= 3));
    const officialWords = words(official);
    const overlaps = names.some(
      (name) =>
        name.includes(official) ||
        official.includes(name) ||
        [...words(name)].some((word) => officialWords.has(word)),
    );
    if (names.length > 0 && !overlaps)
      mismatches.push(`Nom officiel différent : « ${check.officialName} »`);
  }
  const city = simplifyText(record.city);
  if (city && check.address && !simplifyText(check.address).includes(city)) {
    mismatches.push(`Ville différente au registre : « ${check.address} »`);
  }
  return mismatches;
}

export async function checkSiret(
  query: string,
  record: Pick<LeadRecord, 'name' | 'legalName' | 'city'>,
): Promise<SiretCheck> {
  const base: SiretCheck = {
    query,
    found: false,
    siren: null,
    siret: null,
    officialName: null,
    address: null,
    naf: null,
    status: 'unknown',
    mismatches: [],
    checkedAt: new Date().toISOString(),
    error: null,
  };
  let response: Response;
  try {
    response = await fetch(`${API_URL}?q=${encodeURIComponent(query)}&page=1&per_page=1`, {
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { ...base, error: 'API Recherche d’entreprises injoignable' };
  }
  if (!response.ok)
    return { ...base, error: `API Recherche d’entreprises : HTTP ${response.status}` };
  const parsed = ResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success)
    return { ...base, error: 'Réponse inattendue de l’API Recherche d’entreprises' };
  const result = parsed.data.results.find((item) => item.siren === query.slice(0, 9));
  if (!result) return { ...base, mismatches: ['Numéro introuvable au registre'] };
  const etablissement = pickEtablissement(result, query);
  const check: SiretCheck = {
    ...base,
    found: true,
    siren: result.siren,
    siret: etablissement?.siret ?? null,
    officialName: result.nom_raison_sociale ?? result.nom_complet ?? null,
    address: etablissement?.adresse ?? null,
    naf: etablissement?.activite_principale ?? result.activite_principale ?? null,
    status: statusOf(result, etablissement),
  };
  return { ...check, mismatches: siretMismatches(check, record) };
}

// --- Search by name and city: company check of a candidate without a SIRET ------------------------------------

/** Significant words of a name (at least 3 letters, without legal form words or overly generic ones) */
const GENERIC_WORDS = new Set([
  'sarl',
  'sas',
  'sasu',
  'eurl',
  'sci',
  'association',
  'asso',
  'les',
  'des',
  'the',
  'studio',
  'studios',
  'salle',
  'salles',
  'music',
  'musique',
]);

function significantWords(value: string | null | undefined): Set<string> {
  return new Set(
    simplifyText(value)
      .split(' ')
      .filter((word) => word.length >= 3 && !GENERIC_WORDS.has(word)),
  );
}

export interface NameCityMatch {
  result: Result;
  etablissement: z.infer<typeof EtablissementSchema> | null;
}

/**
 * Reliable match between a candidate (trade name + city) and a register result: the establishment's town is the
 * candidate's city, and the official (or full) name contains the candidate's name, or shares all its significant words.
 * Otherwise null: better “not found” than the wrong company. Pure, tested in siret.spec.ts.
 */
export function pickNameCityMatch(
  results: readonly Result[],
  name: string,
  city: string | null | undefined,
): NameCityMatch | null {
  const wantedCity = simplifyText(city);
  const wantedName = simplifyText(name);
  const wantedWords = significantWords(name);
  if (!wantedCity || !wantedName) return null;
  const cityWords = new Set(wantedCity.split(' '));
  // Exact town, or an address ending with “postcode + city” (arrondissement accepted): “Montreuil” does not match
  // “Montreuil-sur-Ille”
  const cityAtEnd = new RegExp(`(^| )\\d{5} ${wantedCity}( \\d{1,2})?$`);
  const inCity = (e: z.infer<typeof EtablissementSchema>) =>
    simplifyText(e.libelle_commune) === wantedCity || cityAtEnd.test(simplifyText(e.adresse));
  const nameMatches = (candidate: string | null | undefined): boolean => {
    const official = simplifyText(candidate);
    if (!official) return false;
    if (` ${official} `.includes(` ${wantedName} `) || official === wantedName) return true;
    if (wantedName.includes(official) && official.length >= 4) return true;
    if (wantedWords.size === 0) return false;
    const words = significantWords(official);
    if (![...wantedWords].every((word) => words.has(word))) return false;
    // A single significant word (“La Maroquinerie”): the official name must say nothing else, apart from the city
    if (wantedWords.size === 1)
      return [...words].every((word) => wantedWords.has(word) || cityWords.has(word));
    return true;
  };
  const matches: NameCityMatch[] = [];
  for (const result of results) {
    const etablissements = [
      ...(result.matching_etablissements ?? []),
      ...(result.siege ? [result.siege] : []),
    ].filter(inCity);
    if (etablissements.length === 0) continue;
    // Official or full name of the company, otherwise the trade name of an establishment in the city
    const legalOk = [result.nom_complet, result.nom_raison_sociale].some(nameMatches);
    const byEnseigne = etablissements.find((e) => (e.liste_enseignes ?? []).some(nameMatches));
    if (legalOk) matches.push({ result, etablissement: byEnseigne ?? etablissements[0]! });
    else if (byEnseigne) matches.push({ result, etablissement: byEnseigne });
  }
  // An active company comes before a closed one with the same name
  return (
    matches.find((m) => statusOf(m.result, m.etablissement) === 'active') ?? matches[0] ?? null
  );
}

/** Register status of a result (legal unit + selected establishment) */
export function registryStatus(
  result: Result,
  etablissement: z.infer<typeof EtablissementSchema> | null,
): SiretCheck['status'] {
  return statusOf(result, etablissement);
}

/** Search by name and city; null if no reliable match, throws an error if the API does not respond */
export async function searchCompanyByName(
  name: string,
  city: string | null | undefined,
): Promise<NameCityMatch | null> {
  const query = `${name} ${city ?? ''}`.trim();
  const response = await fetch(`${API_URL}?q=${encodeURIComponent(query)}&page=1&per_page=10`, {
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new FetchError(`API Recherche d’entreprises : HTTP ${response.status}`);
  const parsed = ResponseSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new FetchError('Réponse inattendue de l’API Recherche d’entreprises');
  return pickNameCityMatch(parsed.data.results, name, city);
}

export type RegistryResult = Result;
