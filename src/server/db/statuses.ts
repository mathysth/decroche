/**
 * Statuses managed by the admin: reading (kept in memory, reread after each change), behavior of a status, status the
 * app sets for a behavior, adding, editing, ordering and deletion with replacement.
 */
import { count, eq, like, max, ne, sql } from 'drizzle-orm';
import { union } from 'drizzle-orm/sqlite-core';

import { FREE_ROLE, isBaseStatus, type StatusDef, type StatusRole } from '../../shared/statuses.js';
import type { LeadStatus } from '../../shared/types.js';
import { ViewFiltersSchema } from '../../shared/views.js';
import { coalesce } from './functions.js';
import { db, nowIso, transaction, type Database } from './index.js';
import { NotFoundError } from './leads.js';
import { leads, leadStatuses, leadViews, liveLeads } from './schema/index.js';

/** Key of a status as stored on a lead */
export type StatusKey = string & { readonly __statusKey: unique symbol };

export class StatusError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatusError';
  }
}

/** A restore reopens another database: what was read from the old one no longer holds */
const cache = new WeakMap<Database, StatusDef[]>();

function load(): StatusDef[] {
  const database = db();
  const known = cache.get(database);
  if (known) return known;
  const rows = database
    .select()
    .from(leadStatuses)
    .orderBy(leadStatuses.position, leadStatuses.key)
    .all();
  const statuses = rows.map((row): StatusDef => ({
    key: row.key,
    label: row.label,
    color: row.color,
    background: row.background,
    role: isBaseStatus(row.role) ? row.role : FREE_ROLE,
    automatic: row.automatic === 1,
    isDefault: row.is_default === 1,
    position: row.position,
  }));
  cache.set(database, statuses);
  return statuses;
}

function invalidate(): void {
  cache.delete(db());
}

export function listStatuses(): StatusDef[] {
  return load();
}

export function findStatus(key: string): StatusDef | null {
  return load().find((status) => status.key === key) ?? null;
}

export function isStatusKey(key: string): key is StatusKey {
  return findStatus(key) !== null;
}

/**
 * Role of a status: the base status itself, or `custom` (no effect). An unknown key (status deleted by hand) behaves
 * like “To call”.
 */
export function roleOf(key: string): StatusRole {
  return findStatus(key)?.role ?? 'to_call';
}

export function statusLabel(key: string): string {
  return findStatus(key)?.label ?? key;
}

/** Status the app sets for this behavior */
export function statusFor(role: LeadStatus): StatusKey {
  const all = load();
  const found =
    all.find((status) => status.role === role && status.automatic) ??
    all.find((status) => status.role === role);
  return (found?.key ?? role) as StatusKey;
}

/** Status of new leads */
export function defaultStatus(): StatusKey {
  const all = load();
  return ((all.find((status) => status.isDefault) ?? all[0])?.key ?? 'to_call') as StatusKey;
}

// --- Writing (Statuses page, admin) ----------------------------------------------------------------------------------

function mustFind(key: string): StatusDef {
  const status = findStatus(key);
  if (!status) throw new NotFoundError('Status not found');
  return status;
}

function clearDefault(): void {
  db().update(leadStatuses).set({ is_default: 0 }).run();
}

function makeDefault(key: string): void {
  db().update(leadStatuses).set({ is_default: 1 }).where(eq(leadStatuses.key, key)).run();
}

function newKey(): string {
  const row = db()
    .select({ n: count() })
    .from(leadStatuses)
    .where(like(leadStatuses.key, 'custom_%'))
    .get();
  let index = (row?.n ?? 0) + 1;
  while (findStatus(`custom_${index}`)) index += 1;
  return `custom_${index}`;
}

/** Free status: a name and a color, with no effect */
export function createStatus(input: {
  label: string;
  color: string;
  background: string;
  isDefault?: boolean;
}): StatusDef {
  const key = newKey();
  transaction(() => {
    if (input.isDefault) clearDefault();
    const last = db()
      .select({ position: max(leadStatuses.position) })
      .from(leadStatuses)
      .get();
    const now = nowIso();
    db()
      .insert(leadStatuses)
      .values({
        key,
        label: input.label,
        color: input.color,
        background: input.background,
        role: FREE_ROLE,
        is_default: input.isDefault ? 1 : 0,
        position: (last?.position ?? -1) + 1,
        created_at: now,
        updated_at: now,
      })
      .run();
  });
  invalidate();
  return mustFind(key);
}

