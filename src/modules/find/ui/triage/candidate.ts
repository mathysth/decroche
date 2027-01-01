/** What we read about a candidate to decide. Pure, tested in candidate.spec.ts. */
import { displayPhone, kindLabel, OTHER_KIND, safeUrl, tr } from '../../../../sdk/ui';
import type { DiscoveryCriterionResult, DiscoveryItem } from '../../shared/types';
import { shortCriterion } from './verdict';

/** Number that can be called, in international format if readable; null if missing or invalid */
export const phoneOf = ({ phone, checks }: Pick<DiscoveryItem, 'phone' | 'checks'>) =>
  phone && checks?.phone.status !== 'invalid' ? (checks?.phone.e164 ?? phone) : null;

/** Address you can write to; null if missing or if nobody receives mail behind it */
export const emailOf = ({ email, checks }: Pick<DiscoveryItem, 'email' | 'checks'>) =>
  email && !['invalid', 'no_mx'].includes(checks?.email.status ?? 'valid') ? email : null;

/** Links from the web: http(s) only */
export const safeLinks = (urls: readonly string[]): string[] =>
  urls.flatMap((url) => safeUrl(url) ?? []);

/** “Venue in Lyon” */
export function placeOf({ entityType, city }: Pick<DiscoveryItem, 'entityType' | 'city'>): string {
  const kind =
    entityType &&
    (entityType === OTHER_KIND ? tr('Un autre genre d’endroit') : kindLabel(entityType));
  if (kind && city) return tr('{kind} à {city}', { kind, city });
  return kind || city || tr('Ville inconnue');
}

/** A name and what we know about it: “First seen on”, then pages */
export interface Fact {
  label: string;
  parts: { text: string; href: string | null }[];
}
/** Empty when there is nothing to say */
export const textFact = (label: string, text: string | null | undefined): Fact[] =>
  text ? [{ label, parts: [{ text, href: null }] }] : [];

export interface CriterionRow {
  /** As you wrote it; a short name for those we always verify (“In the requested area”) */
  label: string;
  verdict: DiscoveryCriterionResult['verdict'];
  evidence: string;
  links: string[];
  /** Verified for every search: no surprise when the answer is yes */
  usual: boolean;
}
const ORDER = { no: 0, unclear: 1, yes: 2 } as const;

/** The criteria and their evidence, what's in the way first, then what you asked for, then what we always verify */
export function criteriaRows(item: Pick<DiscoveryItem, 'criteria' | 'mandatory'>): CriterionRow[] {
  const row = (result: DiscoveryCriterionResult, usual: boolean): CriterionRow => ({
    label: usual ? shortCriterion(result.criterion) : result.criterion,
    verdict: result.verdict,
    evidence: result.evidence.trim(),
    links: safeLinks(result.sources),
    usual,
  });
  return [
    ...item.criteria.map((result) => row(result, false)),
    ...item.mandatory.map((result) => row(result, true)),
  ].sort((a, b) => ORDER[a.verdict] - ORDER[b.verdict]);
}

/** Everything needed to contact them, to paste elsewhere */
export const contactText = (item: DiscoveryItem): string =>
  [
    item.name,
    displayPhone(phoneOf(item)),
    emailOf(item),
    safeUrl(item.website),
    ...safeLinks(item.otherWebsites),
    item.address,
  ]
    .filter(Boolean)
    .join('\n');
