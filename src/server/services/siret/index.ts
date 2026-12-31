/**
 * Vérification d'un SIRET/SIREN avec l'API publique « Recherche d'entreprises » (recherche-entreprises.api.gouv.fr,
 * gratuite, sans clé) : raison sociale officielle, adresse, code NAF, établissement actif ou fermé.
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
    /** Enseignes (noms commerciaux) de l'établissement */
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

/** Établissement correspondant au SIRET cherché (ou le siège pour un SIREN) */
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
  // Unité légale : A active, C cessée ; établissement : A actif, F fermé
  if (result.etat_administratif === 'C' || etablissement?.etat_administratif === 'F')
    return 'closed';
  if (result.etat_administratif === 'A' || etablissement?.etat_administratif === 'A')
    return 'active';
  return 'unknown';
}

/** Écarts entre la fiche et le registre (nom, ville) ; pur, testé dans siret.spec.ts */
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

// --- Recherche par nom et ville : contrôle d'entreprise d'un candidat sans SIRET ------------------------------

/** Mots significatifs d'un nom (3 lettres au moins, sans les mots de forme juridique ou trop génériques) */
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
 * Correspondance sûre entre un candidat (nom commercial + ville) et un résultat du registre : la commune de
 * l'établissement est la ville du candidat, et le nom officiel (ou complet) contient le nom du candidat, ou partage tous
 * ses mots significatifs. Sinon null : mieux vaut « introuvable » qu'une mauvaise entreprise. Pur, testé dans siret.spec.ts.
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
  // Commune exacte, ou adresse qui finit par « code postal + ville » (arrondissement accepté) : « Montreuil » ne
  // correspond pas à « Montreuil-sur-Ille »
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
    // Un seul mot significatif (« La Maroquinerie ») : le nom officiel ne doit rien dire d'autre, hors ville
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
    // Nom officiel ou complet de l'entreprise, sinon l'enseigne d'un établissement de la ville
    const legalOk = [result.nom_complet, result.nom_raison_sociale].some(nameMatches);
    const byEnseigne = etablissements.find((e) => (e.liste_enseignes ?? []).some(nameMatches));
    if (legalOk) matches.push({ result, etablissement: byEnseigne ?? etablissements[0]! });
    else if (byEnseigne) matches.push({ result, etablissement: byEnseigne });
  }
  // Une entreprise active passe avant une homonyme fermée
  return (
    matches.find((m) => statusOf(m.result, m.etablissement) === 'active') ?? matches[0] ?? null
  );
}

/** Statut au registre d'un résultat (unité légale + établissement retenu) */
export function registryStatus(
  result: Result,
  etablissement: z.infer<typeof EtablissementSchema> | null,
): SiretCheck['status'] {
  return statusOf(result, etablissement);
}

/** Recherche par nom et ville ; null si aucune correspondance sûre, lève une erreur si l'API ne répond pas */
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