export function updateStatus(
  key: string,
  input: {
    label?: string;
    color?: string;
    background?: string;
    isDefault?: boolean;
  },
): StatusDef {
  mustFind(key);
  transaction(() => {
    if (input.isDefault) clearDefault();
    const { label, color, background, isDefault } = input;
    // A field left undefined is not touched
    db()
      .update(leadStatuses)
      .set({
        label,
        color,
        background,
        is_default: isDefault === undefined ? undefined : Number(isDefault),
        updated_at: nowIso(),
      })
      .where(eq(leadStatuses.key, key))
      .run();
  });
  invalidate();
  // No default status (the mark was just removed): the first one becomes it again
  if (input.isDefault === false && !load().some((s) => s.isDefault)) {
    makeDefault(load()[0]?.key ?? key);
    invalidate();
  }
  return mustFind(key);
}

export function reorderStatuses(keys: string[]): void {
  const all = load().map((status) => status.key);
  transaction(() => {
    const order = [
      ...keys.filter((key) => all.includes(key)),
      ...all.filter((key) => !keys.includes(key)),
    ];
    order.forEach((key, position) =>
      db().update(leadStatuses).set({ position }).where(eq(leadStatuses.key, key)).run(),
    );
  });
  invalidate();
}

/**
 * Deletes a free status: its leads and the views that filtered on it move to the replacement, as does the “new leads”
 * mark. The 8 base statuses cannot be deleted. Returns the number of leads moved.
 */
export function deleteStatus(key: string, replacementKey: string): number {
  const status = mustFind(key);
  const replacement = mustFind(replacementKey);
  if (replacement.key === status.key)
    throw new StatusError('Choose another status to replace this one.');
  if (isBaseStatus(status.key))
    throw new StatusError(
      `“${status.label}” is a built-in status: the app uses it. Rename it or change its colour instead.`,
    );
  let moved = 0;
  transaction(() => {
    moved = Number(
      db()
        .update(leads)
        .set({ status: replacement.key as StatusKey, updated_at: nowIso() })
        .where(eq(leads.status, status.key as StatusKey))
        .run().changes,
    );
    // Also where it is checked alongside another
    const replacedOne = sql`CASE value WHEN ${key} THEN ${replacement.key} ELSE value END`;
    const replacedKeys = db()
      .select({ keys: sql<string>`json_group_array(DISTINCT ${replacedOne})` })
      .from(sql`json_each(${leads.also_statuses})`)
      .where(ne(replacedOne, leads.status));
    db()
      .update(leads)
      .set({ also_statuses: sql`${replacedKeys}` })
      .where(like(leads.also_statuses, sql`'%' || json_quote(${key}) || '%'`))
      .run();
    // Views that filtered on this status now filter on the replacement
    const views = db()
      .select({ id: leadViews.id, filters_json: leadViews.filters_json })
      .from(leadViews)
      .all();
    for (const view of views) {
      const parsed = ViewFiltersSchema.safeParse(JSON.parse(view.filters_json));
      if (!parsed.success) continue;
      const { statuses, excluded } = parsed.data;
      if (!statuses.includes(key) && !excluded.statuses.includes(key)) continue;
      const replaced = [...new Set(statuses.map((s) => (s === key ? replacement.key : s)))];
      const filters_json = JSON.stringify({
        ...parsed.data,
        statuses: replaced,
        // Excluding the replacement would hide clients nobody asked to hide
        excluded: { ...excluded, statuses: excluded.statuses.filter((s) => s !== key) },
      });
      db().update(leadViews).set({ filters_json }).where(eq(leadViews.id, view.id)).run();
    }
    if (status.isDefault) makeDefault(replacement.key);
    db().delete(leadStatuses).where(eq(leadStatuses.key, key)).run();
  });
  invalidate();
  return moved;
}

export function statusLeadCounts(): Record<string, number> {
  const also = sql`json_each(${coalesce(liveLeads.also_statuses, '[]')})`;
  const held = union(
    db().select({ id: liveLeads.id, status: liveLeads.status }).from(liveLeads),
    db()
      .select({ id: liveLeads.id, status: sql<StatusKey>`value`.as('status') })
      .from(liveLeads)
      .crossJoin(also),
  ).as('held');
  const rows = db()
    .select({ status: held.status, n: count() })
    .from(held)
    .groupBy(held.status)
    .all();
  return Object.fromEntries(rows.map((row) => [row.status, row.n]));
}
