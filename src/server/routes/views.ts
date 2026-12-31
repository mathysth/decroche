/** Vues enregistrées de la page Prospects : chaque compte ne voit et ne change que les siennes */
import { Router } from 'express';
import { z } from 'zod';

import { ViewFiltersSchema } from '../../shared/views.js';
import { createView, deleteView, listViews, reorderViews, updateView } from '../db/views.js';
import { currentUserId } from '../services/accounts/context.js';
import { BadRequestError, idParam, parseBody } from './http.js';

export const viewsRouter = Router();

export function userId(): number {
  const id = currentUserId();
  if (id === null)
    throw new BadRequestError('Connecte-toi avec un compte pour enregistrer des vues.');
  return id;
}

const Name = z.string().trim().min(1, 'Donne un nom à la vue.').max(60);

viewsRouter.get('/', (_req, res) => {
  res.json(listViews(userId()));
});

viewsRouter.post('/', (req, res) => {
  const body = parseBody(
    z.object({ name: Name, filters: ViewFiltersSchema, isDefault: z.boolean().optional() }),
    req.body,
  );
  const view = createView(userId(), body);
  res.json({ view, views: listViews(userId()) });
});

viewsRouter.patch('/:id', (req, res) => {
  const body = parseBody(
    z.object({
      name: Name.optional(),
      filters: ViewFiltersSchema.optional(),
      isDefault: z.boolean().optional(),
    }),
    req.body,
  );
  updateView(userId(), idParam(req), body);
  res.json(listViews(userId()));
});

viewsRouter.delete('/:id', (req, res) => {
  deleteView(userId(), idParam(req));
  res.json(listViews(userId()));
});

viewsRouter.post('/reorder', (req, res) => {
  const { ids } = parseBody(z.object({ ids: z.array(z.number().int()).max(200) }), req.body);
  reorderViews(userId(), ids);
  res.json(listViews(userId()));
});
