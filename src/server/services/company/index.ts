/**
 * Company of a competitor or a lead: its SIREN read in its legal notice, otherwise companies of the same name in the
 * register, then its legal information and published accounts. Free public sources, with no AI: “Recherche
 * d'entreprises” (French State) and the annual accounts filed with the INPI (data.economie.gouv.fr).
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

/** Insee headcount brackets */
const HEADCOUNTS: Record<string, string> = {
  '00': 'No employees',
  '01': '1 or 2 employees',
  '02': '3 to 5 employees',
  '03': '6 to 9 employees',
  '11': '10 to 19 employees',
  '12': '20 to 49 employees',
  '21': '50 to 99 employees',
  '22': '100 to 199 employees',
  '31': '200 to 249 employees',
  '32': '250 to 499 employees',
  '41': '500 to 999 employees',
  '42': '1,000 to 1,999 employees',
  '51': '2,000 to 4,999 employees',
  '52': '5,000 to 9,999 employees',
  '53': '10,000 employees or more',
};

function legalForm(code: string | null | undefined): string | null {
  if (!code) return null;
  if (code === '5720') return 'SASU';
  if (code.startsWith('57')) return 'SAS';
  if (code === '5498') return 'EURL';
  if (code.startsWith('54')) return 'SARL';
  if (code.startsWith('55') || code.startsWith('56')) return 'SA';
  if (code.startsWith('92')) return 'Non-profit association';
  if (code.startsWith('1')) return 'Sole trader';
  return null;
}

/** SIRENs written in a text (SIREN, SIRET, RCS or TVA), with no duplicates, in order */
export function extractSirens(text: string): string[] {
  const numbers = text
    .replace(/[\u00a0\u202f]/g, ' ')
    .matchAll(/(?<![\d+])(?:FR ?\d{2} ?)?(\d{3}[ .]?\d{3}[ .]?\d{3})(?:[ .]?\d{5})?(?!\d)/gi);
  const sirens = [...numbers].map((match) => match[1]!.replace(/\D/g, ''));
  return [...new Set(sirens)].filter((siren) => !/^0+$/.test(siren) && isLuhnValid(siren));
}

const compact = (value: string | null | undefined) => simplifyText(value).replaceAll(' ', '');

/** One of these names is the company's: it is not its host, quoted in the same place */
export function sameName(official: string | null | undefined, names: readonly string[]): boolean {
  const legal = compact(official);
  return names
    .map(compact)
    .some(
      (name) =>
        name.length >= 4 && legal.length >= 4 && (legal.includes(name) || name.includes(legal)),
    );
}

/**
 * Accounts per fiscal year, most recent first. A confidential account is published as 0: that means “unknown”, not zero
 */
export function toAccounts(rows: readonly AccountsRow[]): CompanyAccounts[] {
  const byDate = new Map<string, AccountsRow>();
  for (const row of rows) {
    const known = byDate.get(row.date_cloture_exercice);
    // Consolidated accounts (group, “K”) only when the company's own are missing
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

/** Public source unreachable or unexpected response: displayable message (502) */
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
    console.error(`Company register (${service})`, error);
    throw new FetchError('The public register isn’t responding. Try again in a moment.');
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

/** SIRENs read on the site's home page and legal pages */
async function sirensOnSite(website: string): Promise<string[]> {
  const home = await fetchHtml(website);
  const parsed = parsePage(home.body.toString('utf8'), home.url, true);
  const links = selectInternalLinks(home.url, parsed.anchors, MAX_LEGAL_PAGES, LEGAL_LINKS);
  // Menu displayed by JavaScript: the page's usual address
  if (!links.some((link) => /mention|legal/i.test(link)))
    links.unshift(new URL('/mentions-legales', home.url).href);
  const sirens = extractSirens(textOf(home.body));
  for (const link of links) {
    try {
      sirens.push(...extractSirens(textOf((await fetchHtml(link)).body)));
    } catch {
      // Missing or unreadable page: the others are enough
    }
  }
  return [...new Set(sirens)].slice(0, MAX_SIRENS);
}

/** Whole text: parsePage cuts long pages, and the SIREN is often at the bottom of the terms of use */
const textOf = (html: Buffer): string =>
  html
    .toString('utf8')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/\s+/g, ' ');

/** Legal information and accounts of a company; null if the SIREN is unknown to the register */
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

/** Companies whose SIREN is written on their site; empty if the site is missing or unreadable */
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

/** What we know about the business whose company we are looking for */
export interface CompanyTarget {
  /** Names the register may know it by, most reliable first */
  names: string[];
  /** Its own site; null if it has none (page on a shared host) */
  website: string | null;
  city?: string | null;
}

const isNamed = (company: Company, names: readonly string[]) =>
  sameName(company.nom_raison_sociale, names) || sameName(company.nom_complet, names);

/** The only company on its site that bears its name; otherwise it is up to the user to choose */
function certainMatch(companies: readonly Company[], target: CompanyTarget): Company | null {
  const named = companies.filter((company) => isNamed(company, target.names));
  return named.length === 1 ? named[0]! : null;
}

/** The company if its site gives it beyond doubt */
export async function certainCompany(target: CompanyTarget): Promise<CompanyInfo | null> {
  const match = certainMatch(await companiesOnSite(target.website), target);
  return match && readCompany(match.siren);
}

/**
 * The company found on its site; without certainty, those to suggest: those from its site first, then the namesakes in
 * the register (those in its city before the others).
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
