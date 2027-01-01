/** AI instructions: the list of system prompts with your instructions, and editing them. */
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

/** “My business”: what you sell and to whom, added to the neutral texts */
aiInstructionsRouter.get('/business', (_req, res) => {
  res.json(business());
});
aiInstructionsRouter.put('/business', (req, res) => {
  saveBusinessProfile(parseBody(BusinessProfileSchema, req.body));
  res.json(business());
});

/** Body: your instructions and the replaced base text; null or empty = none */
const UpdateSchema = z.object({
  extra: z.string().max(AI_EXTRA_MAX, `At most ${AI_EXTRA_MAX} characters`).nullable(),
  override: z.string().max(AI_OVERRIDE_MAX, `At most ${AI_OVERRIDE_MAX} characters`).nullable(),
});

aiInstructionsRouter.put('/:id', (req, res) => {
  const id = req.params.id;
  if (!instructionIds().includes(id)) throw new BadRequestError('Unknown prompt');
  const body = parseBody(UpdateSchema, req.body);
  saveInstruction(id, body);
  res.json(aiInstructionsResponse());
});
