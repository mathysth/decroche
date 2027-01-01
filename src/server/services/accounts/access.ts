/**
 * An account's rights, checked server-side in every route:
 *
 * - admin: everything;
 * - salesperson: only the leads assigned to them (record, calls, texts, modules, “To send”
 *   queue). Another account's lead returns 404, as if it did not exist. A module protects what
 *   belongs to it the same way (`salesScope`).
 */
import { and, count, eq, inArray } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';

import { db } from '../../db/index.js';
import { isLiveLead, NotFoundError } from '../../db/leads.js';
import { emailSequences, liveLeads, outgoingEmails } from '../../db/schema/index.js';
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

/** Leads the current account can access; otherwise 404 */
export function assertLeadsAccess(ids: readonly number[]): void {
  const scope = salesScope();
  if (scope === null) return;
  const unique = [...new Set(ids)];
  const allowed = db()
    .select({ n: count() })
    .from(liveLeads)
    .where(and(inArray(liveLeads.id, unique), eq(liveLeads.assigned_user_id, scope)))
    .get()!;
  if (allowed.n !== unique.length) throw new NotFoundError();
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
  const allowed = db()
    .select({ n: count() })
    .from(outgoingEmails)
    .innerJoin(liveLeads, eq(liveLeads.id, outgoingEmails.lead_id))
    .where(and(inArray(outgoingEmails.id, unique), eq(liveLeads.assigned_user_id, scope)))
    .get()!;
  if (allowed.n !== unique.length) throw new NotFoundError('Email not found');
}

export function assertSequenceAccess(id: number): void {
  const scope = salesScope();
  if (scope === null) return;
  const allowed = db()
    .select({ n: count() })
    .from(emailSequences)
    .innerJoin(liveLeads, eq(liveLeads.id, emailSequences.lead_id))
    .where(and(eq(emailSequences.id, id), eq(liveLeads.assigned_user_id, scope)))
    .get()!;
  if (allowed.n !== 1) throw new NotFoundError('Emails not found');
}

/** Duplicate of another account's client: neither its number nor its name */
export const FOLLOWED_BY_TEAM = 'Already followed by the team';

export type ParamGuard = (req: Request, res: Response, next: NextFunction, value: string) => void;

/**
 * `router.param('id', …)`: access is checked on the identifier the route will read, once decoded by Express. Checking
 * the raw address let “/leads/%31” or “/leads/1.0” through.
 */
export const leadParamGuard: ParamGuard = (_req, _res, next, value) => {
  assertLeadAccess(parseId(value));
  next();
};
