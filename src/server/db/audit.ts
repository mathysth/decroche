/** Log of sensitive actions. Entries are added, never changed: the database itself refuses to delete them. */
import type { AuditAction, AuditChange, AuditEntry, AuditPage } from '../../shared/audit.js';
import { currentUser } from '../services/accounts/context.js';
import { db, nowIso } from './index.js';

const PAGE_SIZE = 50;

export interface AuditInput {
  leadId: number | null;
  saleId?: number;
  subject: string | null;
  changes?: AuditChange[];
  /** Kept next to the changes, for modules */
  marks?: Record<string, unknown>;
}

/** Call in the same transaction as the action: one does not go without the other */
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

/** A permanently deleted client does not leave their name there. Their sales keep theirs, like the sale itself. */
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

/** Most recent first. `before`: what comes after this row. */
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
