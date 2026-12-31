/** Ce que dit une case Excel, d'après sa valeur brute et le format choisi dans Excel */
export type CellFormat = 'general' | 'date' | 'time' | 'datetime' | 'percent';

/** « AB12 » : colonne 27, en partant de zéro */
export function columnOf(reference: string): number {
  let column = 0;
  for (const letter of /^[A-Z]+/i.exec(reference)?.[0].toUpperCase() ?? '')
    column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

const BUILT_IN: Record<number, CellFormat> = {
  9: 'percent',
  10: 'percent',
  14: 'date',
  15: 'date',
  16: 'date',
  17: 'date',
  18: 'time',
  19: 'time',
  20: 'time',
  21: 'time',
  22: 'datetime',
  45: 'time',
  46: 'time',
  47: 'time',
};

/** `code` : le format écrit par la personne, s'il n'est pas d'Excel */
export function formatOf(id: number, code?: string): CellFormat {
  if (code === undefined) return BUILT_IN[id] ?? 'general';
  // Les textes entre guillemets, les couleurs et les monnaies entre crochets ne disent rien du format
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').toLowerCase();
  if (bare.includes('%')) return 'percent';
  const day = /[dy]/.test(bare);
  const hour = /[hs]/.test(bare);
  if (day) return hour ? 'datetime' : 'date';
  if (hour) return 'time';
  return /m/.test(bare) ? 'date' : 'general';
}

const DAY_MS = 86_400_000;

/** Excel compte les jours depuis 1900 (ou 1904, sur d'anciens Mac) */
export function dateOf(serial: number, from1904 = false): Date {
  return new Date(
    Math.round((from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)) + serial * DAY_MS),
  );
}

export function numberText(
  value: number,
  format: CellFormat,
  locale: string,
  from1904 = false,
): string {
  if (format === 'percent')
    return value.toLocaleString(locale, { style: 'percent', maximumFractionDigits: 2 });
  if (format === 'general') return value.toLocaleString(locale, { maximumFractionDigits: 10 });
  const date = dateOf(value, from1904);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(locale, {
    timeZone: 'UTC',
    ...(format === 'time' ? {} : { day: '2-digit', month: '2-digit', year: 'numeric' }),
    ...(format === 'date' ? {} : { hour: '2-digit', minute: '2-digit' }),
  });
}
