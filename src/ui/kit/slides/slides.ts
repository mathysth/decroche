/** Une présentation : ce que dit chaque diapo. La mise en page est la même partout, c'est ce qui la rend propre. */
import { tr } from '../../../shared/i18n';
import type { ChartType, Series } from '../chart/series';
import type { Row, ValueFormat } from '../values';

export const LAYOUTS = ['title', 'bullets', 'columns', 'chart', 'number', 'quote'] as const;
export type Layout = (typeof LAYOUTS)[number];
export interface SlideChart {
  type?: ChartType;
  rows: Row[];
  x: string;
  series: Series[];
  format?: Exclude<ValueFormat, (...args: never[]) => string>;
}
export interface Slide {
  id: string;
  layout: Layout;
  title?: string;
  text?: string;
  bullets?: string[];
  left?: string[];
  right?: string[];
  value?: string;
  chart?: SlideChart;
  notes?: string;
}
export const layoutLabels = (): Record<Layout, string> => ({
  title: tr('Titre'),
  bullets: tr('Points'),
  columns: tr('Deux colonnes'),
  chart: tr('Graphique'),
  number: tr('Un chiffre'),
  quote: tr('Citation'),
});

let made = 0;
export const newId = (): string => `${Date.now().toString(36)}${(made += 1)}`;
export const startingChart = (): SlideChart => ({
  type: 'bar',
  x: 'label',
  series: [{ key: 'value', label: tr('Valeur') }],
  rows: [],
});

/** Un tableau collé depuis Excel : la première ligne nomme les séries, la première colonne les libellés */
export function chartFromText(text: string, type: ChartType | undefined): SlideChart {
  const lines = text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => line.split(line.includes('\t') ? '\t' : ';').map((cell) => cell.trim()));
  const [head = [], ...body] = lines;
  const series = head
    .slice(1)
    .map((label, index) => ({ key: `s${index}`, label: label || `${index + 1}` }));
  const read = (cell: string | undefined) => {
    const value = Number((cell ?? '').replace(/[\s\u00a0\u202f€%]/g, '').replace(',', '.'));
    return cell && Number.isFinite(value) ? value : null;
  };
  return {
    type,
    x: 'label',
    series,
    rows: body.map(([label = '', ...values]) => ({
      label,
      ...Object.fromEntries(series.map(({ key }, index) => [key, read(values[index])])),
    })),
  };
}
export const textFromChart = ({ rows, x, series }: SlideChart): string =>
  [
    ['', ...series.map(({ label, key }) => label ?? key)],
    ...rows.map((row) => [row[x], ...series.map(({ key }) => row[key] ?? '')]),
  ]
    .map((line) => line.join('\t'))
    .join('\n');
