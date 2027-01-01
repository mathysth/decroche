/** Log of sensitive actions. Entries are added, never changed: the database itself refuses to delete them. */
import { and, desc, eq, isNull, lt } from 'drizzle-orm';

import type { AuditAction, AuditChange, AuditEntry, AuditPage } from '../../shared/audit.js';
import { currentUser } from '../services/accounts/context.js';
import { db, nowIso } from './index.js';
import { auditLog } from './schema/index.js';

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
    .insert(auditLog)
    .values({
      at: nowIso(),
      user_id: user?.id ?? null,
      user_name: user?.name ?? null,
      action,
      lead_id: input.leadId,
      sale_id: input.saleId ?? null,
      subject: input.subject,
      detail_json:
        changes.length || Object.keys(marks).length ? JSON.stringify({ ...marks, changes }) : null,
    })
    .run();
}

/** A permanently deleted client does not leave their name there. Their sales keep theirs, like the sale itself. */
export function forgetClientInAudit(leadId: number): void {
  db()
    .update(auditLog)
    .set({ subject: null })
    .where(and(eq(auditLog.lead_id, leadId), isNull(auditLog.sale_id)))
    .run();
}

/** Most recent first. `before`: what comes after this row. */
export function auditPage(before: number | null): AuditPage {
  const rows = db()
    .select()
    .from(auditLog)
    .where(before === null ? undefined : lt(auditLog.id, before))
    .orderBy(desc(auditLog.id))
    .limit(PAGE_SIZE + 1)
    .all();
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
