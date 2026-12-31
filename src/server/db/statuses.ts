/**
 * Statuts gérés par l'admin : lecture (gardée en mémoire, relue après chaque changement), comportement d'un
 * statut, statut que l'appli pose pour un comportement, ajout, modification, ordre et suppression avec remplacement.
 */
import type { DatabaseSync } from 'node:sqlite';

import { FREE_ROLE, isBaseStatus, type StatusDef, type StatusRole } from '../../shared/statuses.js';
import type { LeadStatus } from '../../shared/types.js';
import { ViewFiltersSchema } from '../../shared/views.js';
import { db, nowIso, transaction } from './index.js';
import { NotFoundError } from './leads.js';

/** Clé d'un statut telle qu'elle est stockée sur un prospect */
export type StatusKey = string & { readonly __statusKey: unique symbol };

interface StatusRow {
  key: string;
  label: string;
  color: string;
  background: string;
  role: string;
  automatic: number;
  is_default: number;
  position: number;
}

export class StatusError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StatusError';
  }
}

/** Une restauration rouvre une autre base : ce qui était lu de l'ancienne ne vaut plus */
const cache = new WeakMap<DatabaseSync, StatusDef[]>();

function load(): StatusDef[] {
  const database = db();
  const known = cache.get(database);
  if (known) return known;
  const rows = database
    .prepare('SELECT * FROM lead_statuses ORDER BY position, key')
    .all() as unknown as StatusRow[];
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
 * Rôle d'un statut : le statut de base lui-même, ou `libre` (aucun effet). Une clé inconnue (statut supprimé à
 * la main) se comporte comme « À appeler ».
 */
export function roleOf(key: string): StatusRole {
  return findStatus(key)?.role ?? 'a_appeler';
}

export function statusLabel(key: string): string {
  return findStatus(key)?.label ?? key;
}

/** Statut que l'appli pose pour ce comportement */
export function statusFor(role: LeadStatus): StatusKey {
  const all = load();
  const found =
    all.find((status) => status.role === role && status.automatic) ??
    all.find((status) => status.role === role);
  return (found?.key ?? role) as StatusKey;
}

/** Statut des nouveaux prospects */
export function defaultStatus(): StatusKey {
  const all = load();
  return ((all.find((status) => status.isDefault) ?? all[0])?.key ?? 'a_appeler') as StatusKey;
}

// --- Écriture (page Statuts, admin) ----------------------------------------------------------------------------------

function mustFind(key: string): StatusDef {
  const status = findStatus(key);
  if (!status) throw new NotFoundError('Statut introuvable');
  return status;
}

function clearDefault(): void {
  db().prepare('UPDATE lead_statuses SET is_default = 0').run();
}

function newKey(): string {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM lead_statuses WHERE key LIKE 'custom_%'")
    .get() as { n: number };
  let index = row.n + 1;
  while (findStatus(`custom_${index}`)) index += 1;
  return `custom_${index}`;
}

