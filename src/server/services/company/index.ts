/**
 * Entreprise d'un concurrent ou d'un prospect : son SIREN lu dans ses mentions légales, sinon les entreprises du même nom au
 * registre, puis ses informations légales et ses comptes publiés. Sources publiques et gratuites, sans IA :
 * « Recherche d'entreprises » (État) et les comptes annuels déposés à l'INPI (data.economie.gouv.fr).
 */
import { z } from 'zod';

import type { CompanyAccounts, CompanyCandidate, CompanyInfo } from '../../../shared/company.js';
import { isLuhnValid, simplifyText } from '../../../shared/normalize.js';
import { fetchHtml, FetchError } from '../scraper/fetcher.js';
import { selectInternalLinks, type LinkScoring } from '../scraper/links.js';
import { parsePage } from '../scraper/page.js';
import { fetchJson, throttled, withRetry } from '../../lib/http-client.js';

const REGISTRY_URL = 'https://recherche-entreprises.api.gouv.fr/search';
const ACCOUNTS_URL =
  'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/ratios_inpi_bce/records';
const MAX_LEGAL_PAGES = 4;
const MAX_SIRENS = 6;
const MAX_CANDIDATES = 8;

const LEGAL_WORDS = ['mention', 'legal', 'cgv', 'cgu', 'imprint'];
const LEGAL_LINKS: LinkScoring = {
  keywords: [...LEGAL_WORDS, 'terms', 'condition', 'confidentialit', 'privacy', 'a propos'],
  priority: LEGAL_WORDS,
};

const Office = z.object({
  siret: z.string().nullish(),
  adresse: z.string().nullish(),
  libelle_commune: z.string().nullish(),
});
const Company = z.object({
  siren: z.string(),
  nom_complet: z.string().nullish(),
  nom_raison_sociale: z.string().nullish(),
  nature_juridique: z.string().nullish(),
  date_creation: z.string().nullish(),
  etat_administratif: z.string().nullish(),
  tranche_effectif_salarie: z.string().nullish(),
  annee_tranche_effectif_salarie: z.string().nullish(),
  nombre_etablissements_ouverts: z.number().nullish(),
  siege: Office.nullish(),
});
type Company = z.infer<typeof Company>;
const RegistryResponse = z.object({ results: z.array(Company) });

const AccountsRow = z.object({
  date_cloture_exercice: z.string(),
  chiffre_d_affaires: z.number().nullish(),
  resultat_net: z.number().nullish(),
  type_bilan: z.string().nullish(),
  confidentiality: z.string().nullish(),
});
type AccountsRow = z.infer<typeof AccountsRow>;
const AccountsResponse = z.object({ results: z.array(AccountsRow) });

/** Tranches d'effectif de l'Insee */
const HEADCOUNTS: Record<string, string> = {
  '00': 'Aucun salarié',
  '01': '1 ou 2 salariés',
  '02': '3 à 5 salariés',
  '03': '6 à 9 salariés',
  '11': '10 à 19 salariés',
  '12': '20 à 49 salariés',
  '21': '50 à 99 salariés',
  '22': '100 à 199 salariés',
  '31': '200 à 249 salariés',
  '32': '250 à 499 salariés',
  '41': '500 à 999 salariés',
  '42': '1 000 à 1 999 salariés',
  '51': '2 000 à 4 999 salariés',
  '52': '5 000 à 9 999 salariés',
  '53': '10 000 salariés ou plus',
};

function legalForm(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code === '5720') return 'SASU';
  if (code.startsWith('57')) return 'SAS';
  if (code === '5498') return 'EURL';
  if (code.startsWith('54')) return 'SARL';
  if (code.startsWith('55') || code.startsWith('56')) return 'SA';
  if (code.startsWith('92')) return 'Association';
  if (code.startsWith('1')) return 'Entreprise individuelle';
  return null;
}

/** SIREN écrits dans un texte (SIREN, SIRET, RCS ou TVA), sans doublon, dans l'ordre */
export function extractSirens(text: string): string[] {
  const numbers = text
    .replace(/[\u00a0\u202f]/g, ' ')
    .matchAll(/(?<![\d+])(?:FR ?\d{2} ?)?(\d{3}[ .]?\d{3}[ .]?\d{3})(?:[ .]?\d{5})?(?!\d)/gi);
  const sirens = [...numbers].map((match) => match[1]!.replace(/\D/g, ''));
  return [...new Set(sirens)].filter((siren) => !/^0+$/.test(siren) && isLuhnValid(siren));
}

