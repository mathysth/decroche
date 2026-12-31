/** Pages vraiment vues pendant un appel à l'IA avec recherche web : elle ne peut pas inventer une source */
import { normalizeUrl } from '../../../shared/normalize.js';

/** URL comparable : schéma et « www. » retirés, hôte en minuscules, sans ancre ni « / » final */
export function normalizeSourceUrl(raw: string | null | undefined): string | null {
  const url = normalizeUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname.replace(/\/+$/, '');
  return `${host}${path}${parsed.search}`;
}

/** Ensemble des URL vues, normalisées (avec et sans paramètres de requête) */
export function seenUrlSet(urls: Iterable<string>): Set<string> {
  const set = new Set<string>();
  for (const url of urls) {
    const normalized = normalizeSourceUrl(url);
    if (!normalized) continue;
    set.add(normalized);
    set.add(normalized.split('?')[0]!);
  }
  return set;
}

export function wasSeen(url: string | null | undefined, seen: ReadonlySet<string>): boolean {
  const normalized = normalizeSourceUrl(url);
  if (!normalized) return false;
  return seen.has(normalized) || seen.has(normalized.split('?')[0]!);
}
