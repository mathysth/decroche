/**
 * Doublons et liste « ne plus contacter » : comparaison des identifiants normalisés d'un prospect. Fonctions pures,
 * testées dans matching.spec.ts.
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

/** Identifiants normalisés d'un prospect */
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

/** Valeur normalisée d'une entrée « ne plus contacter » saisie à la main ; null si elle n'est pas lisible */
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

/** Le domaine ou l'un de ses parents est dans la liste (studio.fr bloque aussi contact.studio.fr) */
function domainBlocked(domain: string, blocked: ReadonlySet<string>): string | null {
  const parts = domain.split('.');
  for (let i = 0; i < parts.length - 1; i += 1) {
    const candidate = parts.slice(i).join('.');
    if (blocked.has(candidate)) return candidate;
  }
  return null;
}

/**
 * Règles « ne plus contacter » qui touchent ce prospect. Un SIRET bloqué bloque aussi les autres établissements du
 * même SIREN, et un SIREN bloqué tous ses SIRET.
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

/** Libellé d'une règle pour l'interface */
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

/** Prospect déjà connu avec le même site, e-mail ou téléphone ; null sinon */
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
