/**
 * A search plan on the screen side: server limits, columns useful for a place, capacity and price read from those
 * columns. Pure, tested in plan.spec.ts.
 */
import { EVERY_KIND, type SearchColumn, trade, trServer } from '../../../../sdk/ui';
import type { DiscoveryEnrichment, DiscoveryItem, DiscoveryPlan } from '../../shared/types';

/** Server limits (server/search/logic.ts normalizePlan) */
export const MAX_CRITERIA = 8;
export const MAX_COLUMNS = 8;
export const MAX_QUERIES = 15;
export const MAX_TARGET = 100;
/** Always filled in: the server puts them back if they are removed */
export const isRemovable = ({ key }: DiscoveryEnrichment): boolean =>
  key !== 'google_reviews' &&
  !trade().columns.some((column) => column.always && column.key === key);

const saysTheSame = ({ matches }: SearchColumn, { key, label }: DiscoveryEnrichment): boolean =>
  !!matches && new RegExp(matches, 'i').test(`${key} ${label}`);

/**
 * What your trade wants to know about each business, and which the plan doesn't always ask for (a venue's capacity and
 * price); the same plan if there is nothing to add. In French: these texts go to the AI and into the database,
 * `trServer` translates them on display.
 */
export function withUsualColumns(plan: DiscoveryPlan): DiscoveryPlan {
  const missing = trade()
    .columns.filter(
      (column) =>
        !column.always &&
        (plan.entityType === EVERY_KIND || (column.kinds?.includes(plan.entityType) ?? true)) &&
        !plan.enrichments.some((known) => known.key === column.key || saysTheSame(column, known)),
    )
    .map(({ key, label, description }) => ({ key, label, description }))
    .slice(0, Math.max(0, MAX_COLUMNS - plan.enrichments.length));
  return missing.length ? { ...plan, enrichments: [...plan.enrichments, ...missing] } : plan;
}

type Found = Pick<DiscoveryItem, 'enrichments'>;
const headColumns = (): SearchColumn[] => trade().columns.filter(({ matches }) => matches);
/** At the top of a candidate's card: what matters most in your trade, found or not */
export const headFacts = (item: Found, plan: DiscoveryPlan) =>
  headColumns().map((column) => ({
    key: column.key,
    label: trServer(column.label),
    value:
      plan.enrichments
        .filter((known) => saysTheSame(column, known))
        .map(({ key }) => item.enrichments[key]?.value?.trim())
        .find(Boolean) ?? null,
  }));
/** Columns that aren't already at the top of the card */
export const otherColumns = (plan: DiscoveryPlan): DiscoveryEnrichment[] =>
  plan.enrichments.filter((column) => !headColumns().some((head) => saysTheSame(head, column)));

/** What goes to the server: without the lines left empty; null while there is no criterion */
export function cleanPlan(plan: DiscoveryPlan): DiscoveryPlan | null {
  const kept = (values: string[]) => values.map((value) => value.trim()).filter(Boolean);
  const criteria = kept(plan.criteria);
  if (!criteria.length) return null;
  return {
    ...plan,
    criteria,
    searchQueries: kept(plan.searchQueries),
    enrichments: plan.enrichments.filter(({ label }) => label.trim()),
  };
}

/** An extra request (“with a park”) becomes a criterion: that is what the rest of the search verifies */
export function withWish(plan: DiscoveryPlan, wish: string): DiscoveryPlan {
  const text = wish.trim();
  return text && !plan.criteria.includes(text)
    ? { ...plan, criteria: [...plan.criteria, text] }
    : plan;
}
