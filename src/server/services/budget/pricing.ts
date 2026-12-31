/**
 * Prix de l'API Claude (tarifs publics Anthropic, en dollars par million de jetons, relevés le 19/12/2026) et de l'API
 * OpenAI, et calcul du coût d'un appel. Fonctions pures, testées dans pricing.spec.ts.
 */
import type { AiProvider } from '../../../shared/types.js';

export interface ModelPrices {
  input: number;
  output: number;
  /** Écriture dans le cache (5 min) : 1,25 × l'entrée */
  cacheWrite: number;
  cacheRead: number;
  /** Au-delà de ce nombre de jetons d'entrée, prix multipliés (Claude Haiku 5.5 : × 5 au-delà de 100 000) */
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

/** Modèle inconnu : on compte au prix le plus élevé de la table, pour ne jamais sous-estimer le budget */
export const FALLBACK_PRICES: ModelPrices = MODEL_PRICES['claude-opus-5-5']!;

/**
 * Prix de l'API OpenAI, relevés le 19/12/2026 sur https://developers.openai.com/api/docs/pricing (niveau
 * standard, invites de 272 000 jetons d'entrée au plus). Écriture dans le cache (30 min, facturée à partir de GPT-5.6) :
 * 1,25 × l'entrée. Au-delà de 272 000 jetons d'entrée, entrée et cache × 2, sortie × 1,5 pour toute la requête.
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
  // Modèles plus anciens encore proposés (pas d'écriture de cache facturée avant GPT-5.6)
  'gpt-5.6-luna': { input: 0.2, output: 1.2, cacheWrite: 0.25, cacheRead: 0.02 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5, cacheWrite: 0.75, cacheRead: 0.075 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25, cacheWrite: 0.2, cacheRead: 0.02 },
};

/** Modèle OpenAI inconnu : compté au prix le plus élevé (GPT-6.3 Astra) */
export const OPENAI_FALLBACK_PRICES: ModelPrices = OPENAI_MODEL_PRICES['gpt-6.3-astra']!;

/** Le modèle a-t-il un prix connu ? (sinon il est compté au prix le plus élevé du fournisseur) */
export function hasKnownPrices(model: string, provider: AiProvider = 'claude'): boolean {
  return provider === 'openai' ? model in OPENAI_MODEL_PRICES : model in MODEL_PRICES;
}

export function pricesFor(model: string, provider: AiProvider = 'claude'): ModelPrices {
  if (provider === 'openai') return OPENAI_MODEL_PRICES[model] ?? OPENAI_FALLBACK_PRICES;
  return MODEL_PRICES[model] ?? FALLBACK_PRICES;
}

/** Recherche web de Claude : 10 $ les 1 000 recherches, en plus des jetons (web fetch : jetons seulement) */
export const WEB_SEARCH_USD_PER_SEARCH = 10 / 1000;

/**
 * Recherche web d'OpenAI (outil web_search) : 10 $ les 1 000 appels, le contenu des recherches étant facturé en jetons
 * d'entrée au prix du modèle (déjà compris dans usage.input_tokens).
 */
export const OPENAI_WEB_SEARCH_USD_PER_CALL = 10 / 1000;

export function webSearchUsd(provider: AiProvider = 'claude'): number {
  return provider === 'openai' ? OPENAI_WEB_SEARCH_USD_PER_CALL : WEB_SEARCH_USD_PER_SEARCH;
}

export interface TokenUsage {
  /** Jetons d'entrée hors cache */
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  /** Recherches web facturées pendant l'appel (usage.server_tool_use.web_search_requests) */
  webSearchRequests?: number;
}

/** Coût d'un appel en dollars (recherches web comprises) ; Claude par défaut */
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

/** Premier jour du mois (UTC) d'une date, au format ISO : début de la période du budget */
export function monthStart(date: Date): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

/** « 2026-12 » */
export function monthKey(date: Date): string {
  return monthStart(date).slice(0, 7);
}

/** État du budget du mois, en dollars */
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
