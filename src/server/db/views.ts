/** Saved views of the Prospects page, specific to each account */
import { and, eq, isNull, max } from 'drizzle-orm';

import {
  AiSearchSchema,
  defaultViews,
  EMPTY_FILTERS,
  isStatusView,
  ViewFiltersSchema,
  type AiSearch,
  type LeadView,
  type ViewFilters,
} from '../../shared/views.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';
import { leadViews, leadViewsSeeded } from './schema/index.js';
import { listStatuses } from './statuses.js';

type ViewRow = typeof leadViews.$inferSelect;

function toView(row: ViewRow): LeadView {
  const parsed = ViewFiltersSchema.safeParse(JSON.parse(row.filters_json));
  return {
    id: row.id,
    name: row.name,
    // Filter that became unknown (status removed…): the view opens without a filter rather than breaking the page
    filters: parsed.success ? parsed.data : ViewFiltersSchema.parse({}),
    isDefault: row.is_default === 1,
    position: row.position,
    ai: row.ai_json ? AiSearchSchema.parse(JSON.parse(row.ai_json)) : null,
  };
}

/** Starting views, created only once per account (if deleted afterwards, they do not come back) */
function seedViews(userId: number): void {
  const seeded = db()
    .select()
    .from(leadViewsSeeded)
    .where(eq(leadViewsSeeded.user_id, userId))
    .get();
  if (seeded) return;
  transaction(() => {
    const now = nowIso();
    defaultViews(listStatuses()).forEach((view, index) =>
      db()
        .insert(leadViews)
        .values({
          user_id: userId,
          name: view.name,
          filters_json: JSON.stringify(ViewFiltersSchema.parse(view.filters)),
          position: index,
          created_at: now,
          updated_at: now,
        })
        .run(),
    );
    db().insert(leadViewsSeeded).values({ user_id: userId }).run();
  });
}

export function listViews(userId: number): LeadView[] {
  seedViews(userId);
  const rows = db()
    .select()
    .from(leadViews)
    .where(eq(leadViews.user_id, userId))
    .orderBy(leadViews.position, leadViews.id)
    .all();
  return rows.map(toView);
}

function ownRow(userId: number, id: number): ViewRow {
  const row = db()
    .select()
    .from(leadViews)
    .where(and(eq(leadViews.id, id), eq(leadViews.user_id, userId)))
    .get();
  if (!row) throw new NotFoundError('View not found');
  return row;
}

function clearDefault(userId: number): void {
  db().update(leadViews).set({ is_default: 0 }).where(eq(leadViews.user_id, userId)).run();
}

export function createView(
  userId: number,
  input: { name: string; filters: ViewFilters; isDefault?: boolean; ai?: AiSearch },
): LeadView {
  seedViews(userId);
  return transaction(() => {
    if (input.isDefault) clearDefault(userId);
    const last = db()
      .select({ position: max(leadViews.position) })
      .from(leadViews)
      .where(eq(leadViews.user_id, userId))
      .get();
    const now = nowIso();
    const { id } = db()
      .insert(leadViews)
      .values({
        user_id: userId,
        name: input.name,
        filters_json: JSON.stringify(input.filters),
        position: (last?.position ?? -1) + 1,
        is_default: input.isDefault ? 1 : 0,
        ai_json: input.ai ? JSON.stringify(input.ai) : null,
        created_at: now,
        updated_at: now,
      })
      .returning({ id: leadViews.id })
      .get();
    return toView(ownRow(userId, id));
  });
}

export function updateView(
  userId: number,
  id: number,
  input: { name?: string; filters?: ViewFilters; isDefault?: boolean; ai?: AiSearch },
): LeadView {
  ownRow(userId, id);
  return transaction(() => {
    if (input.isDefault) clearDefault(userId);
    const { name, filters, isDefault, ai } = input;
    // A field left undefined is not touched
    db()
      .update(leadViews)
      .set({
        name,
        filters_json: filters && JSON.stringify(filters),
        is_default: isDefault === undefined ? undefined : Number(isDefault),
        ai_json: ai && JSON.stringify(ai),
        updated_at: nowIso(),
      })
      .where(eq(leadViews.id, id))
      .run();
    return toView(ownRow(userId, id));
  });
}

const VIEW_NAME_MAX = 60;
const shortName = (query: string) =>
  query.length > VIEW_NAME_MAX ? `${query.slice(0, VIEW_NAME_MAX - 1).trimEnd()}…` : query;

/** Keeps an AI search; the same request made again updates its own, with the name it was given */
export function keepAiSearch(
  userId: number,
  ai: Omit<AiSearch, 'at'>,
  filters?: ViewFilters,
): LeadView {
  const search = { ...ai, at: nowIso() };
  const same = listViews(userId).find(
    (view) => view.ai?.query === ai.query && view.ai.mode === ai.mode,
  );
  return same
    ? updateView(userId, same.id, { ai: search, filters })
    : createView(userId, {
        name: shortName(ai.query),
        filters: filters ?? EMPTY_FILTERS,
        ai: search,
      });
}

export function deleteView(userId: number, id: number): void {
  ownRow(userId, id);
  db().delete(leadViews).where(eq(leadViews.id, id)).run();
}

/** New tab order: views missing from the list keep their place after these */
export function reorderViews(userId: number, ids: number[]): void {
  const own = new Set(listViews(userId).map((view) => view.id));
  transaction(() => {
    const order = [
      ...ids.filter((id) => own.has(id)),
      ...[...own].filter((id) => !ids.includes(id)),
    ];
    order.forEach((id, position) =>
      db().update(leadViews).set({ position }).where(eq(leadViews.id, id)).run(),
    );
  });
}

// --- Following statuses ---------------------------------------------------------------------------------------

/** New status: its view appears for every account that already has its views, before “Email to send” */
export function addStatusView(key: string, label: string): void {
  const users = db().select().from(leadViewsSeeded).all();
  for (const { user_id: userId } of users) {
    const views = listViews(userId);
    const anchor = views.find((view) => view.filters.segment === 'to_email');
    const created = createView(userId, {
      name: label,
      filters: ViewFiltersSchema.parse({ statuses: [key] }),
    });
    if (!anchor) continue;
    const ids = views.map((view) => view.id);
    ids.splice(ids.indexOf(anchor.id), 0, created.id);
    reorderViews(userId, ids);
  }
}

/** Views with this name, except those of an AI search */
const viewsNamed = (name: string): ViewRow[] =>
  db()
    .select()
    .from(leadViews)
    .where(and(eq(leadViews.name, name), isNull(leadViews.ai_json)))
    .all();

/** Renamed status: its view (same name, this status only) follows */
export function renameStatusViews(key: string, oldLabel: string, newLabel: string): void {
  for (const row of viewsNamed(oldLabel))
    if (isStatusView(toView(row).filters, key))
      db()
        .update(leadViews)
        .set({ name: newLabel, updated_at: nowIso() })
        .where(eq(leadViews.id, row.id))
        .run();
}

/** Deleted status: its view disappears (other views that filtered on it move to the replacement) */
export function removeStatusViews(key: string, label: string): void {
  for (const row of viewsNamed(label))
    if (isStatusView(toView(row).filters, key))
      db().delete(leadViews).where(eq(leadViews.id, row.id)).run();
}
