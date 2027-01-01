import { type ModelChoice, modelSettingsResponse } from '../../../../sdk/server.js';
import {
  searchModelChoices,
  type SearchModelMode,
  type SearchTask,
} from '../../shared/search-models.js';

/**
 * Models of a new lead search: per-task settings, or the provider forced for the plan, discovery and verification of
 * this search only.
 */
export function searchModels(mode: SearchModelMode): Record<SearchTask, ModelChoice> {
  const { values, suggested } = modelSettingsResponse();
  return searchModelChoices(mode, values, suggested);
}
