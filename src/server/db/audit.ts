/** Journal des gestes sensibles. On y ajoute, on n'y change rien : la base elle-même refuse d'en effacer. */
import type { AuditAction, AuditChange, AuditEntry, AuditPage } from '../../shared/audit.js';
import { currentUser } from '../services/accounts/context.js';
import { db, nowIso } from './index.js';

const PAGE_SIZE = 50;

export interface AuditInput {
  leadId: number | null;
  saleId?: number;
  subject: string | null;
  changes?: AuditChange[];
  /** Gardé à côté des changements, pour les modules */
  marks?: Record<string, unknown>;
}

/** À appeler dans la même transaction que le geste : l'un ne va pas sans l'autre */
export function audit(action: AuditAction, input: AuditInput): void {
  const user = currentUser();
  const { changes = [], marks = {} } = input;
  db()
    .prepare(
      `INSERT INTO audit_log (at, user_id, user_name, action, lead_id, sale_id, subject, detail_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      nowIso(),
      user?.id ?? null,
      user?.name ?? null,
      action,
      input.leadId,
      input.saleId ?? null,
      input.subject,
      changes.length || Object.keys(marks).length ? JSON.stringify({ ...marks, changes }) : null,
    );
}

/** Un client effacé pour de bon n'y laisse pas son nom. Ses ventes gardent le leur, comme la vente elle-même. */
export function forgetClientInAudit(leadId: number): void {
  db()
    .prepare('UPDATE audit_log SET subject = NULL WHERE lead_id = ? AND sale_id IS NULL')
    .run(leadId);
}

interface AuditRow {
  id: number;
  at: string;
  user_name: string | null;
  action: AuditAction;
  lead_id: number | null;
  sale_id: number | null;
  subject: string | null;
  detail_json: string | null;
}

/** Le plus récent d'abord. `before` : la suite après cette ligne. */
export function auditPage(before: number | null): AuditPage {
  const rows = db()
    .prepare(
      `SELECT * FROM audit_log ${before === null ? '' : 'WHERE id < ?'} ORDER BY id DESC LIMIT ?`,
    )
    .all(...(before === null ? [] : [before]), PAGE_SIZE + 1) as unknown as AuditRow[];
  const entries = rows.slice(0, PAGE_SIZE).map((row): AuditEntry => {
    const { changes = [], ...marks } = JSON.parse(row.detail_json ?? '{}') as {
      changes?: AuditChange[];
    };
    return {
      id: row.id,
      at: row.at,
      userName: row.user_name,
      action: row.action,
      leadId: row.lead_id,
      saleId: row.sale_id,
      subject: row.subject,
      changes,
      marks,
    };
  });
  return { entries, next: rows.length > PAGE_SIZE ? entries.at(-1)!.id : null };
}
