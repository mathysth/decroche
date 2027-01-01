/**
 * Models offered in the interface: price table of both providers and recommended model per task. The OpenAI identifiers
 * were collected on 19/12/2026 from https://developers.openai.com/api/docs/models; they remain editable in the
 * interface (an unknown model is counted at its provider's highest price).
 */
import type { AiProvider, AiTask, ModelCatalogEntry, ModelChoice } from '../../../shared/types.js';
import { MODEL_PRICES, OPENAI_MODEL_PRICES, type ModelPrices } from '../budget/pricing.js';

const LABELS: Readonly<Record<string, string>> = {
  'claude-haiku-5-5': 'Claude Haiku 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-opus-5-5': 'Claude Opus 5.5',
  'gpt-6-luna': 'GPT-6 Luna (rapide, économique)',
  'gpt-6.1-terra': 'GPT-6.1 Terra (rédaction)',
  'gpt-6.2-sol': 'GPT-6.2 Sol (polyvalent, agents)',
  'gpt-6.3-astra': 'GPT-6.3 Astra (le plus capable)',
  'gpt-5.6-luna': 'GPT-5.6 Luna',
  'gpt-5.4-mini': 'GPT-5.4 mini',
  'gpt-5.4-nano': 'GPT-5.4 nano',
};

function entries(provider: AiProvider, table: Readonly<Record<string, ModelPrices>>) {
  return Object.entries(table).map(([model, prices]): ModelCatalogEntry => ({
    provider,
    model,
    label: LABELS[model] ?? model,
    inputUsd: prices.input,
    cachedInputUsd: prices.cacheRead,
    outputUsd: prices.output,
  }));
}

export function modelCatalog(): ModelCatalogEntry[] {
  return [...entries('claude', MODEL_PRICES), ...entries('openai', OPENAI_MODEL_PRICES)];
}

/**
 * Recommended model per task when OpenAI is chosen: same price range as the default Claude model (Luna ≈ Haiku, Sol ≈
 * Sonnet), Astra for the plan (short call, reasoning), Sol for discovery (Astra would cost 2 × Opus).
 */
export const OPENAI_SUGGESTED: Readonly<Record<AiTask, string>> = {
  extraction: 'gpt-6-luna',
  writing: 'gpt-6.1-terra',
  discoveryPlan: 'gpt-6.3-astra',
  discoverySearch: 'gpt-6.2-sol',
  verification: 'gpt-6.2-sol',
  learning: 'gpt-6.1-terra',
};

/** Initial values, always Claude: models from .env (EXTRACTION_MODEL, WRITING_MODEL, DISCOVERY_*) */
export function claudeDefaults(models: {
  extractionModel: string;
  writingModel: string;
  discoveryModel: string;
  discoveryVerifyModel: string;
}): Record<AiTask, ModelChoice> {
  const claude = (model: string): ModelChoice => ({ provider: 'claude', model });
  return {
    extraction: claude(models.extractionModel),
    writing: claude(models.writingModel),
    discoveryPlan: claude(models.discoveryModel),
    discoverySearch: claude(models.discoveryModel),
    verification: claude(models.discoveryVerifyModel),
    // Rewording gaps into instructions, a short call from time to time; the instructions serve all later searches,
    // hence the writing model rather than the cheapest one
    learning: claude(models.writingModel),
  };
}
