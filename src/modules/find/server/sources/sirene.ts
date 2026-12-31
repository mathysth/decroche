/**
 * Sirene via l'API Recherche d'entreprises (recherche-entreprises.api.gouv.fr, gratuite, sans clé) : établissements
 * actifs par code NAF et département. Limite publiée : 7 requêtes par seconde par adresse IP (429 + Retry-After
 * au-delà), 10 000 résultats au plus par requête (page × per_page ≤ 10 000, per_page ≤ 25). Licence Ouverte 2.0.
 * https://recherche-entreprises.api.gouv.fr/docs/
 *
 * Le filtre activite_principale porte sur l'unité légale ; les établissements de la zone sont dans
 * matching_etablissements (filtrés par département). On garde ceux qui sont actifs et dans la zone.
 */
import { z } from 'zod';

import { fetchJson, normalizeSiret, throttled, withRetry } from '../../../../sdk/server.js';

import type { ResolvedArea, SireneNafRule, TermsByKind } from '../../shared/types.js';
import { inArea } from './area-logic.js';
import { isNamed, stemsOf, wordParams, wordsWithout } from './names.js';
import { OK, roundedBox, type SourceDefinition } from './registry.js';
import { SourceSkipped, type SourceQuery, type SourceRecord, type SourceResult } from './types.js';

const API_URL = 'https://recherche-entreprises.api.gouv.fr/search';
export const SIRENE_LICENSE = 'Licence Ouverte 2.0 (Etalab), Insee Sirene';
const PER_PAGE = 25;
/** Au plus 15 départements par recherche (une région) */
const MAX_DEPARTEMENTS = 15;

const EtablissementSchema = z
  .object({
    siret: z.string(),
    adresse: z.string().nullish(),
    code_postal: z.string().nullish(),
    libelle_commune: z.string().nullish(),
    latitude: z.union([z.string(), z.number()]).nullish(),
    longitude: z.union([z.string(), z.number()]).nullish(),
    activite_principale: z.string().nullish(),
    activite_principale_naf25: z.string().nullish(),
    etat_administratif: z.string().nullish(),
    liste_enseignes: z.array(z.string()).nullish(),
    nom_commercial: z.string().nullish(),
  })
  .passthrough();

const ResultSchema = z
  .object({
    siren: z.string(),
    nom_complet: z.string().nullish(),
    nom_raison_sociale: z.string().nullish(),
    activite_principale: z.string().nullish(),
    etat_administratif: z.string().nullish(),
    matching_etablissements: z.array(EtablissementSchema).nullish(),
  })
  .passthrough();

const ResponseSchema = z
  .object({
    results: z.array(ResultSchema),
    total_results: z.number().nullish(),
    total_pages: z.number().nullish(),
  })
  .passthrough();

export type SireneResult = z.infer<typeof ResultSchema>;

