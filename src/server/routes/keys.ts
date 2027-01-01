/** API keys (administrators): GET /api/keys, PUT /api/keys/:name { value }, DELETE /api/keys/:name */
import Anthropic from '@anthropic-ai/sdk';
import { Router } from 'express';
import OpenAI from 'openai';
import { z } from 'zod';

import { NotFoundError } from '../lib/errors.js';
import { deleteApiKey, editableKeys, keyStates, saveApiKey } from '../services/secrets/index.js';
import { BadRequestError, parseBody } from './http.js';

export const keysRouter = Router();

/** A single line, without spaces: it is also what goes into an HTTP header */
const KeySchema = z.object({
  value: z
    .string()
    .trim()
    .min(8)
    .max(500)
    .regex(/^[\x21-\x7e]+$/),
});

/** True only if the provider refuses it. Unreachable: we keep the key, the error will show on the first call. */
async function refused(name: string, apiKey: string): Promise<boolean> {
  const options = { apiKey, timeout: 8_000, maxRetries: 0 };
  try {
    if (name === 'ANTHROPIC_API_KEY') await new Anthropic(options).models.list({ limit: 1 });
    if (name === 'OPENAI_API_KEY') await new OpenAI(options).models.list();
    return false;
  } catch (error) {
    return (
      error instanceof Anthropic.AuthenticationError || error instanceof OpenAI.AuthenticationError
    );
  }
}

function known(name: string): string {
  if (!editableKeys().includes(name)) throw new NotFoundError('Clé inconnue.');
  return name;
}

keysRouter.get('/', (_req, res) => {
  res.json(keyStates());
});

keysRouter.put('/:name', async (req, res) => {
  const name = known(req.params.name);
  const { value } = parseBody(KeySchema, req.body);
  if (await refused(name, value))
    throw new BadRequestError('Cette clé est refusée : vérifie que tu l’as copiée en entier.');
  saveApiKey(name, value);
  res.json(keyStates());
});

keysRouter.delete('/:name', (req, res) => {
  deleteApiKey(known(req.params.name));
  res.json(keyStates());
});