const compact = (value: string | null | undefined) => simplifyText(value).replaceAll(' ', '');

/** Un de ces noms est celui de l'entreprise : ce n'est pas son hébergeur, cité au même endroit */
export function sameName(official: string | null | undefined, names: readonly string[]): boolean {
  const legal = compact(official);
  return names
    .map(compact)
    .some(
      (name) =>
        name.length >= 4 && legal.length >= 4 && (legal.includes(name) || name.includes(legal)),
    );
}

/** Comptes par exercice, le plus récent d'abord. Un compte confidentiel est publié à 0 : c'est « inconnu », pas zéro */
export function toAccounts(rows: readonly AccountsRow[]): CompanyAccounts[] {
  const byDate = new Map<string, AccountsRow>();
  for (const row of rows) {
    const known = byDate.get(row.date_cloture_exercice);
    // Comptes consolidés (groupe, « K ») seulement à défaut de ceux de la société
    if (!known || (known.type_bilan === 'K' && row.type_bilan !== 'K'))
      byDate.set(row.date_cloture_exercice, row);
  }
  return [...byDate.values()]
    .sort((a, b) => b.date_cloture_exercice.localeCompare(a.date_cloture_exercice))
    .map((row) => {
      const hidden = (value: number | null | undefined) =>
        value === undefined || (value === 0 && row.confidentiality !== 'Public') ? null : value;
      return {
        closedOn: row.date_cloture_exercice,
        revenue: hidden(row.chiffre_d_affaires) ?? null,
        netIncome: hidden(row.resultat_net) ?? null,
      };
    });
}

/** Source publique injoignable ou réponse inattendue : message affichable (502) */
async function readSource<S extends z.ZodType>(
  schema: S,
  service: string,
  url: string,
): Promise<z.infer<S>> {
  try {
    const json = await throttled(service, 350, () =>
      withRetry(() => fetchJson(url, { timeoutMs: 15_000 })),
    );
    return schema.parse(json);
  } catch (error) {
    console.error(`Registre des entreprises (${service})`, error);
    throw new FetchError('Le registre public ne répond pas. Réessaie dans un moment.');
  }
}

const registry = async (q: string, count: number): Promise<Company[]> =>
  (
    await readSource(
      RegistryResponse,
      'recherche-entreprises',
      `${REGISTRY_URL}?${new URLSearchParams({ q, page: '1', per_page: String(count) })}`,
    )
  ).results;

const companyBySiren = async (siren: string): Promise<Company | null> =>
  (await registry(siren, 1)).find((company) => company.siren === siren) ?? null;

const nameOf = (company: Company) =>
  company.nom_raison_sociale ?? company.nom_complet ?? company.siren;

/** SIREN lus sur l'accueil et les pages légales du site */
async function sirensOnSite(website: string): Promise<string[]> {
  const home = await fetchHtml(website);
  const parsed = parsePage(home.body.toString('utf8'), home.url, true);
  const links = selectInternalLinks(home.url, parsed.anchors, MAX_LEGAL_PAGES, LEGAL_LINKS);
  // Menu affiché par JavaScript : l'adresse habituelle de la page
  if (!links.some((link) => /mention|legal/i.test(link)))
    links.unshift(new URL('/mentions-legales', home.url).href);
  const sirens = extractSirens(textOf(home.body));
  for (const link of links) {
    try {
      sirens.push(...extractSirens(textOf((await fetchHtml(link)).body)));
    } catch {
      // Page absente ou illisible : les autres suffisent
    }
  }
  return [...new Set(sirens)].slice(0, MAX_SIRENS);
}

/** Texte entier : parsePage coupe les pages longues, et le SIREN est souvent en bas des CGU */
const textOf = (html: Buffer): string =>
  html
    .toString('utf8')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ');

