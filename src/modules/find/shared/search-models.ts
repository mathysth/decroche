/**
 * Fournisseur d'une recherche de prospects choisi au lancement : « Réglages par défaut » (modèle de chaque
 * tâche), « Claude » ou « OpenAI » pour le plan, la découverte et la vérification de cette recherche seulement.
 * Fonction pure partagée par le serveur (création de la recherche) et l'interface (modèles affichés sous le choix).
 */
import type { AiProvider, AiTask, ModelChoice } from '../../../sdk/shared.js';

export const SEARCH_MODEL_MODES = ['settings', 'claude', 'openai'] as const;
export type SearchModelMode = (typeof SEARCH_MODEL_MODES)[number];

/** Tâches d'une recherche de prospects */
export const SEARCH_TASKS = [
  'discoveryPlan',
  'discoverySearch',
  'verification',
] as const satisfies readonly AiTask[];
export type SearchTask = (typeof SEARCH_TASKS)[number];

/**
 * Modèles d'une recherche : les réglages tels quels, ou le fournisseur imposé. Pour chaque tâche, le modèle réglé s'il
 * est de ce fournisseur, sinon le modèle conseillé du fournisseur pour la tâche (modèle du .env pour Claude).
 */
export function searchModelChoices(
  mode: SearchModelMode,
  values: Readonly<Record<AiTask, ModelChoice>>,
  suggested: Readonly<Record<AiProvider, Readonly<Record<AiTask, string>>>>,
): Record<SearchTask, ModelChoice> {
  const pick = (task: SearchTask): ModelChoice => {
    const configured = values[task];
    if (mode === 'settings' || configured.provider === mode) return { ...configured };
    return { provider: mode, model: suggested[mode][task] };
  };
  return {
    discoveryPlan: pick('discoveryPlan'),
    discoverySearch: pick('discoverySearch'),
    verification: pick('verification'),
  };
}

export function otherProvider(provider: AiProvider): AiProvider {
  return provider === 'openai' ? 'claude' : 'openai';
}
