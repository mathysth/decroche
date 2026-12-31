import { type ModelChoice, modelSettingsResponse } from '../../../../sdk/server.js';
import {
  searchModelChoices,
  type SearchModelMode,
  type SearchTask,
} from '../../shared/search-models.js';

/**
 * Modèles d'une nouvelle recherche de prospects : les réglages par tâche, ou le fournisseur imposé pour le
 * plan, la découverte et la vérification de cette recherche seulement.
 */
export function searchModels(mode: SearchModelMode): Record<SearchTask, ModelChoice> {
  const { values, suggested } = modelSettingsResponse();
  return searchModelChoices(mode, values, suggested);
}
