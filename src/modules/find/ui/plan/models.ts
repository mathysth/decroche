/** Les modèles d'IA d'une recherche, par leur nom */
import { type ModelChoice, type ModelSettingsResponse, tr } from '../../../../sdk/ui';
import { SEARCH_TASKS, searchModelChoices, type SearchModelMode } from '../../shared/search-models';

/** « Sonnet 5.5 » ; l'identifiant quand le modèle n'est plus au catalogue */
export const modelName = (
  { provider, model }: ModelChoice,
  catalog: ModelSettingsResponse['catalog'],
): string =>
  catalog
    .find((entry) => entry.provider === provider && entry.model === model)
    ?.label.replace(/ \(.*\)$/, '') ?? model;

/** Qui fait quoi : « Sonnet 5.5 fait tout », ou un modèle par étape */
export function modelsText(
  mode: SearchModelMode,
  { values, suggested, catalog }: ModelSettingsResponse,
): string {
  const chosen = searchModelChoices(mode, values, suggested);
  const [plan, search, check] = SEARCH_TASKS.map((task) => modelName(chosen[task], catalog));
  return plan === search && search === check
    ? tr('{name} fait tout.', { name: plan })
    : tr('{plan} fait le plan, {search} cherche, {check} vérifie.', { plan, search, check });
}
