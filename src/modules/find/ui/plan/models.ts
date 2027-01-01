/** The AI models of a search, by name */
import { type ModelChoice, type ModelSettingsResponse, tr } from '../../../../sdk/ui';
import { SEARCH_TASKS, searchModelChoices, type SearchModelMode } from '../../shared/search-models';

/** “Sonnet 5.5”; the identifier when the model is no longer in the catalog */
export const modelName = (
  { provider, model }: ModelChoice,
  catalog: ModelSettingsResponse['catalog'],
): string =>
  catalog
    .find((entry) => entry.provider === provider && entry.model === model)
    ?.label.replace(/ \(.*\)$/, '') ?? model;

/** Who does what: “Sonnet 5.5 does everything”, or one model per step */
export function modelsText(
  mode: SearchModelMode,
  { values, suggested, catalog }: ModelSettingsResponse,
): string {
  const chosen = searchModelChoices(mode, values, suggested);
  const [plan, search, check] = SEARCH_TASKS.map((task) => modelName(chosen[task], catalog));
  return plan === search && search === check
    ? tr('{name} does it all.', { name: plan })
    : tr('{plan} drafts the plan, {search} searches, {check} checks.', { plan, search, check });
}
