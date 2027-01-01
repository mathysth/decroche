/**
 * Audit log of sensitive actions: deletions of clients, sales, payments, and what modules add to it. Read by
 * administrators.
 */
import { tr } from './i18n.js';

/** A deleted client can be recovered during this period, then is erased for good */
export const TRASH_DAYS = 30;

export const AUDIT_ACTIONS = [
  'client.deleted',
  'client.restored',
  'client.erased',
  'sale.created',
  'sale.updated',
  'sale.deleted',
  'payment.added',
  'payment.deleted',
  'quote.created',
  'quote.signed',
] as const;
export type CoreAuditAction = (typeof AUDIT_ACTIONS)[number];
/** A module has its own: their name is in its interface (`journal.actions`) */
export type AuditAction = CoreAuditAction | (string & {});

export const AUDIT_LABELS: Record<CoreAuditAction, string> = {
  'client.deleted': tr('Client supprimé'),
  'client.restored': tr('Client récupéré'),
  'client.erased': tr('Client effacé pour de bon'),
  'sale.created': tr('Vente ajoutée'),
  'sale.updated': tr('Vente modifiée'),
  'sale.deleted': tr('Vente supprimée'),
  'payment.added': tr('Paiement noté'),
  'payment.deleted': tr('Paiement supprimé'),
  'quote.created': tr('Devis créé'),
  'quote.signed': tr('Devis signé ajouté'),
};

/** A value before and after; null: there was none, or no longer is */
export interface AuditChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface AuditEntry {
  id: number;
  at: string;
  /** Null: the tool, on its own */
  userName: string | null;
  action: AuditAction;
  leadId: number | null;
  saleId: number | null;
  /** Client's name; forgotten when the client is erased for good */
  subject: string | null;
  changes: AuditChange[];
  /** What a module noted alongside, at the time of the action: the sale was already under contract… */
  marks: Record<string, unknown>;
}
export interface AuditPage {
  entries: AuditEntry[];
  /** To pass in `before` for the next page; null at the end */
  next: number | null;
}

export interface TrashedClient {
  id: number;
  name: string | null;
  city: string | null;
  deletedAt: string;
  deletedBy: string | null;
  /** Erased for good from this date */
  erasedAt: string;
}

/** What changed between two states, field by field; a different key order doesn't count */
export function changesBetween(before: object | null, after: object | null): AuditChange[] {
  const old = (before ?? {}) as Record<string, unknown>;
  const next = (after ?? {}) as Record<string, unknown>;
  return [...new Set([...Object.keys(old), ...Object.keys(next)])].flatMap((field) => {
    const change = { field, before: old[field] ?? null, after: next[field] ?? null };
    return stable(change.before) === stable(change.after) ? [] : [change];
  });
}

function stable(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
}
