/** Journal des gestes sensibles : suppressions de clients, ventes, paiements, et ce que les modules y ajoutent. Lu par les administrateurs. */
import { tr } from './i18n.js';

/** Un client supprimé se récupère pendant ce délai, puis il est effacé pour de bon */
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
/** Un module a les siens : leur nom est dans son interface (`journal.actions`) */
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

/** Une valeur avant et après ; null : il n'y en avait pas, ou plus */
export interface AuditChange {
  field: string;
  before: unknown;
  after: unknown;
}

export interface AuditEntry {
  id: number;
  at: string;
  /** Null : l'outil, tout seul */
  userName: string | null;
  action: AuditAction;
  leadId: number | null;
  saleId: number | null;
  /** Nom du client ; oublié quand il est effacé pour de bon */
  subject: string | null;
  changes: AuditChange[];
  /** Ce qu'un module a noté à côté, au moment du geste : la vente était déjà sous contrat… */
  marks: Record<string, unknown>;
}
export interface AuditPage {
  entries: AuditEntry[];
  /** À passer dans `before` pour la suite ; null à la fin */
  next: number | null;
}

export interface TrashedClient {
  id: number;
  name: string | null;
  city: string | null;
  deletedAt: string;
  deletedBy: string | null;
  /** Effacé pour de bon à partir de cette date */
  erasedAt: string;
}

/** Ce qui a changé entre deux états, champ par champ ; un ordre de clés différent ne compte pas */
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
