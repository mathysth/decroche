/**
 * Entry point for model calls: same interface for Claude and OpenAI, the provider chosen per task decides the
 * implementation. The Claude path is unchanged (services/claude.ts, ai/web-agent.ts).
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

/** A structured output (zod schema); Claude when provider is absent */
export function structuredCall<S extends z.ZodType>(
  call: StructuredCall<S> & { provider?: AiProvider },
): Promise<{ data: z.infer<S>; costUsd: number }> {
  return call.provider === 'openai' ? structuredCallOpenAi(call) : structuredCallClaude(call);
}

/** Loop with web search, ended by the submit_* tool; Claude when provider is absent */
export function webAgentCall<T>(
  call: WebAgentCall<T> & { provider?: AiProvider },
): Promise<WebAgentResult<T>> {
  return call.provider === 'openai' ? webAgentCallOpenAi(call) : webAgentCallClaude(call);
}
