/** Lire et écrire la valeur d'une cellule, d'un axe ou d'une infobulle */
import { tr } from '../../shared/i18n';
import { date, dateTime, money, number, percent } from './functions';

export type ValueFormat =
  | 'text'
  | 'number'
  | 'money'
  | 'percent'
  | 'date'
  | 'datetime'
  | 'boolean'
  | ((value: unknown, row: Row) => string);
export type Row = Record<string, unknown>;

export function valueText(value: unknown, format: ValueFormat | undefined, row: Row = {}): string {
  if (typeof format === 'function') return String(format(value, row) ?? '');
  if (value === null || value === undefined || value === '') return '';
  switch (format) {
    case 'number':
      return number(Number(value));
    case 'money':
      return money(Number(value));
    case 'percent':
      return percent(Number(value));
    case 'date':
      return date(value as string);
    case 'datetime':
      return dateTime(value as string);
    case 'boolean':
      return value ? tr('Oui') : tr('Non');
    default:
      if (typeof value === 'boolean') return value ? tr('Oui') : tr('Non');
      if (typeof value === 'number') return number(value);
      if (Array.isArray(value)) return value.map((item) => valueText(item, 'text')).join(', ');
      return typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
}
export const isNumeric = (format: ValueFormat | undefined): boolean =>
  format === 'number' || format === 'money' || format === 'percent';

/** Vide à la fin dans les deux sens ; les textes comme dans un dictionnaire */
export function compareValues(a: unknown, b: unknown, desc: boolean): number {
  const empty = (value: unknown) => value === null || value === undefined || value === '';
  if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b));
  const order =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  return desc ? -order : order;
}
