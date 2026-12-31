/**
 * Point d'entrée des appels aux modèles : même interface pour Claude et OpenAI, le fournisseur choisi par
 * tâche décide de l'implémentation. Le chemin Claude est inchangé (services/claude.ts, ai/web-agent.ts).
 */
import type { z } from 'zod';

import type { AiProvider } from '../../../shared/types.js';
import { structuredCall as structuredCallClaude, type StructuredCall } from '../claude.js';
import {
  webAgentCall as webAgentCallClaude,
  type WebAgentCall,
  type WebAgentResult,
} from './web-agent.js';
import { structuredCallOpenAi, webAgentCallOpenAi } from './openai.js';

export type { StructuredCall, WebAgentCall, WebAgentResult };
export { modelFor } from './settings.js';

/** Une sortie structurée (schéma zod) ; Claude quand provider est absent */
export function structuredCall<S extends z.ZodType>(
  call: StructuredCall<S> & { provider?: AiProvider },
): Promise<{ data: z.infer<S>; costUsd: number }> {
  return call.provider === 'openai' ? structuredCallOpenAi(call) : structuredCallClaude(call);
}

/** Boucle avec la recherche web, terminée par l'outil submit_* ; Claude quand provider est absent */
export function webAgentCall<T>(
  call: WebAgentCall<T> & { provider?: AiProvider },
): Promise<WebAgentResult<T>> {
  return call.provider === 'openai' ? webAgentCallOpenAi(call) : webAgentCallClaude(call);
}
