/**
 * Contrôles automatiques d'un candidat vérifié, sans appel à Claude ni service payant :
 *
 * - site joignable (GET via le récupérateur protégé d'url-safety, redirections suivies) ;
 * - entreprise française au registre (API publique Recherche d'entreprises) par SIRET, sinon par nom + ville ;
 * - téléphone lisible et plausible pour le pays ;
 * - e-mail bien formé et domaine avec un serveur de messagerie (enregistrement MX, 3 s au plus).
 *
 * Aucun contrôle ne lève d'erreur : un échec devient un statut lisible.
 */
import { promises as dns } from 'node:dns';

import {
  checkSiret,
  isLuhnValid,
  normalizeSiret,
  probeUrl,
  registryStatus,
  searchCompanyByName,
  siteKey,
} from '../../../../sdk/server.js';

import type {
  CompanyCheck,
  DiscoveryChecks,
  EmailCheck,
  WebsiteCheck,
} from '../../shared/types.js';
import { checkPhoneNumber, emailSyntax, isPlaceholderDomain, nafLabel } from './rules.js';

export const MX_TIMEOUT_MS = 3_000;

// --- Site ------------------------------------------------------------------------------------------------------------

/** Statut HTTP → joignable ? 401, 403 et 429 : le serveur répond (souvent une protection anti-robots) */
export function websiteStatusFromHttp(status: number): { ok: boolean; detail: string | null } {
  if (status >= 200 && status < 400) return { ok: true, detail: null };
  if (status === 401 || status === 403 || status === 429)
    return { ok: true, detail: `répond avec HTTP ${status} (protection anti-robots probable)` };
  return { ok: false, detail: `HTTP ${status}` };
}

export async function checkWebsite(url: string | null): Promise<WebsiteCheck> {
  const base: WebsiteCheck = {
    status: 'none',
    url,
    finalUrl: null,
    httpStatus: null,
    detail: null,
  };
  if (!url) return base;
  // Page Facebook, Instagram, Linktree… : ces plateformes répondent toujours, le test ne prouverait rien
  const key = siteKey(url);
  if (key?.includes('/')) return { ...base, status: 'skipped', detail: 'Page de réseau social' };
  try {
    const probe = await probeUrl(url);
    const verdict = websiteStatusFromHttp(probe.status);
    return {
      status: verdict.ok ? 'ok' : 'unreachable',
      url,
      finalUrl: probe.finalUrl,
      httpStatus: probe.status,
      detail: verdict.detail,
    };
  } catch (error) {
    return {
      ...base,
      status: 'unreachable',
      detail: error instanceof Error ? error.message : 'erreur inconnue',
    };
  }
}

// --- E-mail ----------------------------------------------------------------------------------------------------------

export type MxResolver = (domain: string) => Promise<{ exchange: string; priority: number }[]>;

const withTimeout = <T>(promise: Promise<T>, ms: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });

/** E-mail : syntaxe, puis enregistrements MX du domaine (résolveur injectable pour les tests) */
export async function checkEmail(
  raw: string | null | undefined,
  resolveMx: MxResolver = (domain) => dns.resolveMx(domain),
  timeoutMs = MX_TIMEOUT_MS,
): Promise<EmailCheck> {
  const value = (raw ?? '').trim();
  if (!value) return { status: 'none', value: null, domain: null, mx: null, detail: null };
  const parsed = emailSyntax(value);
  if (!parsed)
    return { status: 'invalid', value, domain: null, mx: null, detail: 'adresse mal formée' };
  if (isPlaceholderDomain(parsed.domain))
    return {
      status: 'invalid',
      value: parsed.email,
      domain: parsed.domain,
      mx: null,
      detail: 'domaine d’exemple',
    };
  try {
    const records = await withTimeout(resolveMx(parsed.domain), timeoutMs);
    const usable = records
      .filter((record) => record.exchange && record.exchange !== '.')
      .sort((a, b) => a.priority - b.priority);
    if (usable.length === 0)
      return {
        status: 'no_mx',
        value: parsed.email,
        domain: parsed.domain,
        mx: null,
        detail: 'aucun serveur de messagerie',
      };
    return {
      status: 'valid',
      value: parsed.email,
      domain: parsed.domain,
      mx: usable[0]!.exchange,
      detail: null,
    };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === 'ENODATA' || code === 'ENOTFOUND' || code === 'ESERVFAIL' || code === 'NXDOMAIN') {
      return {
        status: 'no_mx',
        value: parsed.email,
        domain: parsed.domain,
        mx: null,
        detail: code === 'ENOTFOUND' ? 'domaine inexistant' : 'aucun serveur de messagerie',
      };
    }
    return {
      status: 'unknown',
      value: parsed.email,
      domain: parsed.domain,
      mx: null,
      detail: 'DNS sans réponse à temps',
    };
  }
}