/** Informations légales et comptes d'une entreprise ; null si le SIREN est inconnu au registre */
export async function readCompany(siren: string): Promise<CompanyInfo | null> {
  const company = await companyBySiren(siren);
  if (!company) return null;
  const params = new URLSearchParams({
    where: `siren="${siren}"`,
    order_by: 'date_cloture_exercice desc',
    limit: '30',
  });
  const { results } = await readSource(
    AccountsResponse,
    'data-economie',
    `${ACCOUNTS_URL}?${params}`,
  );
  const headcount = HEADCOUNTS[company.tranche_effectif_salarie ?? ''] ?? null;
  return {
    siren,
    siret: company.siege?.siret ?? null,
    name: nameOf(company),
    legalForm: legalForm(company.nature_juridique),
    createdOn: company.date_creation ?? null,
    closed: company.etat_administratif === 'C',
    address: company.siege?.adresse ?? null,
    headcount,
    headcountYear: headcount ? (company.annee_tranche_effectif_salarie ?? null) : null,
    openSites: company.nombre_etablissements_ouverts ?? null,
    accounts: toAccounts(results),
    fetchedAt: new Date().toISOString(),
  };
}

function toCandidate(company: Company, onSite: boolean): CompanyCandidate {
  return {
    siren: company.siren,
    name: nameOf(company),
    city: company.siege?.libelle_commune ?? null,
    createdOn: company.date_creation ?? null,
    headcount: HEADCOUNTS[company.tranche_effectif_salarie ?? ''] ?? null,
    closed: company.etat_administratif === 'C',
    onSite,
  };
}

/** Entreprises dont le SIREN est écrit sur son site ; vide si le site est absent ou illisible */
async function companiesOnSite(website: string | null): Promise<Company[]> {
  if (!website) return [];
  const sirens = await sirensOnSite(website).catch(() => []);
  const companies: Company[] = [];
  for (const siren of sirens) {
    const company = await companyBySiren(siren);
    if (company) companies.push(company);
  }
  return companies;
}

/** Ce qu'on sait de l'établissement dont on cherche l'entreprise */
export interface CompanyTarget {
  /** Noms sous lesquels le registre peut le connaître, le plus sûr d'abord */
  names: string[];
  /** Son propre site ; null s'il n'en a pas (page chez un hébergeur partagé) */
  website: string | null;
  city?: string | null;
}

const isNamed = (company: Company, names: readonly string[]) =>
  sameName(company.nom_raison_sociale, names) || sameName(company.nom_complet, names);

/** La seule entreprise de son site qui porte son nom ; sinon c'est à l'utilisateur de choisir */
function certainMatch(companies: readonly Company[], target: CompanyTarget): Company | null {
  const named = companies.filter((company) => isNamed(company, target.names));
  return named.length === 1 ? named[0]! : null;
}

/** L'entreprise si son site la donne sans doute possible */
export async function certainCompany(target: CompanyTarget): Promise<CompanyInfo | null> {
  const match = certainMatch(await companiesOnSite(target.website), target);
  return match && readCompany(match.siren);
}

/**
 * L'entreprise trouvée sur son site ; sans certitude, celles à proposer : celles de son site d'abord, puis les homonymes
 * du registre (ceux de sa ville avant les autres).
 */
export async function findCompany(
  target: CompanyTarget,
): Promise<{ company: CompanyInfo | null; candidates: CompanyCandidate[] }> {
  const onSite = await companiesOnSite(target.website);
  const match = certainMatch(onSite, target);
  if (match) return { company: await readCompany(match.siren), candidates: [] };
  const found = new Map(onSite.map((company) => [company.siren, toCandidate(company, true)]));
  const queries = target.names.flatMap((name) =>
    target.city ? [`${name} ${target.city}`, name] : [name],
  );
  for (const query of queries) {
    for (const company of await registry(query, 10))
      if (!found.has(company.siren) && isNamed(company, target.names))
        found.set(company.siren, toCandidate(company, false));
  }
  const city = simplifyText(target.city);
  const rank = (c: CompanyCandidate) =>
    c.onSite ? 0 : city && simplifyText(c.city) === city ? 1 : 2;
  const candidates = [...found.values()].sort((a, b) => rank(a) - rank(b));
  return { company: null, candidates: candidates.slice(0, MAX_CANDIDATES) };
}
