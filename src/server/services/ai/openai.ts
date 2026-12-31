/**
 * Appels à l'API OpenAI, avec le SDK officiel et l'API Responses :
 * - structuredCallOpenAi : une sortie structurée (text.format json_schema strict), comme structuredCall pour Claude ;
 * - webAgentCallOpenAi : l'outil intégré web_search, terminé par un outil fonction strict « submit_* » dont les
 *   arguments sont le résultat, comme webAgentCall pour Claude. Pas d'équivalent de web_fetch : la recherche web
 *   d'OpenAI ouvre elle-même les pages (actions open_page / find_in_page), comptées comme pages lues.
 * Chaque réponse est enregistrée dans claude_usage avec provider = 'openai' (coût en dollars, budget commun).
 */
import OpenAI from 'openai';
import type {
  FunctionTool,
  Response,
  ResponseCreateParamsNonStreaming,
  ResponseInput,
  Tool,
  WebSearchTool,
} from 'openai/resources/responses/responses';
import { z } from 'zod';

import { assertBudgetAvailable, recordUsage } from '../budget/index.js';
import type { StructuredCall } from '../claude.js';
import { apiKey } from '../secrets/index.js';
import type { WebAgentCall, WebAgentResult } from './web-agent.js';
import {
  collectOpenAiProvenance,
  countWebSearchCalls,
  openaiTokenUsage,
  supportsReasoningEffort,
  toStrictJsonSchema,
  type OpenAiOutputItemLike,
} from './openai-logic.js';

let client: { key: string; openai: OpenAI } | null = null;

export class OpenAiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenAiError';
  }
}

export function openai(): OpenAI {
  const key = apiKey('OPENAI_API_KEY');
  if (!key)
    throw new OpenAiError('Il manque ta clé OpenAI : ajoute-la dans Réglages, Modèles et budget.');
  if (client?.key !== key) client = { key, openai: new OpenAI({ apiKey: key }) };
  return client.openai;
}

/** Erreur du SDK → message français (les autres erreurs passent telles quelles) */
export function toOpenAiError(error: unknown): unknown {
  if (error instanceof OpenAI.AuthenticationError)
    return new OpenAiError('Clé OpenAI refusée : change-la dans Réglages, Modèles et budget.');
  if (error instanceof OpenAI.RateLimitError)
    return new OpenAiError(
      'Limite de débit ou crédit OpenAI atteint : réessaie dans une minute ou vérifie ton crédit.',
    );
  if (error instanceof OpenAI.APIError)
    return new OpenAiError(`Erreur de l'API OpenAI (${error.status ?? '?'}) : ${error.message}`);
  if (error instanceof OpenAI.OpenAIError)
    return new OpenAiError(`Appel à OpenAI impossible : ${error.message}`);
  return error;
}

/** Clé de cache commune à l'outil : sert au suivi du cache chez OpenAI (le cache est automatique) */
const PROMPT_CACHE_KEY = 'decroche';

function outputItems(response: Response): OpenAiOutputItemLike[] {
  return response.output as unknown as OpenAiOutputItemLike[];
}

function refused(response: Response): boolean {
  return response.output.some(
    (item) =>
      item.type === 'message' &&
      item.content.some((part) => (part as { type: string }).type === 'refusal'),
  );
}

function truncated(response: Response): boolean {
  return (
    response.status === 'incomplete' && response.incomplete_details?.reason === 'max_output_tokens'
  );
}

async function create(params: ResponseCreateParamsNonStreaming): Promise<Response> {
  try {
    return await openai().responses.create(params);
  } catch (error) {
    throw toOpenAiError(error);
  }
}

export async function structuredCallOpenAi<S extends z.ZodType>(
  call: StructuredCall<S>,
): Promise<{ data: z.infer<S>; costUsd: number }> {
  assertBudgetAvailable();
  const schema = toStrictJsonSchema(z.toJSONSchema(call.schema, { unrepresentable: 'any' }));
  const response = await create({
    model: call.model,
    instructions: call.system,
    input: call.user,
    max_output_tokens: call.maxTokens ?? 16_000,
    text: { format: { type: 'json_schema', name: 'result', strict: true, schema } },
    prompt_cache_key: PROMPT_CACHE_KEY,
    store: false,
  });

  const costUsd = recordUsage({
    leadId: call.leadId,
    searchId: call.searchId ?? null,
    purpose: call.purpose,
    model: call.model,
    provider: 'openai',
    usage: openaiTokenUsage(response.usage, countWebSearchCalls(outputItems(response))),
  });

  if (refused(response)) throw new OpenAiError('OpenAI a refusé de traiter ce contenu.');
  if (truncated(response))
    throw new OpenAiError('Réponse d’OpenAI tronquée (max_output_tokens atteint).');
  let json: unknown;
  try {
    json = JSON.parse(response.output_text);
  } catch {
    throw new OpenAiError('Réponse d’OpenAI illisible (JSON invalide).');
  }
  const parsed = call.schema.safeParse(json);
  if (!parsed.success)
    throw new OpenAiError('Réponse d’OpenAI illisible (ne respecte pas le schéma attendu).');
  return { data: parsed.data as z.infer<S>, costUsd };
}

