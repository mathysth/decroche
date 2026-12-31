/** L'IA, pour un module : un texte, ou une réponse à la forme imposée. Prise sur le budget du mois. */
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
  .describe('lui dire aussi ce que vend l’équipe, d’après ses réglages');

/** Le métier de l'équipe après les consignes du module */
export const withBusiness = (system: string, business: boolean): string =>
  [system, business && businessBlock(businessProfile(), 'fr')].filter(Boolean).join('\n\n');

/** Le schéma JSON d'un module, vérifié : il décrit un objet */
export function objectSchema(schema: Record<string, unknown>, method: string): z.ZodObject {
  let shape: z.ZodType;
  try {
    shape = z.fromJSONSchema(schema);
  } catch {
    throw new AppError(`core.${method} : ce schéma JSON n’est pas utilisable.`);
  }
  if (!(shape instanceof z.ZodObject))
    throw new AppError(`core.${method} : le schéma doit décrire un objet (type: "object").`);
  return shape;
}

export const ai: CoreMethod[] = [
  defineMethod({
    name: 'ai.write',
    about:
      'Demande un texte à l’IA. Chaque appel est pris sur le budget IA du mois : jamais sans un clic.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(60_000),
      system: z.string().max(10_000).optional().describe('son rôle, ses règles'),
      business: Business,
      clientId: Id.optional().describe('le client dont il s’agit, pour le suivi des coûts'),
    }),
    returns: '{ text: string }',
    run: async ({ prompt, system, business, clientId }, { moduleId }) => {
      if (clientId) assertLeadAccess(clientId);
      const { data } = await structuredCall({
        ...modelFor('writing'),
        schema: z.object({ text: z.string() }),
        system: withBusiness(
          system ?? 'Réponds dans la langue de la demande, sans préambule.',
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
      'Demande à l’IA une réponse à la forme imposée par un schéma JSON (type object). Même budget que ai.write.',
    permission: 'ai',
    input: z.object({
      prompt: z.string().trim().min(1).max(60_000),
      system: z.string().max(10_000).optional(),
      business: Business,
      light: z
        .boolean()
        .default(false)
        .describe('avec le modèle le plus économique : trier, ou résumer en une phrase'),
      schema: z
        .record(z.string(), z.unknown())
        .describe('{ type: "object", properties: { … }, required: [ … ] }'),
      clientId: Id.optional(),
    }),
    returns: 'any /* un objet conforme au schéma */',
    run: async ({ prompt, system, business, light, schema, clientId }, { moduleId }) => {
      if (clientId) assertLeadAccess(clientId);
      const { data } = await structuredCall({
        ...modelFor(light ? 'extraction' : 'writing'),
        schema: objectSchema(schema, 'ai.extract'),
        system: withBusiness(
          system ?? 'Remplis la réponse demandée, dans la langue de la demande.',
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
