/**
 * Liste « ne plus contacter » : e-mails, domaines, téléphones et SIRET, avec la raison et la date.
 */
import type { DncEntry, DncKind } from '../../shared/types.js';
import {
  describeRule,
  matchDoNotContact,
  type DncRule,
  type Identifiers,
} from '../lib/matching.js';
import { db, nowIso } from './index.js';

interface DncRow {
  id: number;
  kind: DncKind;
  value: string;
  reason: string | null;
  created_at: string;
}

export function listDnc(): DncEntry[] {
  const rows = db()
    .prepare('SELECT * FROM do_not_contact ORDER BY created_at DESC')
    .all() as unknown as DncRow[];
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    value: row.value,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}

export function dncRules(): DncRule[] {
  return (
    db().prepare('SELECT kind, value, reason FROM do_not_contact').all() as unknown as DncRule[]
  ).map((row) => ({ ...row }));
}

/** Ajoute une entrée (valeur déjà normalisée) ; sans effet si elle existe */
export function addDnc(kind: DncKind, value: string, reason: string | null): void {
  db()
    .prepare(
      'INSERT INTO do_not_contact (kind, value, reason, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (kind, value) DO NOTHING',
    )
    .run(kind, value, reason, nowIso());
}

export function removeDnc(id: number): void {
  db().prepare('DELETE FROM do_not_contact WHERE id = ?').run(id);
}

/** Raisons de « ne plus contacter » qui touchent ces identifiants (vide : on peut contacter) */
export function blockingReasons(ids: Identifiers): string[] {
  return matchDoNotContact(ids, dncRules()).map(describeRule);
}

export class DoNotContactError extends Error {
  constructor(reasons: string[]) {
    super(`Ce client est dans la liste « Ne plus contacter » : ${reasons.join(', ')}`);
    this.name = 'DoNotContactError';
  }
}

export function assertContactable(ids: Identifiers): void {
  const reasons = blockingReasons(ids);
  if (reasons.length > 0) throw new DoNotContactError(reasons);
}
