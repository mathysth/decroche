/** AI, for a module: a text, or a response with an enforced shape. Taken from the month's budget. */
import { z } from 'zod';

import { businessBlock } from '../../shared/business-profile.js';
import { AppError } from '../lib/errors.js';
import { assertLeadAccess } from '../services/accounts/access.js';
import { businessProfile } from '../services/ai-instructions/business.js';
import { structuredCall } from '../services/ai/index.js';
import { modelFor } from '../services/ai/settings.js';
import { defineMethod, type CoreMethod } from './method.js';

const Id = z.number().int().positive();
const Business = z
  .boolean()
  .default(false)
  .describe('also tell it what the team sells, from the team’s settings');

/** The team's trade after the module's instructions */
export const withBusiness = (system: string, business: boolean): string =>
  [system, business && businessBlock(businessProfile())].filter(Boolean).join('\n\n');

/** A module's JSON schema, checked: it describes an object */
export function objectSchema(schema: Record<string, unknown>, method: string): z.ZodObject {
  let shape: z.ZodType;
  try {
    shape = z.fromJSONSchema(schema);
  } catch {
    throw new AppError(`core.${method}: this JSON schema can’t be used.`);
  }
  if (!(shape instanceof z.ZodObject))
    throw new AppError(`core.${method}: the schema must describe an object (type: "object").`);
  return shape;
}

export const ai: CoreMethod[] = [
  defineMethod({
    name: 'ai.write',
    about:
      'Ask AI for a text. Every call is taken from the month’s AI budget: never without a click.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(60_000),
      system: z.string().max(10_000).optional().describe('its role, its rules'),
      business: Business,
      clientId: Id.optional().describe('the client it’s about, to keep track of costs'),
    }),
    returns: '{ text: string }',
    run: async ({ prompt, system, business, clientId }, { moduleId }) => {
      if (clientId) assertLeadAccess(clientId);
      const { data } = await structuredCall({
        ...modelFor('writing'),
        schema: z.object({ text: z.string() }),
        system: withBusiness(
          system ?? 'Answer in the language of the request, with no preamble.',
          business,
        ),
        user: prompt,
        leadId: clientId ?? null,
        purpose: `module:${moduleId}`,
      });
      return data;
    },
  }),
  defineMethod({
    name: 'ai.extract',
    about:
      'Ask AI for an answer in the shape set by a JSON schema (type object). Same budget as ai.write.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(60_000),
      system: z.string().max(10_000).optional(),
      business: Business,
      light: z
        .boolean()
        .default(false)
        .describe('with the cheapest model: to sort, or to sum up in one sentence'),
      schema: z
        .record(z.string(), z.unknown())
        .describe('{ type: "object", properties: { … }, required: [ … ] }'),
      clientId: Id.optional(),
    }),
    returns: 'any /* an object that follows the schema */',
    run: async ({ prompt, system, business, light, schema, clientId }, { moduleId }) => {
      if (clientId) assertLeadAccess(clientId);
      const { data } = await structuredCall({
        ...modelFor(light ? 'extraction' : 'writing'),
        schema: objectSchema(schema, 'ai.extract'),
        system: withBusiness(
          system ?? 'Fill in the requested answer, in the language of the request.',
          business,
        ),
        user: prompt,
        leadId: clientId ?? null,
        purpose: `module:${moduleId}`,
      });
      return data;
    },
  }),
];
