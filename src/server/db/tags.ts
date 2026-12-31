/**
 * Tags des prospects : créés à la volée depuis une fiche par n'importe quel compte, renommés, recolorés et
 * supprimés par l'admin. Les vues qui filtraient un tag supprimé le perdent.
 */
import type { LeadTag } from '../../shared/tags.js';
import { ViewFiltersSchema } from '../../shared/views.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';
import { StatusError } from './statuses.js';

interface TagRow {
  id: number;
  label: string;
  color: string;
  background: string;
  count: number;
}

/** Tous les tags, avec le nombre de prospects (`scope` : ceux d'un commercial seulement) */
export function listTags(scope: number | null = null): LeadTag[] {
  const join =
    scope === null
      ? ''
      : ' AND lead_tag_links.lead_id IN (SELECT id FROM live_leads AS leads WHERE assigned_user_id = ?)';
  return db()
    .prepare(
      `SELECT lead_tags.id, lead_tags.label, lead_tags.color, lead_tags.background,
              (SELECT COUNT(*) FROM lead_tag_links WHERE lead_tag_links.tag_id = lead_tags.id${join}) AS count
       FROM lead_tags ORDER BY lead_tags.label COLLATE NOCASE`,
    )
    .all(...(scope === null ? [] : [scope])) as unknown as TagRow[];
}

function findTag(id: number): TagRow | null {
  return (
    (db()
      .prepare('SELECT id, label, color, background, 0 AS count FROM lead_tags WHERE id = ?')
      .get(id) as TagRow | undefined) ?? null
  );
}

function mustFind(id: number): TagRow {
  const tag = findTag(id);
  if (!tag) throw new NotFoundError('Tag introuvable');
  return tag;
}

/** Même nom, sans tenir compte des majuscules ni des accents en capitales (SQLite ne replie que l'ASCII) */
function byLabel(label: string): TagRow | null {
  const wanted = label.trim().toLowerCase();
  const rows = db()
    .prepare('SELECT id, label, color, background, 0 AS count FROM lead_tags')
    .all() as unknown as TagRow[];
  return rows.find((row) => row.label.trim().toLowerCase() === wanted) ?? null;
}

/** Crée un tag, ou renvoie celui qui porte déjà ce nom (sans tenir compte des majuscules) */
export function createTag(input: { label: string; color: string; background: string }): number {
  const existing = byLabel(input.label);
  if (existing) return existing.id;
  const now = nowIso();
  const result = db()
    .prepare(
      'INSERT INTO lead_tags (label, color, background, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(input.label, input.color, input.background, now, now);
  return Number(result.lastInsertRowid);
}

export function updateTag(
  id: number,
  input: { label?: string; color?: string; background?: string },
): void {
  mustFind(id);
  if (input.label !== undefined) {
    const other = byLabel(input.label);
    if (other && other.id !== id) throw new StatusError(`Le tag « ${other.label} » existe déjà.`);
  }
  const fields: [string, string][] = [];
  if (input.label !== undefined) fields.push(['label', input.label]);
  if (input.color !== undefined) fields.push(['color', input.color]);
  if (input.background !== undefined) fields.push(['background', input.background]);
  fields.push(['updated_at', nowIso()]);
  db()
    .prepare(
      `UPDATE lead_tags SET ${fields.map(([name]) => `${name} = ?`).join(', ')} WHERE id = ?`,
    )
    .run(...fields.map(([, value]) => value), id);
}

/** Supprime un tag : il quitte les prospects et les filtres des vues */
export function deleteTag(id: number): void {
  mustFind(id);
  transaction(() => {
    const views = db().prepare('SELECT id, filters_json FROM lead_views').all() as {
      id: number;
      filters_json: string;
    }[];
    const save = db().prepare('UPDATE lead_views SET filters_json = ? WHERE id = ?');
    for (const view of views) {
      const parsed = ViewFiltersSchema.safeParse(JSON.parse(view.filters_json));
      if (!parsed.success) continue;
      const { tags, excluded } = parsed.data;
      if (!tags.includes(id) && !excluded.tags.includes(id)) continue;
      const others = (list: number[]) => list.filter((tag) => tag !== id);
      save.run(
        JSON.stringify({
          ...parsed.data,
          tags: others(tags),
          excluded: { ...excluded, tags: others(excluded.tags) },
        }),
        view.id,
      );
    }
    db().prepare('DELETE FROM lead_tags WHERE id = ?').run(id);
  });
}

/** Remplace les tags d'un prospect (les identifiants inconnus sont ignorés) */
export function setLeadTags(leadId: number, tagIds: number[]): void {
  transaction(() => {
    db().prepare('DELETE FROM lead_tag_links WHERE lead_id = ?').run(leadId);
    const insert = db().prepare(
      'INSERT OR IGNORE INTO lead_tag_links (lead_id, tag_id, created_at) SELECT ?, id, ? FROM lead_tags WHERE id = ?',
    );
    const now = nowIso();
    for (const tagId of new Set(tagIds)) insert.run(leadId, now, tagId);
  });
}
