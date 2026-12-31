/** Claude ou OpenAI ? Lequel trouve un lieu qui convient pour le moins cher */
import { formatMoney, providerName, tr } from '../../../../../sdk/ui';
import type { DiscoveryBenchmarkGroup, DiscoveryBenchmarkResponse } from '../../../shared/types';

/** La réponse en une phrase */
export function answer({ groups }: DiscoveryBenchmarkResponse): string {
  if (!groups.length) return tr('Rien à comparer : aucune recherche n’est terminée.');
  if (groups.length === 1) return tr('Un seul modèle a cherché pour l’instant.');
  const [best] = groups
    .filter((group) => group.costPerQualifiedUsd !== null)
    .sort((a, b) => a.costPerQualifiedUsd! - b.costPerQualifiedUsd!);
  if (!best) return tr('Aucun lieu ne convient pour l’instant.');
  return tr('Le moins cher : {model}, {cost} par lieu qui convient.', {
    model: modelText(best),
    cost: formatMoney(best.costPerQualifiedUsd!),
  });
}

/** « Claude (claude-sonnet-5) » */
export const modelText = ({
  provider,
  model,
}: Pick<DiscoveryBenchmarkGroup, 'provider' | 'model'>): string =>
  `${providerName(provider)} (${model})`;

/** « 3 min », « 1 h 05 » */
export function durationText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return tr('{count} s', { count: Math.max(1, Math.round(ms / 1000)) });
  if (minutes < 60) return tr('{count} min', { count: minutes });
  return tr('{hours} h {minutes}', {
    hours: Math.floor(minutes / 60),
    minutes: String(minutes % 60).padStart(2, '0'),
  });
}
