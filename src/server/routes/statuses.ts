/**
 * Statuts des prospects : lecture pour tous les comptes, changements par l'admin (page Statuts).
 * Les vues de chaque compte suivent : un statut ajouté a sa vue, renommé elle est renommée, supprimé elle disparaît.
 */
import { Router } from 'express';
import { z } from 'zod';

import { HEX_COLOR } from '../../shared/statuses.js';
import { transaction } from '../db/index.js';
import {
  createStatus,
  deleteStatus,
  findStatus,
  listStatuses,
  reorderStatuses,
  statusLeadCounts,
  updateStatus,
} from '../db/statuses.js';
import { addStatusView, removeStatusViews, renameStatusViews } from '../db/views.js';
import { requireAdmin } from '../services/accounts/access.js';
import { salesScope } from '../services/accounts/context.js';
import { parseBody } from './http.js';

export const statusesRouter = Router();

const Label = z.string().trim().min(1, 'Donne un nom au statut.').max(40);
const Color = z.string().regex(HEX_COLOR, 'Couleur invalide');

/** Les nombres de prospects couvrent toutes les fiches : seulement pour l'admin (page Statuts) */
function payload() {
  return { statuses: listStatuses(), counts: salesScope() === null ? statusLeadCounts() : {} };
}

statusesRouter.get('/', (_req, res) => {
  res.json(payload());
});

statusesRouter.post('/', requireAdmin, (req, res) => {
  const body = parseBody(
    z.object({
      label: Label,
      color: Color,
      background: Color,
      isDefault: z.boolean().optional(),
    }),
    req.body,
  );
  transaction(() => {
    const status = createStatus(body);
    addStatusView(status.key, status.label);
  });
  res.json(payload());
});

statusesRouter.post('/reorder', requireAdmin, (req, res) => {
  const { keys } = parseBody(z.object({ keys: z.array(z.string().max(40)).max(100) }), req.body);
  reorderStatuses(keys);
  res.json(payload());
});

statusesRouter.patch('/:key', requireAdmin, (req, res) => {
  const key = String(req.params.key);
  const body = parseBody(
    z.object({
      label: Label.optional(),
      color: Color.optional(),
      background: Color.optional(),
      isDefault: z.boolean().optional(),
    }),
    req.body,
  );
  const before = findStatus(key);
  transaction(() => {
    const status = updateStatus(key, body);
    if (before && body.label && body.label !== before.label)
      renameStatusViews(key, before.label, status.label);
  });
  res.json(payload());
});

/** Suppression avec remplaçant (POST : le client n'envoie pas de corps avec DELETE) */
statusesRouter.post('/:key/delete', requireAdmin, (req, res) => {
  const key = String(req.params.key);
  const { replacement } = parseBody(
    z.object({ replacement: z.string().min(1).max(40) }),
    req.body ?? {},
  );
  const status = findStatus(key);
  let moved = 0;
  transaction(() => {
    if (status) removeStatusViews(key, status.label);
    moved = deleteStatus(key, replacement);
  });
  res.json({ ...payload(), moved });
});
