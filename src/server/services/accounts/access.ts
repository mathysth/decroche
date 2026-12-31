/**
 * Droits d'un compte, vérifiés côté serveur dans chaque route :
 *
 * - admin : tout ;
 * - commercial : seulement les prospects qui lui sont attribués (fiche, appels, textes, modules, file
 *   « À envoyer »). Un prospect d'un autre compte répond 404, comme s'il n'existait pas. Un module garde de la même façon
 *   ce qui lui appartient (`salesScope`).
 */
import type { NextFunction, Request, Response } from 'express';

import { db } from '../../db/index.js';
import { isLiveLead, NotFoundError } from '../../db/leads.js';
import { ForbiddenError, parseId, UnauthorizedError } from '../../routes/http.js';
import { currentUser, salesScope } from './context.js';

/** Middleware : réservé aux administrateurs */
export function requireAdmin(_req: Request, _res: Response, next: NextFunction): void {
  const user = currentUser();
  if (!user) throw new UnauthorizedError();
  if (user.role !== 'admin') throw new ForbiddenError();
  next();
}

/** Middleware : réservé aux administrateurs pour toute méthode autre que GET / HEAD */
export function adminForWrites(req: Request, res: Response, next: NextFunction): void {
  if (req.method === 'GET' || req.method === 'HEAD') {
    next();
    return;
  }
  requireAdmin(req, res, next);
}

/** Combien de ces lignes sont à ce compte ; `$IDS` : leurs identifiants */
export function scopedCount(sql: string, ids: readonly number[], scope: number): number {
  if (ids.length === 0) return 0;
  return (
    db()
      .prepare(sql.replace('$IDS', ids.map(() => '?').join(', ')))
      .get(...ids, scope) as { n: number }
  ).n;
}

/** Prospects accessibles au compte en cours ; sinon 404 */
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

/** Un client supprimé répond 404 à tout le monde, admin compris : il se récupère dans « Clients supprimés » */
export function assertLeadAccess(id: number): void {
  if (!isLiveLead(id)) throw new NotFoundError();
  assertLeadsAccess([id]);
}

/** E-mails de la file « À envoyer » : ceux des prospects accessibles */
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

/** Doublon d'un client d'un autre compte : ni son numéro ni son nom */
export const FOLLOWED_BY_TEAM = 'Déjà suivi par l’équipe';

export type ParamGuard = (req: Request, res: Response, next: NextFunction, value: string) => void;

/**
 * `router.param('id', …)` : l'accès est vérifié sur l'identifiant que la route va lire, une fois décodé par Express.
 * Vérifier l'adresse brute laissait passer « /leads/%31 » ou « /leads/1.0 ».
 */
export const leadParamGuard: ParamGuard = (_req, _res, next, value) => {
  assertLeadAccess(parseId(value));
  next();
};
