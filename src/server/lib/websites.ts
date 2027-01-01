/**
 * Other websites of a lead or candidate, in addition to the main one: page on a competitor, old site… They serve
 * neither duplicates nor “do not contact”: a competitor's domain would block all its clients. Pure functions, tested in
 * websites.spec.ts.
 */
import { safeUrl } from '../../shared/safe-url.js';
import { normalizeUrl } from '../../shared/normalize.js';

export const MAX_OTHER_WEBSITES = 10;

/** Only one of the two: link to add or remove, already normalized */
export type WebsiteChange = { add: string } | { remove: string };

export function parseWebsites(json: string | null | undefined): string[] {
  if (!json) return [];
  return (JSON.parse(json) as string[])
    .map((url) => safeUrl(url))
    .filter((url): url is string => url !== null);
}

/** Same page, ignoring the scheme, “www.” and the trailing “/” */
const pageKey = (raw: string | null): string | null =>
  normalizeUrl(raw)
    ?.replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/$/, '') ?? null;

export function hasWebsite(main: string | null, others: readonly string[], url: string): boolean {
  return [main, ...others].some((known) => pageKey(known) === pageKey(url));
}

/** New list; adding a link already there or removing a missing one changes nothing */
export function changeWebsites(
  main: string | null,
  others: readonly string[],
  change: WebsiteChange,
): string[] {
  if ('remove' in change) return others.filter((url) => pageKey(url) !== pageKey(change.remove));
  return hasWebsite(main, others, change.add) ? [...others] : [...others, change.add];
}
