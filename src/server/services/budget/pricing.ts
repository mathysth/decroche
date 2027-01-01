/**
 * Prices of the Claude API (Anthropic public rates, in dollars per million tokens, collected on 19/12/2026) and of the
 * OpenAI API, and computation of a call's cost. Pure functions, tested in pricing.spec.ts.
 */
import type { AiProvider } from '../../../shared/types.js';

export interface ModelPrices {
  input: number;
  output: number;
  /** Cache write (5 min): 1.25 × input */
  cacheWrite: number;
  cacheRead: number;
  /** Beyond this number of input tokens, prices are multiplied (Claude Haiku 5.5: × 5 beyond 100,000) */
  longContext?: { threshold: number; multiplier: number; outputMultiplier?: number };
}

export const MODEL_PRICES: Readonly<Record<string, ModelPrices>> = {
  'claude-haiku-5-5': {
    input: 0.1,
    output: 0.5,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    longContext: { threshold: 100_000, multiplier: 5 },
  },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  'claude-opus-5-5': { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 },
};

/** Unknown model: counted at the highest price in the table, so the budget is never underestimated */
export const FALLBACK_PRICES: ModelPrices = MODEL_PRICES['claude-opus-5-5']!;

/**
 * OpenAI API prices, collected on 19/12/2026 from https://developers.openai.com/api/docs/pricing (standard tier,
 * prompts of at most 272,000 input tokens). Cache write (30 min, billed from GPT-5.6 on): 1.25 × input. Beyond 272,000
 * input tokens, input and cache × 2, output × 1.5 for the whole request.
 */
const OPENAI_LONG_CONTEXT = { threshold: 272_000, multiplier: 2, outputMultiplier: 1.5 };

export const OPENAI_MODEL_PRICES: Readonly<Record<string, ModelPrices>> = {
  'gpt-6-luna': {
    input: 0.1,
    output: 0.5,
    cacheWrite: 0.125,
    cacheRead: 0.01,
    longContext: OPENAI_LONG_CONTEXT,
  },
  'gpt-6.1-terra': {
    input: 1,
    output: 5,
    cacheWrite: 1.25,
    cacheRead: 0.05,
    longContext: OPENAI_LONG_CONTEXT,
  },
  'gpt-6.2-sol': {
    input: 2,
    output: 10,
    cacheWrite: 2.5,
    cacheRead: 0.1,
    longContext: OPENAI_LONG_CONTEXT,
  },
  'gpt-6.3-astra': {
    input: 8,
    output: 40,
    cacheWrite: 10,
    cacheRead: 0.4,
    longContext: OPENAI_LONG_CONTEXT,
  },
  // Older models still offered (no billed cache write before GPT-5.6)
  'gpt-5.6-luna': { input: 0.2, output: 1.2, cacheWrite: 0.25, cacheRead: 0.02 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5, cacheWrite: 0.75, cacheRead: 0.075 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25, cacheWrite: 0.2, cacheRead: 0.02 },
};

/** Unknown OpenAI model: counted at the highest price (GPT-6.3 Astra) */
export const OPENAI_FALLBACK_PRICES: ModelPrices = OPENAI_MODEL_PRICES['gpt-6.3-astra']!;

/** Does the model have a known price? (otherwise it is counted at the provider's highest price) */
export function hasKnownPrices(model: string, provider: AiProvider = 'claude'): boolean {
  return provider === 'openai' ? model in OPENAI_MODEL_PRICES : model in MODEL_PRICES;
}

export function pricesFor(model: string, provider: AiProvider = 'claude'): ModelPrices {
  if (provider === 'openai') return OPENAI_MODEL_PRICES[model] ?? OPENAI_FALLBACK_PRICES;
  return MODEL_PRICES[model] ?? FALLBACK_PRICES;
}

/** Claude web search: $10 per 1,000 searches, on top of tokens (web fetch: tokens only) */
export const WEB_SEARCH_USD_PER_SEARCH = 10 / 1000;

/**
 * OpenAI web search (web_search tool): $10 per 1,000 calls, search content being billed as input tokens at the model's
 * price (already included in usage.input_tokens).
 */
export const OPENAI_WEB_SEARCH_USD_PER_CALL = 10 / 1000;

export function webSearchUsd(provider: AiProvider = 'claude'): number {
  return provider === 'openai' ? OPENAI_WEB_SEARCH_USD_PER_CALL : WEB_SEARCH_USD_PER_SEARCH;
}

export interface TokenUsage {
  /** Uncached input tokens */
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Web searches billed during the call (usage.server_tool_use.web_search_requests) */
  webSearchRequests?: number;
}

/** Cost of a call in dollars (web searches included); Claude by default */
export function costUsd(model: string, usage: TokenUsage, provider: AiProvider = 'claude'): number {
  const prices = pricesFor(model, provider);
  const totalInput = usage.inputTokens + usage.cacheWriteTokens + usage.cacheReadTokens;
  const long = prices.longContext && totalInput > prices.longContext.threshold;
  const multiplier = long ? prices.longContext!.multiplier : 1;
  const outputMultiplier = long ? (prices.longContext!.outputMultiplier ?? multiplier) : 1;
  const perToken = (pricePerMillion: number) => (pricePerMillion * multiplier) / 1_000_000;
  return (
    usage.inputTokens * perToken(prices.input) +
    usage.cacheWriteTokens * perToken(prices.cacheWrite) +
    usage.cacheReadTokens * perToken(prices.cacheRead) +
    (usage.outputTokens * prices.output * outputMultiplier) / 1_000_000 +
    (usage.webSearchRequests ?? 0) * webSearchUsd(provider)
  );
}

export function costEur(
  model: string,
  usage: TokenUsage,
  usdToEur: number,
  provider: AiProvider = 'claude',
): number {
  return costUsd(model, usage, provider) * usdToEur;
}

/** First day of a date's month (UTC), in ISO format: start of the budget period */
export function monthStart(date: Date): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

/** « 2026-12 » */
export function monthKey(date: Date): string {
  return monthStart(date).slice(0, 7);
}

/** State of the month's budget, in dollars */
export interface BudgetState {
  spentUsd: number;
  budgetUsd: number;
  remainingUsd: number;
  exhausted: boolean;
}

export function budgetState(spentUsd: number, budgetUsd: number): BudgetState {
  const remainingUsd = Math.max(0, budgetUsd - spentUsd);
  return { spentUsd, budgetUsd, remainingUsd, exhausted: spentUsd >= budgetUsd };
}
