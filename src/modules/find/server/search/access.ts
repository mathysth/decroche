/** A salesperson only sees their own searches; other people's answer 404 */
import { and, count, eq, inArray, ne } from 'drizzle-orm';

import { liveLeads, users } from '../../../../sdk/database.js';
import { db, NotFoundError, type ParamGuard, parseId, salesScope } from '../../../../sdk/server.js';
import { discoveryItems, discoverySearches } from '../schema.js';

/** Accessible search: a salesperson only sees their own */
export function assertSearchAccess(id: number): void {
  const scope = salesScope();
  if (scope === null) return;
  const row = db()
    .select({ user_id: discoverySearches.user_id })
    .from(discoverySearches)
    .where(eq(discoverySearches.id, id))
    .get();
  if (!row || row.user_id !== scope) throw new NotFoundError('Search not found');
}

/** Candidates of accessible searches */
export function assertItemsAccess(ids: readonly number[]): void {
  const scope = salesScope();
  if (scope === null) return;
  const unique = [...new Set(ids)];
  const allowed = db()
    .select({ n: count() })
    .from(discoveryItems)
    .innerJoin(discoverySearches, eq(discoverySearches.id, discoveryItems.search_id))
    .where(and(inArray(discoveryItems.id, unique), eq(discoverySearches.user_id, scope)))
    .get();
  if (allowed?.n !== unique.length) throw new NotFoundError('Candidate not found');
}

/**
 * What the owner of a search is allowed to learn about a duplicate: everything for an admin, otherwise their own
 * clients and searches. The owner is what counts, not the current account: the reason is saved and they will read it
 * later.
 */
export function duplicateVisibility(searchId: number): {
  lead: (id: number) => boolean;
  search: (id: number) => boolean;
} {
  const owner = db()
    .select({ id: users.id })
    .from(discoverySearches)
    .innerJoin(users, eq(users.id, discoverySearches.user_id))
    .where(and(eq(discoverySearches.id, searchId), ne(users.role, 'admin')))
    .get();
  if (!owner) return { lead: () => true, search: () => true };
  const idsOf = (rows: { id: number }[]) => new Set(rows.map((row) => row.id));
  const leads = idsOf(
    db()
      .select({ id: liveLeads.id })
      .from(liveLeads)
      .where(eq(liveLeads.assigned_user_id, owner.id))
      .all(),
  );
  const searches = idsOf(
    db()
      .select({ id: discoverySearches.id })
      .from(discoverySearches)
      .where(eq(discoverySearches.user_id, owner.id))
      .all(),
  );
  return { lead: (id) => leads.has(id), search: (id) => searches.has(id) };
}

/** `router.param('id', …)`: access is checked on the identifier the route is going to read, once decoded */
export const searchParamGuard: ParamGuard = (_req, _res, next, value) => {
  assertSearchAccess(parseId(value));
  next();
};
