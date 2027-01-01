/**
 * Automatic checks on a verified candidate, with no call to Claude or any paid service:
 *
 * - site reachable (GET through url-safety's protected fetcher, redirects followed);
 * - French company in the register (public Recherche d'entreprises API) by SIRET, otherwise by name + city;
 * - phone number readable and plausible for the country;
 * - well-formed email and a domain with a mail server (MX record, 3 s at most).
 *
 * No check throws: a failure becomes a readable status.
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

/** HTTP status → reachable? 401, 403 and 429: the server answers (often anti-bot protection) */
export function websiteStatusFromHttp(status: number): { ok: boolean; detail: string | null } {
  if (status >= 200 && status < 400) return { ok: true, detail: null };
  if (status === 401 || status === 403 || status === 429)
    return { ok: true, detail: `responds with HTTP ${status} (probably anti-bot protection)` };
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
  // Facebook, Instagram, Linktree page…: these platforms always answer, so the test would prove nothing
  const key = siteKey(url);
  if (key?.includes('/')) return { ...base, status: 'skipped', detail: 'Social media page' };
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
      detail: error instanceof Error ? error.message : 'unknown error',
    };
  }
}

// --- Email -----------------------------------------------------------------------------------------------------------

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

/** Email: syntax, then the domain's MX records (injectable resolver for tests) */
export async function checkEmail(
  raw: string | null | undefined,
  resolveMx: MxResolver = (domain) => dns.resolveMx(domain),
  timeoutMs = MX_TIMEOUT_MS,
): Promise<EmailCheck> {
  const value = (raw ?? '').trim();
  if (!value) return { status: 'none', value: null, domain: null, mx: null, detail: null };
  const parsed = emailSyntax(value);
  if (!parsed)
    return { status: 'invalid', value, domain: null, mx: null, detail: 'malformed address' };
  if (isPlaceholderDomain(parsed.domain))
    return {
      status: 'invalid',
      value: parsed.email,
      domain: parsed.domain,
      mx: null,
      detail: 'example domain',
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
        detail: 'no mail server',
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
        detail: code === 'ENOTFOUND' ? 'domain doesn’t exist' : 'no mail server',
      };
    }
    return {
      status: 'unknown',
      value: parsed.email,
      domain: parsed.domain,
      mx: null,
      detail: 'DNS didn’t answer in time',
    };
  }
}

// --- Company ---------------------------------------------------------------------------------------------------------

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

/** French company: by SIRET (read on the site, valid Luhn key), otherwise by name + city */
export async function checkCompany(input: {
  name: string;
  city: string | null;
  country: string | null;
  siret: string | null;
}): Promise<CompanyCheck> {
  if (input.country && input.country !== 'FR')
    return emptyCompany('skipped', 'Outside France: no register consulted');
  const siret = normalizeSiret(input.siret);
  if (siret && isLuhnValid(siret)) {
    const check = await checkSiret(siret, { name: input.name, legalName: null, city: input.city });
    if (check.error) return { ...emptyCompany('error', check.error), method: 'siret', siret };
    if (!check.found)
      return {
        ...emptyCompany('not_found', 'SIRET not found in the register'),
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
      detail: check.mismatches.length ? check.mismatches.join('; ') : null,
    };
  }
  if (!input.city) return emptyCompany('not_found', 'No SIRET or city: can’t search');
  try {
    const match = await searchCompanyByName(input.name, input.city);
    if (!match)
      return {
        ...emptyCompany('not_found', 'No company with the same name in this city'),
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
      detail: 'Matched by name and city: to confirm',
    };
  } catch (error) {
    return {
      ...emptyCompany('error', error instanceof Error ? error.message : 'API unreachable'),
      method: 'name_city',
    };
  }
}

// --- All checks ------------------------------------------------------------------------------------------------------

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
