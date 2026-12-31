/**
 * Appels à Claude avec sortie structurée (schéma zod), budget mensuel et suivi du coût de chaque appel.
 * Le prompt système, stable, est mis en cache (cache_control) : les appels suivants le paient au dixième du prix.
 */
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';

import { assertBudgetAvailable, recordUsage } from './budget/index.js';
import { apiKey } from './secrets/index.js';

let client: { key: string; anthropic: Anthropic } | null = null;

export function anthropic(): Anthropic {
  const key = apiKey('ANTHROPIC_API_KEY');
  // Jamais d'autres identifiants trouvés sur le serveur : chacun paie avec sa clé
  if (!key)
    throw new ClaudeError('Il manque ta clé Claude : ajoute-la dans Réglages, Modèles et budget.');
  if (client?.key !== key) client = { key, anthropic: new Anthropic({ apiKey: key }) };
  return client.anthropic;
}

export class ClaudeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ClaudeError';
  }
}

export interface StructuredCall<S extends z.ZodType> {
  model: string;
  system: string;
  user: string;
  schema: S;
  leadId: number | null;
  /** Recherche de prospects concernée : le coût s'ajoute à celui de la recherche */
  searchId?: number | null;
  purpose: string;
  maxTokens?: number;
}

/** Erreur du SDK → message français (les autres erreurs passent telles quelles) */
export function toClaudeError(error: unknown): unknown {
  if (error instanceof Anthropic.AuthenticationError)
    return new ClaudeError('Clé Claude refusée : change-la dans Réglages, Modèles et budget.');
  if (error instanceof Anthropic.RateLimitError)
    return new ClaudeError('Limite de débit Claude atteinte : réessaie dans une minute.');
  if (error instanceof Anthropic.APIError)
    return new ClaudeError(`Erreur de l'API Claude (${error.status ?? '?'}) : ${error.message}`);
  // Réponse coupée en plein JSON (souvent max_tokens trop bas pour la réflexion du modèle)
  if (
    error instanceof Anthropic.AnthropicError &&
    error.message.includes('Failed to parse structured output')
  )
    return new ClaudeError(
      'Réponse de Claude coupée avant la fin : réessaie, ou signale-le si ça se répète.',
    );
  if (error instanceof Anthropic.AnthropicError) {
    return new ClaudeError(`Appel à Claude impossible : ${error.message}`);
  }
  return error;
}

export async function structuredCall<S extends z.ZodType>(
  call: StructuredCall<S>,
): Promise<{ data: z.infer<S>; costUsd: number }> {
  assertBudgetAvailable();
  let response;
  try {
    response = await anthropic().messages.parse({
      model: call.model,
      max_tokens: call.maxTokens ?? 16_000,
      system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: call.user }],
      output_config: { format: zodOutputFormat(call.schema) },
    });
  } catch (error) {
    throw toClaudeError(error);
  }

  const usage = response.usage;
  const costUsd = recordUsage({
    leadId: call.leadId,
    searchId: call.searchId ?? null,
    purpose: call.purpose,
    model: call.model,
    usage: {
      inputTokens: usage.input_tokens,
      outputTokens: usage.output_tokens,
      cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
      cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    },
  });

  if (response.stop_reason === 'refusal')
    throw new ClaudeError('Claude a refusé de traiter ce contenu.');
  if (response.stop_reason === 'max_tokens')
    throw new ClaudeError('Réponse de Claude tronquée (max_tokens atteint).');
  const parsed = call.schema.safeParse(response.parsed_output);
  if (!parsed.success)
    throw new ClaudeError('Réponse de Claude illisible (ne respecte pas le schéma attendu).');
  return { data: parsed.data as z.infer<S>, costUsd };
}
