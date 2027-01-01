/**
 * Call to Claude with web search and page reading (Anthropic server tools), ended by a “submit_*” tool whose input is
 * the structured result. We don't use output_config.format: the result goes through a strict tool, called once when
 * Claude has finished searching.
 *
 * - pause_turn: the response is sent back as is and the API picks up where it left off (the container is kept).
 * - Each request is recorded in claude_usage (tokens + web searches), attached to the search.
 * - beforeRequest() is called before each request: it throws when a cap is reached.
 * - The URLs actually seen (search results, pages read, citations) are returned to filter sources.
 */
import type Anthropic from '@anthropic-ai/sdk';

import { recordUsage } from '../budget/index.js';
import { anthropic, ClaudeError, toClaudeError } from '../claude.js';
import {
  collectFetchedUrls,
  collectSearchQueries,
  collectUrls,
  type SearchQueryResult,
} from './web-content.js';

export interface WebAgentCall<T> {
  model: string;
  system: string;
  user: string;
  effort: 'low' | 'medium' | 'high';
  webSearch: { maxUses: number; country?: string | null };
  webFetch: { maxUses: number; maxContentTokens: number };
  submitTool: { name: string; description: string; inputSchema: Anthropic.Tool.InputSchema };
  /** Validates the tool's input (zod); throws if it is unreadable */
  parse: (input: unknown) => T;
  /** Lead search concerned; null for a call outside a search */
  searchId: number | null;
  purpose: string;
  beforeRequest: () => void;
  /** Maximum requests (including resumptions after pause_turn) */
  maxRequests?: number;
}

export interface WebAgentResult<T> {
  data: T;
  seenUrls: string[];
  /** Web search queries run, with their results */
  queries: SearchQueryResult[];
  /** Pages read in full (web_fetch) */
  fetchedUrls: string[];
  costUsd: number;
}

export async function webAgentCall<T>(call: WebAgentCall<T>): Promise<WebAgentResult<T>> {
  const tools: Anthropic.ToolUnion[] = [
    {
      type: 'web_search_20260318',
      name: 'web_search',
      max_uses: call.webSearch.maxUses,
      ...(call.webSearch.country
        ? { user_location: { type: 'approximate' as const, country: call.webSearch.country } }
        : {}),
    },
    {
      type: 'web_fetch_20260318',
      name: 'web_fetch',
      max_uses: call.webFetch.maxUses,
      max_content_tokens: call.webFetch.maxContentTokens,
    },
    {
      name: call.submitTool.name,
      description: call.submitTool.description,
      input_schema: call.submitTool.inputSchema,
      strict: true,
    },
  ];
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: call.user }];
  const seenUrls: string[] = [];
  const allContent: Anthropic.ContentBlock[] = [];
  let costUsd = 0;
  let container: string | undefined;
  let nudged = false;
  const maxRequests = call.maxRequests ?? 6;

  for (let request = 0; request < maxRequests; request += 1) {
    call.beforeRequest();
    let response: Anthropic.Message;
    try {
      response = await anthropic()
        .messages.stream({
          model: call.model,
          max_tokens: 32_000,
          // Stable system prompt cached; automatic caching also covers the history on resumptions
          system: [{ type: 'text', text: call.system, cache_control: { type: 'ephemeral' } }],
          cache_control: { type: 'ephemeral' },
          output_config: { effort: call.effort },
          tools,
          messages,
          ...(container ? { container } : {}),
        })
        .finalMessage();
    } catch (error) {
      throw toClaudeError(error);
    }

    const usage = response.usage;
    costUsd += recordUsage({
      leadId: null,
      searchId: call.searchId,
      purpose: call.purpose,
      model: call.model,
      usage: {
        inputTokens: usage.input_tokens,
        outputTokens: usage.output_tokens,
        cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
        cacheReadTokens: usage.cache_read_input_tokens ?? 0,
        webSearchRequests: usage.server_tool_use?.web_search_requests ?? 0,
      },
    });
    seenUrls.push(...collectUrls(response.content));
    allContent.push(...response.content);
    if (response.container?.id) container = response.container.id;

    const submit = response.content.find(
      (block): block is Anthropic.ToolUseBlock =>
        block.type === 'tool_use' && block.name === call.submitTool.name,
    );
    if (submit) {
      let data: T;
      try {
        data = call.parse(submit.input);
      } catch {
        throw new ClaudeError('Réponse de Claude illisible (ne respecte pas le schéma attendu).');
      }
      return {
        data,
        seenUrls,
        queries: collectSearchQueries(allContent),
        fetchedUrls: collectFetchedUrls(allContent),
        costUsd,
      };
    }

    switch (response.stop_reason) {
      case 'pause_turn':
        // Resumption: the response goes back as is, with no user message
        messages.push({
          role: 'assistant',
          content: response.content as Anthropic.ContentBlockParam[],
        });
        continue;
      case 'refusal':
        throw new ClaudeError('Claude a refusé de traiter cette demande.');
      case 'max_tokens':
        throw new ClaudeError('Réponse de Claude tronquée (max_tokens atteint).');
      default:
        if (nudged)
          throw new ClaudeError(`Claude n'a pas rendu de résultat (${call.submitTool.name}).`);
        nudged = true;
        messages.push(
          { role: 'assistant', content: response.content as Anthropic.ContentBlockParam[] },
          {
            role: 'user',
            content: `Appelle maintenant l'outil ${call.submitTool.name} avec ce que tu as trouvé (liste vide si rien), sans nouvelle recherche.`,
          },
        );
    }
  }
  throw new ClaudeError(
    `Claude n'a pas terminé en ${maxRequests} requêtes (${call.submitTool.name}).`,
  );
}
