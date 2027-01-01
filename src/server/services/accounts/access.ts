/**
 * An account's rights, checked server-side in every route:
 *
 * - admin: everything;
 * - salesperson: only the leads assigned to them (record, calls, texts, modules, “To send”
 *   queue). Another account's lead returns 404, as if it did not exist. A module protects what
 *   belongs to it the same way (`salesScope`).
 */
import type { NextFunction, Request, Response } from 'express';

import { db } from '../../db/index.js';
import { isLiveLead, NotFoundError } from '../../db/leads.js';
import { ForbiddenError, parseId, UnauthorizedError } from '../../routes/http.js';
import { currentUser, salesScope } from './context.js';

/** Middleware: admin-only */
export function requireAdmin(_req: Request, _res: Response, next: NextFunction): void {
  const user = currentUser();
  if (!user) throw new UnauthorizedError();
  if (user.role !== 'admin') throw new ForbiddenError();
  next();
}

/** Middleware: admin-only for any method other than GET / HEAD */
export function adminForWrites(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  requireAdmin(req, res, next);
}

/** How many of these rows belong to this account; `$IDS`: their identifiers */
export function scopedCount(sql: string, ids: readonly number[], scope: number): number {
  if (ids.length === 0) return 0;
  return (
    db()
      .prepare(sql.replace('$IDS', ids.map(() => '?').join(', ')))
      .get(...ids, scope) as { n: number }
  ).n;
}

/** Leads the current account can access; otherwise 404 */
export function assertLeadsAccess(ids: readonly number[]): void {
  const scope = salesScope();
  if (scope === null) return;
  const unique = [...new Set(ids)];
  const allowed = scopedCount(
    'SELECT COUNT(*) AS n FROM live_leads AS leads WHERE id IN ($IDS) AND assigned_user_id = ?',
    unique,
    scope,
  );
  if (allowed !== unique.length) throw new NotFoundError();
}

/** A deleted client returns 404 to everyone, admin included: it is recovered from “Deleted clients” */
export function assertLeadAccess(id: number): void {
  if (!isLiveLead(id)) throw new NotFoundError();
  assertLeadsAccess([id]);
}

/** E-mails in the “To send” queue: those of accessible leads */
export function assertOutgoingAccess(ids: readonly number[]): void {
  const scope = salesScope();
  if (scope === null) return;
  const unique = [...new Set(ids)];
  const allowed = scopedCount(
    `SELECT COUNT(*) AS n FROM outgoing_emails JOIN live_leads AS leads ON leads.id = outgoing_emails.lead_id
     WHERE outgoing_emails.id IN ($IDS) AND leads.assigned_user_id = ?`,
    unique,
    scope,
  );
  if (allowed !== unique.length) throw new NotFoundError('E-mail introuvable');
}

export function assertSequenceAccess(id: number): void {
  const scope = salesScope();
  if (scope === null) return;
  const allowed = scopedCount(
    `SELECT COUNT(*) AS n FROM email_sequences JOIN live_leads AS leads ON leads.id = email_sequences.lead_id
     WHERE email_sequences.id IN ($IDS) AND leads.assigned_user_id = ?`,
    [id],
    scope,
  );
  if (allowed !== 1) throw new NotFoundError('Envois introuvables');
}

/** Duplicate of another account's client: neither its number nor its name */
export const FOLLOWED_BY_TEAM = 'Déjà suivi par l’équipe';

export type ParamGuard = (req: Request, res: Response, next: NextFunction, value: string) => void;

/**
 * `router.param('id', …)`: access is checked on the identifier the route will read, once decoded by Express. Checking
 * the raw address let “/leads/%31” or “/leads/1.0” through.
 */
export const leadParamGuard: ParamGuard = (_req, _res, next, value) => {
  assertLeadAccess(parseId(value));
  next();
};
