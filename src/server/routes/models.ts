/**
 * Fournisseur et modèle de chaque tâche : GET / PUT /api/models, dépenses par fournisseur GET /api/models/usage.
 */
import { Router } from 'express';
import { z } from 'zod';

import { AI_TASKS, type AiTask } from '../../shared/types.js';
import { ModelChoiceSchema } from '../services/ai/model-choice.js';
import {
  modelSettingsResponse,
  providerAvailability,
  saveModelChoices,
} from '../services/ai/settings.js';
import { monthlyUsageByProvider } from '../services/budget/index.js';
import { BadRequestError, parseBody } from './http.js';

export const modelsRouter = Router();

modelsRouter.get('/', (_req, res) => {
  res.json(modelSettingsResponse());
});

/** Corps : les tâches à changer ; null remet la valeur initiale (Claude, modèle du .env) */
const UpdateSchema = z.object(
  Object.fromEntries(AI_TASKS.map((task) => [task, ModelChoiceSchema.nullable().optional()])) as {
    [K in AiTask]: z.ZodOptional<z.ZodNullable<typeof ModelChoiceSchema>>;
  },
);

modelsRouter.put('/', (req, res) => {
  const update = parseBody(UpdateSchema, req.body);
  const available = providerAvailability();
  for (const choice of Object.values(update)) {
    if (choice && !available[choice.provider])
      throw new BadRequestError('OpenAI n’est pas branché : ajoute OPENAI_API_KEY dans le .env.');
  }
  saveModelChoices(update);
  res.json(modelSettingsResponse());
});

modelsRouter.get('/usage', (_req, res) => {
  res.json(monthlyUsageByProvider());
});
