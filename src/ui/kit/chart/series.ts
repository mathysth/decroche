/** What is given to a chart, cleaned up */
import type { Row, ValueFormat } from '../values';

export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'donut';
export interface Series {
  key: string;
  label?: string;
}
export const COLORS = 7;
/** In order, never looping: the eighth series joins “Others” */
export const colorOf = (index: number): string =>
  index < COLORS ? `var(--chart-${index + 1})` : 'var(--chart-rest)';

export const valueOf = (row: Row, key: string): number | null => {
  const value = row[key];
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
/** On an axis, a large amount is written short */
export type AxisFormat = Exclude<ValueFormat, 'text' | 'boolean' | 'date' | 'datetime'>;
