/**
 * Settings editable in the interface: monthly Claude budget and default cap for a search (in dollars), display
 * currency, dollar → euro rate, qualification threshold.
 */
import { Router } from 'express';
import { z } from 'zod';

import { saveSettings, settingsResponse } from '../services/settings/index.js';
import { SettingsSchema } from '../services/settings/schema.js';
import { delaysProblem } from '../../shared/follow-up.js';
import { BadRequestError, parseBody } from './http.js';

export const settingsRouter = Router();

settingsRouter.get('/', (_req, res) => {
  res.json(settingsResponse());
});

/** Body: the settings to change; null restores the initial value (.env or default) */
const UpdateSchema = z.object(
  Object.fromEntries(
    Object.entries(SettingsSchema.shape).map(([key, schema]) => [
      key,
      schema.nullable().optional(),
    ]),
  ) as {
    [K in keyof typeof SettingsSchema.shape]: z.ZodOptional<
      z.ZodNullable<(typeof SettingsSchema.shape)[K]>
    >;
  },
);

settingsRouter.put('/', (req, res) => {
  const update = parseBody(UpdateSchema, req.body);
  // Increasing follow-up delays, checked with the values that will remain in place
  const current = settingsResponse();
  const merged = { ...current.values };
  for (const key of ['followUpDays1', 'followUpDays2', 'lastMessageDays'] as const) {
    const value = update[key];
    if (value === null) merged[key] = current.defaults[key];
    else if (value !== undefined) merged[key] = value;
  }
  const problem = delaysProblem(merged);
  if (problem) throw new BadRequestError(problem);
  saveSettings(update);
  res.json(settingsResponse());
});
