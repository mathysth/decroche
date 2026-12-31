/** Place des onglets, des blocs et du menu : celle de l'équipe, changée par un administrateur, et la sienne */
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import {
  LAYOUT_AREAS,
  LAYOUT_OWNERS,
  type LayoutOwner,
  type Layouts,
} from '../../shared/layout.js';
import { requireAdmin } from '../services/accounts/access.js';
import { currentUserId } from '../services/accounts/context.js';
import {
  LayoutEntriesSchema,
  markSeen,
  readLayout,
  saveLayout,
  saveSpaces,
  SeenSchema,
  SpacesSchema,
} from '../services/layout.js';
import { BadRequestError, parseBody } from './http.js';

export const layoutRouter = Router();

function layouts(): Layouts {
  const id = currentUserId();
  return { team: readLayout(null), mine: id === null ? {} : readLayout(id) };
}

layoutRouter.get('/', (_req, res) => {
  res.json(layouts());
});

/** Sur la valeur décodée, la même que plus bas : une route « /team » à part se contournerait avec « /%74eam » */
const adminUnlessMine: RequestHandler = (req, res, next) =>
  req.params.owner === 'mine' ? next() : requireAdmin(req, res, next);

/** Sans compte, « la mienne » ne doit jamais devenir celle de l'équipe */
function ownerId(owner: LayoutOwner): number | null {
  if (owner === 'team') return null;
  const id = currentUserId();
  if (id === null) throw new BadRequestError('Connecte-toi avec un compte.');
  return id;
}

layoutRouter.put('/seen', (req, res) => {
  const { keys } = parseBody(z.object({ keys: SeenSchema }), req.body);
  markSeen(ownerId('mine')!, keys);
  res.json(layouts());
});

layoutRouter.put('/:owner/spaces', adminUnlessMine, (req, res) => {
  const { owner } = parseBody(z.object({ owner: z.enum(LAYOUT_OWNERS) }), req.params);
  const { spaces } = parseBody(z.object({ spaces: SpacesSchema.nullable() }), req.body);
  saveSpaces(ownerId(owner), spaces);
  res.json(layouts());
});

layoutRouter.put('/:owner/:area', adminUnlessMine, (req, res) => {
  const { owner, area } = parseBody(
    z.object({ owner: z.enum(LAYOUT_OWNERS), area: z.enum(LAYOUT_AREAS) }),
    req.params,
  );
  const { entries } = parseBody(z.object({ entries: LayoutEntriesSchema.nullable() }), req.body);
  saveLayout(ownerId(owner), area, entries);
  res.json(layouts());
});
