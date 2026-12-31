/** Date et heure dans un fuseau. Sans dépendance : lu aussi par des programmes à part. */

/** Les jours et les heures affichés sont ceux de l'entreprise */
export const STATS_TIME_ZONE = 'Europe/Paris';

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  ) as Record<string, number>;
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    hour: parts.hour! % 24,
    minute: parts.minute!,
    second: parts.second!,
  };
}

/** Jour civil dans le fuseau, « AAAA-MM-JJ » */
export function dayKey(date: Date, timeZone: string): string {
  const { year, month, day } = zonedParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Le moment, en ISO UTC, où ce jour commence dans le fuseau */
export function dayStart(day: string, timeZone: string): string {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  // Les fuseaux vont de UTC+14 à UTC-12, au quart d'heure près
  for (let quarter = -14 * 4; quarter <= 12 * 4; quarter += 1) {
    const moment = new Date(midnight + quarter * 900_000);
    if (dayKey(moment, timeZone) === day) return moment.toISOString();
  }
  return new Date(midnight).toISOString();
}

/** Heure dans le fuseau, « HH:MM » */
export function clockTime(date: Date, timeZone: string): string {
  const { hour, minute } = zonedParts(date, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
