/**
 * Duplicates and “do not contact” list: comparison of a lead's normalized identifiers. Pure functions, tested in
 * matching.spec.ts.
 */
import type { DncKind } from '../../shared/types.js';
import {
  emailDomain,
  hostOf,
  normalizeEmail,
  normalizePhone,
  normalizeSiret,
  siteKey,
} from '../../shared/normalize.js';

/** A lead's normalized identifiers */
export interface Identifiers {
  siteKeys: string[];
  domains: string[];
  emails: string[];
  phones: string[];
  sirets: string[];
}

export interface RawIdentifiers {
  websites?: (string | null | undefined)[];
  emails?: (string | null | undefined)[];
  phones?: (string | null | undefined)[];
  sirets?: (string | null | undefined)[];
  country?: string | null;
}

const unique = <T>(values: (T | null)[]): T[] => [
  ...new Set(values.filter((value): value is T => value !== null)),
];

export function identifiersOf(raw: RawIdentifiers): Identifiers {
  const websites = raw.websites ?? [];
  return {
    siteKeys: unique(websites.map((website) => siteKey(website))),
    domains: unique(websites.map((website) => hostOf(website))),
    emails: unique((raw.emails ?? []).map((email) => normalizeEmail(email))),
    phones: unique((raw.phones ?? []).map((phone) => normalizePhone(phone, raw.country))),
    sirets: unique((raw.sirets ?? []).map((siret) => normalizeSiret(siret))),
  };
}

export interface DncRule {
  kind: DncKind;
  value: string;
  reason?: string | null;
}

/** Normalized value of a “do not contact” entry typed by hand; null if it is not readable */
export function normalizeDncValue(kind: DncKind, raw: string): string | null {
  switch (kind) {
    case 'email':
      return normalizeEmail(raw);
    case 'domain': {
      const value = raw.trim().replace(/^@/, '');
      return hostOf(value.includes('@') ? value.slice(value.indexOf('@') + 1) : value);
    }
    case 'phone':
      return normalizePhone(raw);
    case 'siret':
      return normalizeSiret(raw);
  }
}

/** The domain or one of its parents is in the list (studio.fr also blocks contact.studio.fr) */
function domainBlocked(domain: string, blocked: ReadonlySet<string>): string | null {
  const parts = domain.split('.');
  for (let i = 0; i < parts.length - 1; i += 1) {
    const candidate = parts.slice(i).join('.');
    if (blocked.has(candidate)) return candidate;
  }
  return null;
}

/**
 * “Do not contact” rules that affect this lead. A blocked SIRET also blocks the other establishments of the same SIREN,
 * and a blocked SIREN all its SIRET.
 */
export function matchDoNotContact(ids: Identifiers, rules: readonly DncRule[]): DncRule[] {
  const byKind = (kind: DncKind) => rules.filter((rule) => rule.kind === kind);
  const matches: DncRule[] = [];
  const emailRules = byKind('email');
  for (const rule of emailRules) if (ids.emails.includes(rule.value)) matches.push(rule);
  const domainRules = byKind('domain');
  const blockedDomains = new Set(domainRules.map((rule) => rule.value));
  const domains = [
    ...ids.domains,
    ...ids.emails.map((email) => emailDomain(email)).filter((d): d is string => !!d),
  ];
  for (const domain of domains) {
    const hit = domainBlocked(domain, blockedDomains);
    if (hit) {
      const rule = domainRules.find((candidate) => candidate.value === hit);
      if (rule && !matches.includes(rule)) matches.push(rule);
    }
  }
  for (const rule of byKind('phone')) if (ids.phones.includes(rule.value)) matches.push(rule);
  for (const rule of byKind('siret')) {
    const ruleSiren = rule.value.slice(0, 9);
    if (ids.sirets.some((siret) => siret === rule.value || siret.slice(0, 9) === ruleSiren))
      matches.push(rule);
  }
  return matches;
}

/** Label of a rule for the interface */
export function describeRule(rule: DncRule): string {
  const label = { email: 'e-mail', domain: 'domaine', phone: 'téléphone', siret: 'SIRET' }[
    rule.kind
  ];
  return `${label} ${rule.value}${rule.reason ? ` (${rule.reason})` : ''}`;
}

export interface KnownLead {
  id: number;
  siteKey: string | null;
  email: string | null;
  otherEmails?: readonly string[];
  phoneKey: string | null;
}

/** Already known lead with the same website, email or phone number; null otherwise */
export function findDuplicate(
  ids: Identifiers,
  known: readonly KnownLead[],
): { lead: KnownLead; reason: string } | null {
  for (const lead of known) {
    if (lead.siteKey && ids.siteKeys.includes(lead.siteKey))
      return { lead, reason: `même site (${lead.siteKey})` };
    const email = [lead.email, ...(lead.otherEmails ?? [])].find(
      (value) => value && ids.emails.includes(value),
    );
    if (email) return { lead, reason: `même e-mail (${email})` };
    if (lead.phoneKey && ids.phones.includes(lead.phoneKey))
      return { lead, reason: `même téléphone (${lead.phoneKey})` };
  }
  return null;
}