/**
 * Seule adaptation des prompts communs : ils parlent de « fetch » une page, outil propre à Claude ;
 * chez OpenAI, la recherche web ouvre elle-même les pages.
 */
const OPENAI_AGENT_NOTE = `

## Tools

- The web_search tool both searches the web and opens pages: to fetch or read a page (a business website, a directory), open its URL with web_search. Pages you opened count as pages you read.`;

export async function webAgentCallOpenAi<T>(call: WebAgentCall<T>): Promise<WebAgentResult<T>> {
  const webSearch: WebSearchTool = {
    type: 'web_search',
    search_context_size: 'medium',
    ...(call.webSearch.country
      ? { user_location: { type: 'approximate', country: call.webSearch.country } }
      : {}),
  };
  const submit: FunctionTool = {
    type: 'function',
    name: call.submitTool.name,
    description: call.submitTool.description,
    parameters: toStrictJsonSchema(call.submitTool.inputSchema),
    strict: true,
  };
  const tools: Tool[] = [webSearch, submit];
  // Pas de max_uses par outil chez OpenAI : max_tool_calls plafonne les appels aux outils intégrés de la réponse
  const maxToolCalls = call.webSearch.maxUses + call.webFetch.maxUses;
  const seenUrls: string[] = [];
  const queries: WebAgentResult<T>['queries'] = [];
  const fetchedUrls: string[] = [];
  let costUsd = 0;
  let input: ResponseInput = [{ role: 'user', content: call.user }];
  let previousResponseId: string | undefined;
  let nudged = false;
  const maxRequests = call.maxRequests ?? 6;

  for (let request = 0; request < maxRequests; request += 1) {
    call.beforeRequest();
    const response = await create({
      model: call.model,
      // Les instructions ne suivent pas previous_response_id : on les renvoie à chaque requête
      instructions: `${call.system}${OPENAI_AGENT_NOTE}`,
      input,
      tools,
      // Relance : l'outil submit est imposé, plus de recherche
      tool_choice: nudged ? { type: 'function', name: call.submitTool.name } : 'auto',
      parallel_tool_calls: false,
      max_tool_calls: maxToolCalls,
      include: ['web_search_call.action.sources'],
      max_output_tokens: 32_000,
      ...(supportsReasoningEffort(call.model) ? { reasoning: { effort: call.effort } } : {}),
      prompt_cache_key: PROMPT_CACHE_KEY,
      // Conservée chez OpenAI (30 jours) pour reprendre avec previous_response_id
      store: true,
      ...(previousResponseId ? { previous_response_id: previousResponseId } : {}),
    });

    const items = outputItems(response);
    costUsd += recordUsage({
      leadId: null,
      searchId: call.searchId,
      purpose: call.purpose,
      model: call.model,
      provider: 'openai',
      usage: openaiTokenUsage(response.usage, countWebSearchCalls(items)),
    });
    const provenance = collectOpenAiProvenance(items);
    seenUrls.push(...provenance.seenUrls);
    queries.push(...provenance.queries);
    fetchedUrls.push(...provenance.fetchedUrls);

    const submitted = response.output.find(
      (item) => item.type === 'function_call' && item.name === call.submitTool.name,
    );
    if (submitted && submitted.type === 'function_call') {
      let data: T;
      try {
        data = call.parse(JSON.parse(submitted.arguments));
      } catch {
        throw new OpenAiError('Réponse d’OpenAI illisible (ne respecte pas le schéma attendu).');
      }
      return { data, seenUrls, queries, fetchedUrls: [...new Set(fetchedUrls)], costUsd };
    }

    if (refused(response)) throw new OpenAiError('OpenAI a refusé de traiter cette demande.');
    if (truncated(response))
      throw new OpenAiError('Réponse d’OpenAI tronquée (max_output_tokens atteint).');
    if (nudged)
      throw new OpenAiError(`OpenAI n'a pas rendu de résultat (${call.submitTool.name}).`);
    nudged = true;
    previousResponseId = response.id;
    input = [
      {
        role: 'user',
        content: `Appelle maintenant l'outil ${call.submitTool.name} avec ce que tu as trouvé (liste vide si rien), sans nouvelle recherche.`,
      },
    ];
  }
  throw new OpenAiError(
    `OpenAI n'a pas terminé en ${maxRequests} requêtes (${call.submitTool.name}).`,
  );
}
