/**
 * Modèles proposés dans l'interface : table des prix des deux fournisseurs et modèle conseillé par tâche.
 * Les identifiants OpenAI ont été relevés le 19/12/2026 sur https://developers.openai.com/api/docs/models ; ils restent
 * modifiables dans l'interface (un modèle inconnu est compté au prix le plus élevé de son fournisseur).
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
 * Modèle conseillé par tâche quand on choisit OpenAI : même gamme de prix que le modèle Claude par défaut (Luna ≈ Haiku,
 * Sol ≈ Sonnet), Astra pour le plan (appel court, raisonnement), Sol pour la découverte (Astra coûterait 2 × Opus).
 */
export const OPENAI_SUGGESTED: Readonly<Record<AiTask, string>> = {
  extraction: 'gpt-6-luna',
  writing: 'gpt-6.1-terra',
  discoveryPlan: 'gpt-6.3-astra',
  discoverySearch: 'gpt-6.2-sol',
  verification: 'gpt-6.2-sol',
  learning: 'gpt-6.1-terra',
};

/** Valeurs initiales, toujours Claude : modèles du .env (EXTRACTION_MODEL, WRITING_MODEL, DISCOVERY_*) */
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
    // Reformulation des écarts en consignes, un appel court de temps en temps ; les consignes servent à toutes
    // les recherches suivantes, d'où le modèle de rédaction plutôt que le plus économique
    learning: claude(models.writingModel),
  };
}
