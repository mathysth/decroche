import { Router } from 'express';
import { z } from 'zod';

import { DNC_KINDS } from '../../shared/types.js';
import { addDnc, listDnc, removeDnc } from '../db/dnc.js';
import { normalizeDncValue } from '../lib/matching.js';
import { BadRequestError, idParam, parseBody } from './http.js';

export const dncRouter = Router();

dncRouter.get('/', (_req, res) => {
  res.json(listDnc());
});

dncRouter.post('/', (req, res) => {
  const body = parseBody(
    z.object({
      kind: z.enum(DNC_KINDS),
      value: z.string().min(1).max(300),
      reason: z.string().max(300).nullable().optional(),
    }),
    req.body,
  );
  const value = normalizeDncValue(body.kind, body.value);
  if (!value) throw new BadRequestError(`Value can’t be read for this type: ${body.value}`);
  addDnc(body.kind, value, body.reason?.trim() || null);
  res.json(listDnc());
});

dncRouter.delete('/:id', (req, res) => {
  removeDnc(idParam(req));
  res.json(listDnc());
});
