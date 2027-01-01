/**
 * Lead tags: created on the fly from a record by any account, renamed, recolored and deleted by the admin. Views that
 * filtered on a deleted tag lose it.
 */
import { and, count, eq, inArray } from 'drizzle-orm';

import type { LeadTag } from '../../shared/tags.js';
import { ViewFiltersSchema } from '../../shared/views.js';
import { ignoringCase } from './functions.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';
import { leadTagLinks, leadTags, leadViews, liveLeads } from './schema/index.js';
import { StatusError } from './statuses.js';

const TAG = {
  id: leadTags.id,
  label: leadTags.label,
  color: leadTags.color,
  background: leadTags.background,
};
type TagRow = Omit<LeadTag, 'count'>;

/** All tags, with the number of leads (`scope`: only those of one salesperson) */
export function listTags(scope: number | null = null): LeadTag[] {
  const theirLeads = db()
    .select({ id: liveLeads.id })
    .from(liveLeads)
    .where(eq(liveLeads.assigned_user_id, scope ?? 0));
  return db()
    .select({ ...TAG, count: count(leadTagLinks.lead_id) })
    .from(leadTags)
    .leftJoin(
      leadTagLinks,
      and(
        eq(leadTagLinks.tag_id, leadTags.id),
        scope === null ? undefined : inArray(leadTagLinks.lead_id, theirLeads),
      ),
    )
    .groupBy(leadTags.id)
    .orderBy(ignoringCase(leadTags.label))
    .all();
}

const findTag = (id: number): TagRow | null =>
  db().select(TAG).from(leadTags).where(eq(leadTags.id, id)).get() ?? null;

function mustFind(id: number): TagRow {
  const tag = findTag(id);
  if (!tag) throw new NotFoundError('Tag not found');
  return tag;
}

/** Same name, ignoring case and accents on capitals (SQLite only folds ASCII) */
function byLabel(label: string): TagRow | null {
  const wanted = label.trim().toLowerCase();
  const rows = db().select(TAG).from(leadTags).all();
  return rows.find((row) => row.label.trim().toLowerCase() === wanted) ?? null;
}

/** Creates a tag, or returns the one that already has this name (ignoring case) */
export function createTag(input: { label: string; color: string; background: string }): number {
  const existing = byLabel(input.label);
  if (existing) return existing.id;
  const now = nowIso();
  return db()
    .insert(leadTags)
    .values({
      label: input.label,
      color: input.color,
      background: input.background,
      created_at: now,
      updated_at: now,
    })
    .returning({ id: leadTags.id })
    .get().id;
}

export function updateTag(
  id: number,
  input: { label?: string; color?: string; background?: string },
): void {
  mustFind(id);
  if (input.label !== undefined) {
    const other = byLabel(input.label);
    if (other && other.id !== id) throw new StatusError(`The tag “${other.label}” already exists.`);
  }
  // A field left undefined is not touched
  const { label, color, background } = input;
  db()
    .update(leadTags)
    .set({ label, color, background, updated_at: nowIso() })
    .where(eq(leadTags.id, id))
    .run();
}

/** Deletes a tag: it is removed from leads and view filters */
export function deleteTag(id: number): void {
  mustFind(id);
  transaction(() => {
    const views = db()
      .select({ id: leadViews.id, filters_json: leadViews.filters_json })
      .from(leadViews)
      .all();
    for (const view of views) {
      const parsed = ViewFiltersSchema.safeParse(JSON.parse(view.filters_json));
      if (!parsed.success) continue;
      const { tags, excluded } = parsed.data;
      if (!tags.includes(id) && !excluded.tags.includes(id)) continue;
      const others = (list: number[]) => list.filter((tag) => tag !== id);
      const filters_json = JSON.stringify({
        ...parsed.data,
        tags: others(tags),
        excluded: { ...excluded, tags: others(excluded.tags) },
      });
      db().update(leadViews).set({ filters_json }).where(eq(leadViews.id, view.id)).run();
    }
    db().delete(leadTags).where(eq(leadTags.id, id)).run();
  });
}

/** Replaces a lead's tags (unknown identifiers are ignored) */
export function setLeadTags(leadId: number, tagIds: number[]): void {
  transaction(() => {
    db().delete(leadTagLinks).where(eq(leadTagLinks.lead_id, leadId)).run();
    const known = db()
      .select({ id: leadTags.id })
      .from(leadTags)
      .where(inArray(leadTags.id, tagIds))
      .all();
    if (!known.length) return;
    const created_at = nowIso();
    db()
      .insert(leadTagLinks)
      .values(known.map(({ id }) => ({ lead_id: leadId, tag_id: id, created_at })))
      .onConflictDoNothing()
      .run();
  });
}