const titleCase = (value: string) =>
  value
    .toLowerCase()
    .replace(
      /(^|[\s'’(-])(\p{L})/gu,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    );

const toNumber = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Un code d'activité à demander ; `code` null : on cherche les mots dans tous les noms */
type Rule = Pick<SireneNafRule, 'label' | 'entityType'> & { code: string | null };

/**
 * Résultats de l'API → fiches : un établissement actif (état A) dans la zone = une fiche. Le nom retenu est l'enseigne,
 * sinon le nom commercial, sinon le nom de l'entreprise. `words` : l'un d'eux doit être dans un de ses noms, l'API les
 * cherche aussi dans l'adresse et les dirigeants. Pur, testé dans sirene.spec.ts.
 */
export function sireneRecords(
  results: readonly SireneResult[],
  rule: Rule,
  area: Pick<ResolvedArea, 'bbox'>,
  words: readonly string[] = [],
): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const result of results) {
    if (result.etat_administratif === 'C') continue;
    for (const etablissement of result.matching_etablissements ?? []) {
      if (etablissement.etat_administratif !== 'A') continue;
      const siret = normalizeSiret(etablissement.siret);
      if (!siret || siret.length !== 14) continue;
      const latitude = toNumber(etablissement.latitude);
      const longitude = toNumber(etablissement.longitude);
      if (!inArea(area, latitude, longitude)) continue;
      const legal = result.nom_raison_sociale ?? result.nom_complet ?? '';
      const raw =
        etablissement.liste_enseignes?.find((value) => value.trim()) ??
        etablissement.nom_commercial ??
        legal;
      const name = titleCase(raw.trim());
      if (!name) continue;
      const names = [name, legal, etablissement.nom_commercial, result.nom_complet];
      if (words.length && !names.some((value) => isNamed(value, words))) continue;
      const naf = etablissement.activite_principale ?? result.activite_principale ?? rule.code;
      const activity = naf ? `NAF ${naf}` : null;
      records.push({
        source: 'sirene',
        externalId: siret,
        name,
        entityType: rule.entityType,
        category:
          activity &&
          `${activity}${naf === rule.code && rule.label ? ` ${rule.label}` : ''}${
            etablissement.activite_principale_naf25
              ? ` (NAF 2025 ${etablissement.activite_principale_naf25})`
              : ''
          }`,
        website: null,
        phone: null,
        email: null,
        address: etablissement.adresse ? titleCase(etablissement.adresse) : null,
        postcode: etablissement.code_postal ?? null,
        city: etablissement.libelle_commune ? titleCase(etablissement.libelle_commune) : null,
        country: 'FR',
        latitude,
        longitude,
        siret,
        closed: false,
        confidence: null,
        url: `https://annuaire-entreprises.data.gouv.fr/etablissement/${siret}`,
        license: SIRENE_LICENSE,
      });
    }
  }
  return records;
}

/** Paramètres d'une requête (un code NAF ou un mot-clé, ou les deux, une page) ; pur, testé dans sirene.spec.ts */
export function sireneParams(input: {
  code: string | null;
  keyword: string | null;
  departements: readonly string[];
  page: number;
}): URLSearchParams {
  const params = new URLSearchParams({
    ...(input.code ? { activite_principale: input.code } : {}),
    departement: input.departements.join(','),
    etat_administratif: 'A',
    per_page: String(PER_PAGE),
    page: String(input.page),
    limite_matching_etablissements: '100',
  });
  if (input.keyword) params.set('q', input.keyword);
  return params;
}

const codesByKind = ({ config }: SourceQuery): TermsByKind => {
  const codes: TermsByKind = {};
  for (const { entityType, code, enabled } of config.sirene.naf)
    if (enabled) (codes[entityType] ??= []).push(code);
  return codes;
};
const wordsOf = (query: SourceQuery) => wordsWithout(codesByKind(query), query);

async function fetchSirene(query: SourceQuery): Promise<SourceResult> {
  const { area, kinds, config } = query;
  if (area.countryCode !== 'FR') throw new SourceSkipped('Sirene ne couvre que la France.');
  if (area.departements.length === 0)
    throw new SourceSkipped(
      'Zone sans département français reconnu (précise une ville ou un département).',
    );
  if (area.departements.length > MAX_DEPARTEMENTS)
    throw new SourceSkipped(
      `Zone trop large pour Sirene (${area.departements.length} départements).`,
    );
  const rules: (Rule & { keywords: string[]; named?: string[] })[] = [
    ...config.sirene.naf.filter((rule) => rule.enabled && kinds.includes(rule.entityType)),
    ...Object.entries(wordsOf(query)).map(([entityType, words]) => ({
      code: null,
      label: '',
      entityType,
      keywords: stemsOf(words),
      named: words,
    })),
  ];
  if (rules.length === 0)
    throw new SourceSkipped('Aucun code NAF actif pour ce type d’établissement.');

  const records = new Map<string, SourceRecord>();
  let requests = 0;
  let truncated = false;
  for (const rule of rules) {
    const keywords = rule.keywords.length ? rule.keywords : rule.code ? [null] : [];
    for (const keyword of keywords) {
      for (let page = 1; page <= config.sirene.maxPagesPerQuery; page += 1) {
        const params = sireneParams({
          code: rule.code,
          keyword,
          departements: area.departements,
          page,
        });
        const data = await withRetry(() =>
          throttled('recherche-entreprises', 350, () =>
            fetchJson(`${API_URL}?${params.toString()}`, { timeoutMs: 20_000 }),
          ),
        );
        requests += 1;
        const parsed = ResponseSchema.parse(data);
        for (const record of sireneRecords(parsed.results, rule, area, rule.named))
          records.set(record.externalId, record);
        const totalPages = parsed.total_pages ?? 1;
        if (page >= totalPages) break;
        if (page === config.sirene.maxPagesPerQuery) truncated = true;
      }
    }
  }
  return {
    records: [...records.values()],
    detail: `${requests} requête${requests > 1 ? 's' : ''}, départements ${area.departements.join(', ')}${
      truncated ? ' (limite de pages atteinte)' : ''
    }`,
  };
}

export const sireneSource: SourceDefinition = {
  id: 'sirene',
  name: 'Sirene',
  type: 'builtin',
  enabledByDefault: true,
  registerOnly: true,
  fetch: fetchSirene,
  availability: () => OK,
  rank: { name: 50, address: 10, siret: 10, location: 50 },
  cacheParams: (query) => ({
    departements: query.area.departements,
    bbox: roundedBox(query),
    kinds: query.kinds,
    naf: query.config.sirene.naf,
    pages: query.config.sirene.maxPagesPerQuery,
    ...wordParams(wordsOf(query)),
  }),
};
