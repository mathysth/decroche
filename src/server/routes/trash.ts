/** Clients supprimés, à récupérer (chacun les siens), et journal des gestes sensibles (administrateurs) */
import { Router } from 'express';

import { auditPage } from '../db/audit.js';
import { salesScope } from '../services/accounts/context.js';
import { listTrash, restoreClient } from '../services/leads/trash.js';
import { parseId } from './http.js';

export const trashRouter = Router();
trashRouter.get('/', (_req, res) => {
  res.json(listTrash(salesScope()));
});
trashRouter.post('/:id/restore', (req, res) => {
  const scope = salesScope();
  restoreClient(parseId(req.params.id), scope);
  res.json(listTrash(scope));
});

export const auditRouter = Router();
auditRouter.get('/', (req, res) => {
  res.json(auditPage(req.query.before === undefined ? null : parseId(req.query.before)));
});