/** Statut libre : un nom et une couleur, sans aucun effet */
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
      .prepare('SELECT COALESCE(MAX(position), -1) AS position FROM lead_statuses')
      .get() as { position: number };
    const now = nowIso();
    db()
      .prepare(
        `INSERT INTO lead_statuses (key, label, color, background, role, automatic, is_default, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
      .run(
        key,
        input.label,
        input.color,
        input.background,
        FREE_ROLE,
        input.isDefault ? 1 : 0,
        last.position + 1,
        now,
        now,
      );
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
    const fields: [string, string | number][] = [];
    if (input.label !== undefined) fields.push(['label', input.label]);
    if (input.color !== undefined) fields.push(['color', input.color]);
    if (input.background !== undefined) fields.push(['background', input.background]);
    if (input.isDefault !== undefined) fields.push(['is_default', input.isDefault ? 1 : 0]);
    fields.push(['updated_at', nowIso()]);
    db()
      .prepare(
        `UPDATE lead_statuses SET ${fields.map(([name]) => `${name} = ?`).join(', ')} WHERE key = ?`,
      )
      .run(...fields.map(([, value]) => value), key);
  });
  invalidate();
  // Pas de statut par défaut (on vient de retirer la marque) : le premier le redevient
  if (input.isDefault === false && !load().some((s) => s.isDefault)) {
    db()
      .prepare('UPDATE lead_statuses SET is_default = 1 WHERE key = ?')
      .run(load()[0]?.key ?? key);
    invalidate();
  }
  return mustFind(key);
}

export function reorderStatuses(keys: string[]): void {
  const all = load().map((status) => status.key);
  transaction(() => {
    const update = db().prepare('UPDATE lead_statuses SET position = ? WHERE key = ?');
    let position = 0;
    for (const key of keys) if (all.includes(key)) update.run(position++, key);
    for (const key of all) if (!keys.includes(key)) update.run(position++, key);
  });
  invalidate();
}

/**
 * Supprime un statut libre : ses prospects et les vues qui le filtraient passent au remplaçant, ainsi que la marque
 * « nouveaux prospects ». Les 8 statuts de base ne se suppriment pas. Renvoie le nombre de prospects déplacés.
 */
export function deleteStatus(key: string, replacementKey: string): number {
  const status = mustFind(key);
  const replacement = mustFind(replacementKey);
  if (replacement.key === status.key)
    throw new StatusError('Choisis un autre statut pour remplacer celui-ci.');
  if (isBaseStatus(status.key))
    throw new StatusError(
      `« ${status.label} » est un statut de base : l’appli s’en sert. Renomme-le ou change sa couleur plutôt.`,
    );
  let moved = 0;
  transaction(() => {
    moved = Number(
      db()
        .prepare('UPDATE leads SET status = ?, updated_at = ? WHERE status = ?')
        .run(replacement.key, nowIso(), key).changes,
    );
    // Aussi là où il est coché à côté d'un autre
    db()
      .prepare(
        `UPDATE leads SET also_statuses = (
           SELECT json_group_array(DISTINCT CASE value WHEN ?1 THEN ?2 ELSE value END)
           FROM json_each(leads.also_statuses)
           WHERE CASE value WHEN ?1 THEN ?2 ELSE value END <> leads.status)
         WHERE also_statuses LIKE '%' || json_quote(?1) || '%'`,
      )
      .run(key, replacement.key);
    // Les vues qui filtraient ce statut filtrent désormais le remplaçant
    const views = db().prepare('SELECT id, filters_json FROM lead_views').all() as {
      id: number;
      filters_json: string;
    }[];
    const save = db().prepare('UPDATE lead_views SET filters_json = ? WHERE id = ?');
    for (const view of views) {
      const parsed = ViewFiltersSchema.safeParse(JSON.parse(view.filters_json));
      if (!parsed.success) continue;
      const { statuses, excluded } = parsed.data;
      if (!statuses.includes(key) && !excluded.statuses.includes(key)) continue;
      const replaced = [...new Set(statuses.map((s) => (s === key ? replacement.key : s)))];
      save.run(
        JSON.stringify({
          ...parsed.data,
          statuses: replaced,
          // Écarter le remplaçant cacherait des clients que personne n'a demandé de cacher
          excluded: { ...excluded, statuses: excluded.statuses.filter((s) => s !== key) },
        }),
        view.id,
      );
    }
    if (status.isDefault)
      db().prepare('UPDATE lead_statuses SET is_default = 1 WHERE key = ?').run(replacement.key);
    db().prepare('DELETE FROM lead_statuses WHERE key = ?').run(key);
  });
  invalidate();
  return moved;
}

export function statusLeadCounts(): Record<string, number> {
  const rows = db()
    .prepare(
      `SELECT status, COUNT(*) AS n FROM (
         SELECT id, status FROM live_leads
         UNION SELECT live_leads.id, value FROM live_leads, json_each(COALESCE(also_statuses, '[]')))
       GROUP BY status`,
    )
    .all() as {
    status: string;
    n: number;
  }[];
  return Object.fromEntries(rows.map((row) => [row.status, row.n]));
}
