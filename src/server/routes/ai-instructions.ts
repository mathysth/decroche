/**
 * Instructions de l'IA : la liste des prompts système avec tes consignes, et leur modification.
 */
import { Router } from 'express';
import { z } from 'zod';

import { AI_EXTRA_MAX, AI_OVERRIDE_MAX } from '../../shared/ai-instructions.js';
import type { BusinessProfileResponse } from '../../shared/business-profile.js';
import { activeModules } from '../modules/registry.js';
import {
  BusinessProfileSchema,
  businessProfile,
  saveBusinessProfile,
} from '../services/ai-instructions/business.js';
import {
  aiInstructionsResponse,
  instructionIds,
  saveInstruction,
} from '../services/ai-instructions/index.js';
import { BadRequestError, parseBody } from './http.js';

export const aiInstructionsRouter = Router();

aiInstructionsRouter.get('/', (_req, res) => {
  res.json(aiInstructionsResponse());
});

const business = (): BusinessProfileResponse => ({
  profile: businessProfile(),
  writtenBy: activeModules()
    .filter((module) => module.ai?.prompts)
    .map(({ manifest: { id, name } }) => ({ id, name })),
});

/** « Mon activité » : ce que tu vends et à qui, ajouté aux textes neutres */
aiInstructionsRouter.get('/business', (_req, res) => {
  res.json(business());
});
aiInstructionsRouter.put('/business', (req, res) => {
  saveBusinessProfile(parseBody(BusinessProfileSchema, req.body));
  res.json(business());
});

/** Corps : tes consignes et le texte de base remplacé ; null ou vide = aucun */
const UpdateSchema = z.object({
  extra: z.string().max(AI_EXTRA_MAX, `${AI_EXTRA_MAX} caractères au plus`).nullable(),
  override: z.string().max(AI_OVERRIDE_MAX, `${AI_OVERRIDE_MAX} caractères au plus`).nullable(),
});

aiInstructionsRouter.put('/:id', (req, res) => {
  const id = req.params.id;
  if (!instructionIds().includes(id)) throw new BadRequestError('Prompt inconnu');
  const body = parseBody(UpdateSchema, req.body);
  saveInstruction(id, body);
  res.json(aiInstructionsResponse());
});
