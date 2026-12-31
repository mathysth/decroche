/**
 * Tags des prospects : tout compte en crée depuis une fiche, l'admin les renomme, les recolore et les supprime
 * (Réglages → Tags).
 */
import { Router } from 'express';
import { z } from 'zod';

import { HEX_COLOR } from '../../shared/statuses.js';
import { createTag, deleteTag, listTags, updateTag } from '../db/tags.js';
import { requireAdmin } from '../services/accounts/access.js';
import { salesScope } from '../services/accounts/context.js';
import { parseBody, parseId } from './http.js';

export const tagsRouter = Router();

const Label = z.string().trim().min(1, 'Donne un nom au tag.').max(40);
const Color = z.string().regex(HEX_COLOR, 'Couleur invalide');

function payload() {
  return { tags: listTags(salesScope()) };
}

tagsRouter.get('/', (_req, res) => {
  res.json(payload());
});

tagsRouter.post('/', (req, res) => {
  const body = parseBody(z.object({ label: Label, color: Color, background: Color }), req.body);
  const id = createTag(body);
  res.json({ ...payload(), id });
});

tagsRouter.patch('/:id', requireAdmin, (req, res) => {
  const body = parseBody(
    z.object({ label: Label.optional(), color: Color.optional(), background: Color.optional() }),
    req.body,
  );
  updateTag(parseId(req.params.id), body);
  res.json(payload());
});

tagsRouter.delete('/:id', requireAdmin, (req, res) => {
  deleteTag(parseId(req.params.id));
  res.json(payload());
});
