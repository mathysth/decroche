/** Ce qu'on donne à un graphique, remis au propre */
import type { Row, ValueFormat } from '../values';

export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'donut';
export interface Series {
  key: string;
  label?: string;
}
export const COLORS = 7;
/** Dans l'ordre, jamais en boucle : la huitième série rejoint « Autres » */
export const colorOf = (index: number): string =>
  index < COLORS ? `var(--chart-${index + 1})` : 'var(--chart-rest)';

export const valueOf = (row: Row, key: string): number | null => {
  const value = row[key];
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
/** Sur un axe, un grand montant s'écrit court */
export type AxisFormat = Exclude<ValueFormat, 'text' | 'boolean' | 'date' | 'datetime'>;