// --- Entreprise ------------------------------------------------------------------------------------------------------

const emptyCompany = (status: CompanyCheck['status'], detail: string | null): CompanyCheck => ({
  status,
  method: null,
  siret: null,
  siren: null,
  officialName: null,
  naf: null,
  nafLabel: null,
  address: null,
  detail,
});

/** Entreprise française : par SIRET (lu sur le site, clé de Luhn valide), sinon par nom + ville */
export async function checkCompany(input: {
  name: string;
  city: string | null;
  country: string | null;
  siret: string | null;
}): Promise<CompanyCheck> {
  if (input.country && input.country !== 'FR')
    return emptyCompany('skipped', 'Hors France : pas de registre consulté');
  const siret = normalizeSiret(input.siret);
  if (siret && isLuhnValid(siret)) {
    const check = await checkSiret(siret, { name: input.name, legalName: null, city: input.city });
    if (check.error) return { ...emptyCompany('error', check.error), method: 'siret', siret };
    if (!check.found)
      return {
        ...emptyCompany('not_found', 'SIRET introuvable au registre'),
        method: 'siret',
        siret,
      };
    return {
      status: check.status,
      method: 'siret',
      siret: check.siret ?? siret,
      siren: check.siren,
      officialName: check.officialName,
      naf: check.naf,
      nafLabel: nafLabel(check.naf),
      address: check.address,
      detail: check.mismatches.length ? check.mismatches.join(' ; ') : null,
    };
  }
  if (!input.city) return emptyCompany('not_found', 'Ni SIRET ni ville : recherche impossible');
  try {
    const match = await searchCompanyByName(input.name, input.city);
    if (!match)
      return {
        ...emptyCompany('not_found', 'Aucune entreprise au même nom dans cette ville'),
        method: 'name_city',
      };
    const naf =
      match.etablissement?.activite_principale ?? match.result.activite_principale ?? null;
    return {
      status: registryStatus(match.result, match.etablissement),
      method: 'name_city',
      siret: match.etablissement?.siret ?? null,
      siren: match.result.siren,
      officialName: match.result.nom_raison_sociale ?? match.result.nom_complet ?? null,
      naf,
      nafLabel: nafLabel(naf),
      address: match.etablissement?.adresse ?? null,
      detail: 'Correspondance par nom et ville : à confirmer',
    };
  } catch (error) {
    return {
      ...emptyCompany('error', error instanceof Error ? error.message : 'API injoignable'),
      method: 'name_city',
    };
  }
}

// --- Tous les contrôles ----------------------------------------------------------------------------------------------

export async function runChecks(input: {
  name: string;
  website: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  siret: string | null;
}): Promise<DiscoveryChecks> {
  const [website, company, email] = await Promise.all([
    checkWebsite(input.website),
    checkCompany(input),
    checkEmail(input.email),
  ]);
  return {
    website,
    company,
    phone: checkPhoneNumber(input.phone, input.country),
    email,
    checkedAt: new Date().toISOString(),
  };
}
