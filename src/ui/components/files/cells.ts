/** What an Excel cell says, from its raw value and the format chosen in Excel */
export type CellFormat = 'general' | 'date' | 'time' | 'datetime' | 'percent';

/** “AB12”: column 27, counting from zero */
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

/** `code`: the format written by the person, if it isn't one of Excel's */
export function formatOf(id: number, code?: string): CellFormat {
  if (code === undefined) return BUILT_IN[id] ?? 'general';
  // Quoted text, colors and currencies in brackets say nothing about the format
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').toLowerCase();
  if (bare.includes('%')) return 'percent';
  const day = /[dy]/.test(bare);
  const hour = /[hs]/.test(bare);
  if (day) return hour ? 'datetime' : 'date';
  if (hour) return 'time';
  return /m/.test(bare) ? 'date' : 'general';
}

const DAY_MS = 86_400_000;

/** Excel counts days since 1900 (or 1904, on old Macs) */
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
