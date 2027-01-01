/** Saved views of the Prospects page, specific to each account */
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
import { listStatuses } from './statuses.js';

interface ViewRow {
  id: number;
  user_id: number;
  name: string;
  filters_json: string;
  position: number;
  is_default: number;
  ai_json: string | null;
}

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
  const seeded = db().prepare('SELECT 1 FROM lead_views_seeded WHERE user_id = ?').get(userId);
  if (seeded) return;
  transaction(() => {
    const insert = db().prepare(
      `INSERT INTO lead_views (user_id, name, filters_json, position, is_default, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    const now = nowIso();
    defaultViews(listStatuses()).forEach((view, index) =>
      insert.run(
        userId,
        view.name,
        JSON.stringify(ViewFiltersSchema.parse(view.filters)),
        index,
        0,
        now,
        now,
      ),
    );
    db().prepare('INSERT INTO lead_views_seeded (user_id) VALUES (?)').run(userId);
  });
}

export function listViews(userId: number): LeadView[] {
  seedViews(userId);
  const rows = db()
    .prepare('SELECT * FROM lead_views WHERE user_id = ? ORDER BY position, id')
    .all(userId) as unknown as ViewRow[];
  return rows.map(toView);
}

function ownRow(userId: number, id: number): ViewRow {
  const row = db()
    .prepare('SELECT * FROM lead_views WHERE id = ? AND user_id = ?')
    .get(id, userId) as ViewRow | undefined;
  if (!row) throw new NotFoundError('Vue introuvable');
  return row;
}

function clearDefault(userId: number): void {
  db().prepare('UPDATE lead_views SET is_default = 0 WHERE user_id = ?').run(userId);
}

export function createView(
  userId: number,
  input: { name: string; filters: ViewFilters; isDefault?: boolean; ai?: AiSearch },
): LeadView {
  seedViews(userId);
  return transaction(() => {
    if (input.isDefault) clearDefault(userId);
    const last = db()
      .prepare('SELECT COALESCE(MAX(position), -1) AS position FROM lead_views WHERE user_id = ?')
      .get(userId) as { position: number };
    const now = nowIso();
    const result = db()
      .prepare(
        `INSERT INTO lead_views (user_id, name, filters_json, position, is_default, ai_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userId,
        input.name,
        JSON.stringify(input.filters),
        last.position + 1,
        input.isDefault ? 1 : 0,
        input.ai ? JSON.stringify(input.ai) : null,
        now,
        now,
      );
    return toView(ownRow(userId, Number(result.lastInsertRowid)));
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
    const fields: [string, string | number][] = [];
    if (input.name !== undefined) fields.push(['name', input.name]);
    if (input.filters !== undefined) fields.push(['filters_json', JSON.stringify(input.filters)]);
    if (input.isDefault !== undefined) fields.push(['is_default', input.isDefault ? 1 : 0]);
    if (input.ai !== undefined) fields.push(['ai_json', JSON.stringify(input.ai)]);
    fields.push(['updated_at', nowIso()]);
    db()
      .prepare(
        `UPDATE lead_views SET ${fields.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`,
      )
      .run(...fields.map(([, value]) => value), id);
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
  db().prepare('DELETE FROM lead_views WHERE id = ?').run(id);
}

/** New tab order: views missing from the list keep their place after these */
export function reorderViews(userId: number, ids: number[]): void {
  const own = new Set(listViews(userId).map((view) => view.id));
  transaction(() => {
    const update = db().prepare('UPDATE lead_views SET position = ? WHERE id = ?');
    let position = 0;
    for (const id of ids) if (own.has(id)) update.run(position++, id);
    for (const id of own) if (!ids.includes(id)) update.run(position++, id);
  });
}

// --- Following statuses ---------------------------------------------------------------------------------------

/** New status: its view appears for every account that already has its views, before “Email to send” */
export function addStatusView(key: string, label: string): void {
  const users = db().prepare('SELECT user_id FROM lead_views_seeded').all() as {
    user_id: number;
  }[];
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

/** Renamed status: its view (same name, this status only) follows */
export function renameStatusViews(key: string, oldLabel: string, newLabel: string): void {
  const rows = db()
    .prepare('SELECT * FROM lead_views WHERE name = ? AND ai_json IS NULL')
    .all(oldLabel) as unknown as ViewRow[];
  const rename = db().prepare('UPDATE lead_views SET name = ?, updated_at = ? WHERE id = ?');
  for (const row of rows)
    if (isStatusView(toView(row).filters, key)) rename.run(newLabel, nowIso(), row.id);
}

/** Deleted status: its view disappears (other views that filtered on it move to the replacement) */
export function removeStatusViews(key: string, label: string): void {
  const rows = db()
    .prepare('SELECT * FROM lead_views WHERE name = ? AND ai_json IS NULL')
    .all(label) as unknown as ViewRow[];
  const remove = db().prepare('DELETE FROM lead_views WHERE id = ?');
  for (const row of rows) if (isStatusView(toView(row).filters, key)) remove.run(row.id);
}
