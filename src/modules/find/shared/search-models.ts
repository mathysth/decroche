/**
 * Provider of a lead search, chosen at launch: “Default settings” (the model of each task), “Claude” or “OpenAI” for
 * the plan, discovery and verification of this search only. Pure function shared by the server (search creation) and
 * the UI (models shown under the choice).
 */
import type { AiProvider, AiTask, ModelChoice } from '../../../sdk/shared.js';

export const SEARCH_MODEL_MODES = ['settings', 'claude', 'openai'] as const;
export type SearchModelMode = (typeof SEARCH_MODEL_MODES)[number];

/** Tasks of a lead search */
export const SEARCH_TASKS = [
  'discoveryPlan',
  'discoverySearch',
  'verification',
] as const satisfies readonly AiTask[];
export type SearchTask = (typeof SEARCH_TASKS)[number];

/**
 * Models of a search: the settings as they are, or the forced provider. For each task, the configured model if it
 * belongs to that provider, otherwise the provider's recommended model for the task (the .env model for Claude).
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
