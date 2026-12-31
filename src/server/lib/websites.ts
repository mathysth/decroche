/**
 * Autres sites d'un prospect ou d'un candidat, en plus du site principal : page chez un concurrent, ancien
 * site… Ils ne servent ni aux doublons ni à « ne plus contacter » : le domaine d'un concurrent bloquerait tous ses
 * clients. Fonctions pures, testées dans websites.spec.ts.
 */
import { safeUrl } from '../../shared/safe-url.js';
import { normalizeUrl } from '../../shared/normalize.js';

export const MAX_OTHER_WEBSITES = 10;

/** Un seul des deux : lien à ajouter ou à retirer, déjà normalisé */
export type WebsiteChange = { add: string } | { remove: string };

export function parseWebsites(json: string | null | undefined): string[] {
  if (!json) return [];
  return (JSON.parse(json) as string[])
    .map((url) => safeUrl(url))
    .filter((url): url is string => url !== null);
}

/** Même page, au schéma, au « www. » et au « / » final près */
const pageKey = (raw: string | null): string | null =>
  normalizeUrl(raw)
    ?.replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '') ?? null;

export function hasWebsite(main: string | null, others: readonly string[], url: string): boolean {
  return [main, ...others].some((known) => pageKey(known) === pageKey(url));
}

/** Nouvelle liste ; ajouter un lien déjà présent ou en retirer un absent ne change rien */
export function changeWebsites(
  main: string | null,
  others: readonly string[],
  change: WebsiteChange,
): string[] {
  if ('remove' in change) return others.filter((url) => pageKey(url) !== pageKey(change.remove));
  return hasWebsite(main, others, change.add) ? [...others] : [...others, change.add];
}
