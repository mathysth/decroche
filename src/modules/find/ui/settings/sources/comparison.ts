/** Claude or OpenAI? Which one finds a suitable place for the least money */
import { formatMoney, providerName, tr } from '../../../../../sdk/ui';
import type { DiscoveryBenchmarkGroup, DiscoveryBenchmarkResponse } from '../../../shared/types';

/** The answer in one sentence */
export function answer({ groups }: DiscoveryBenchmarkResponse): string {
  if (!groups.length) return tr('Nothing to compare: no searches are finished.');
  if (groups.length === 1) return tr('Only one model has searched so far.');
  const [best] = groups
    .filter((group) => group.costPerQualifiedUsd !== null)
    .sort((a, b) => a.costPerQualifiedUsd! - b.costPerQualifiedUsd!);
  if (!best) return tr('No places fit so far.');
  return tr('The cheapest: {model}, {cost} per place that fits.', {
    model: modelText(best),
    cost: formatMoney(best.costPerQualifiedUsd!),
  });
}

/** “Claude (claude-sonnet-5)” */
export const modelText = ({
  provider,
  model,
}: Pick<DiscoveryBenchmarkGroup, 'provider' | 'model'>): string =>
  `${providerName(provider)} (${model})`;

/** “3 min”, “1 h 05” */
export function durationText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return tr('{count} s', { count: Math.max(1, Math.round(ms / 1000)) });
  if (minutes < 60) return tr('{count} min', { count: minutes });
  return tr('{hours} h {minutes}', {
    hours: Math.floor(minutes / 60),
    minutes: String(minutes % 60).padStart(2, '0'),
  });
}
