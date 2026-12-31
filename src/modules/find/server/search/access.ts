/** Un commercial ne voit que ses propres recherches ; celles des autres répondent 404 */
import {
  db,
  NotFoundError,
  type ParamGuard,
  parseId,
  salesScope,
  scopedCount,
} from '../../../../sdk/server.js';

/** Recherche accessible : un commercial ne voit que les siennes */
export function assertSearchAccess(id: number): void {
  const scope = salesScope();
  if (scope === null) return;
  const row = db().prepare('SELECT user_id FROM discovery_searches WHERE id = ?').get(id) as
    { user_id: number | null } | undefined;
  if (!row || row.user_id !== scope) throw new NotFoundError('Recherche introuvable');
}

/** Candidats de recherches accessibles */
export function assertItemsAccess(ids: readonly number[]): void {
  const scope = salesScope();
  if (scope === null) return;
  const unique = [...new Set(ids)];
  const allowed = scopedCount(
    `SELECT COUNT(*) AS n FROM discovery_items JOIN discovery_searches ON discovery_searches.id = discovery_items.search_id
     WHERE discovery_items.id IN ($IDS) AND discovery_searches.user_id = ?`,
    unique,
    scope,
  );
  if (allowed !== unique.length) throw new NotFoundError('Candidat introuvable');
}

/**
 * Ce que le propriétaire d'une recherche a le droit d'apprendre d'un doublon : tout pour un admin, sinon ses propres
 * clients et recherches. C'est lui qui compte, pas le compte en cours : la raison est enregistrée, il la relira.
 */
export function duplicateVisibility(searchId: number): {
  lead: (id: number) => boolean;
  search: (id: number) => boolean;
} {
  const owner = db()
    .prepare(
      `SELECT users.id FROM discovery_searches JOIN users ON users.id = discovery_searches.user_id
       WHERE discovery_searches.id = ? AND users.role != 'admin'`,
    )
    .get(searchId) as { id: number } | undefined;
  if (!owner) return { lead: () => true, search: () => true };
  const idsOf = (sql: string) =>
    new Set((db().prepare(sql).all(owner.id) as { id: number }[]).map((row) => row.id));
  const leads = idsOf('SELECT id FROM live_leads AS leads WHERE assigned_user_id = ?');
  const searches = idsOf('SELECT id FROM discovery_searches WHERE user_id = ?');
  return { lead: (id) => leads.has(id), search: (id) => searches.has(id) };
}

/** `router.param('id', …)` : l'accès est vérifié sur l'identifiant que la route va lire, une fois décodé */
export const searchParamGuard: ParamGuard = (_req, _res, next, value) => {
  assertSearchAccess(parseId(value));
  next();
};
