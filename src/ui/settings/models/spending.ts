/** Dépenses de l'IA mois par mois, le plus récent d'abord, avec la part de chaque fournisseur */
import { formatter } from '../../../shared/base';

import type { ProviderUsageMonth } from '../../../shared/types';
import { currentLocale } from '../../../shared/i18n';

export interface MonthSpending {
  /** « 2026-12 » */
  month: string;
  costUsd: number;
  /** Par rapport au mois le plus cher : longueur de la barre */
  share: number;
  providers: ProviderUsageMonth[];
}

export function byMonth(usage: readonly ProviderUsageMonth[]): MonthSpending[] {
  const months = [...new Set(usage.map(({ month }) => month))].sort().reverse();
  const totals = months.map((month) => {
    const providers = usage.filter((row) => row.month === month);
    return { month, providers, costUsd: providers.reduce((sum, row) => sum + row.costUsd, 0) };
  });
  const highest = Math.max(...totals.map(({ costUsd }) => costUsd), 0);
  return totals.map((total) => ({ ...total, share: highest ? total.costUsd / highest : 0 }));
}

/** « décembre », ou « décembre 2026 » avec l'année */
export function monthName(month: string, { withYear = false } = {}): string {
  return formatter(currentLocale()).date(
    `${month}-15T12:00:00Z`,
    withYear ? 'monthYear' : { month: 'long' },
    { timeZone: 'UTC' },
  );
}
