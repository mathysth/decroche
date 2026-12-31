/** Ce qu'on lit d'un candidat pour décider. Pur, testé dans candidate.spec.ts. */
import { displayPhone, kindLabel, OTHER_KIND, safeUrl, tr } from '../../../../sdk/ui';
import type { DiscoveryCriterionResult, DiscoveryItem } from '../../shared/types';
import { shortCriterion } from './verdict';

/** Numéro qu'on peut appeler, au format international s'il est lisible ; null s'il manque ou s'il est invalide */
export const phoneOf = ({ phone, checks }: Pick<DiscoveryItem, 'phone' | 'checks'>) =>
  phone && checks?.phone.status !== 'invalid' ? (checks?.phone.e164 ?? phone) : null;

/** Adresse où on peut écrire ; null si elle manque ou si personne ne reçoit derrière */
export const emailOf = ({ email, checks }: Pick<DiscoveryItem, 'email' | 'checks'>) =>
  email && !['invalid', 'no_mx'].includes(checks?.email.status ?? 'valid') ? email : null;

/** Liens venus du web : http(s) seulement */
export const safeLinks = (urls: readonly string[]): string[] =>
  urls.flatMap((url) => safeUrl(url) ?? []);

/** « Lieu à Lyon » */
export function placeOf({ entityType, city }: Pick<DiscoveryItem, 'entityType' | 'city'>): string {
  const kind =
    entityType &&
    (entityType === OTHER_KIND ? tr('Un autre genre d’endroit') : kindLabel(entityType));
  if (kind && city) return tr('{kind} à {city}', { kind, city });
  return kind || city || tr('Ville inconnue');
}

/** Un nom et ce qu'on en sait : « Vu d'abord sur », puis des pages */
export interface Fact {
  label: string;
  parts: { text: string; href: string | null }[];
}
/** Vide quand il n'y a rien à dire */
export const textFact = (label: string, text: string | null | undefined): Fact[] =>
  text ? [{ label, parts: [{ text, href: null }] }] : [];

export interface CriterionRow {
  /** Tel que tu l'as écrit ; un nom court pour ceux qu'on vérifie toujours (« Dans la zone demandée ») */
  label: string;
  verdict: DiscoveryCriterionResult['verdict'];
  evidence: string;
  links: string[];
  /** Vérifié pour toutes les recherches : sans surprise quand la réponse est oui */
  usual: boolean;
}
const ORDER = { no: 0, unclear: 1, yes: 2 } as const;

/** Les critères et leur preuve, ce qui coince d'abord, puis ce que tu as demandé, puis ce qu'on vérifie toujours */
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

/** Tout ce qu'il faut pour le contacter, à coller ailleurs */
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
