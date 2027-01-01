/**
 * The dates and words of a sentence. A date said the way you speak: “Monday at 10 am”, “the day after tomorrow”, “in
 * two weeks”, “tomorrow at 3 pm”. Without a time, 10 am; a lone “3” is in the afternoon, nobody calls at three in the
 * morning.
 */
import type { Locale } from '../../shared/base';

/**
 * No accents, no capitals, spaces instead of hyphens and apostrophes. Same length as the original text: a position
 * found in one is valid in the other.
 */
export const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[’'\s-]/g, ' ')
    .toLowerCase();

const NUMBERS: Record<string, number> = {
  un: 1,
  une: 1,
  a: 1,
  an: 1,
  one: 1,
  deux: 2,
  two: 2,
  trois: 3,
  three: 3,
  quatre: 4,
  four: 4,
};
export const numberIn = (word: string): number => NUMBERS[word] ?? Number(word);

/** Calendar days from one date to another: 1 from last night to this morning, whatever the clock change */
export function daysBetween(from: Date, to: Date): number {
  const day = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((day(to) - day(from)) / 86_400_000);
}

const pad = (value: number) => String(value).padStart(2, '0');
/** Value of a `datetime-local` field, `days` working days from now */
export function workday(days: number, at = '10:00', from = new Date()): string {
  const date = new Date(from);
  for (let left = days; left > 0;) {
    date.setDate(date.getDate() + 1);
    if (date.getDay() % 6) left -= 1;
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${at}`;
}

/** Today at this time; if the time has passed, in one hour: never a date already late */
export const todayAt = (hour: number, now = new Date()): string =>
  workday(0, `${pad(Math.min(23, Math.max(hour, now.getHours() + 1)))}:00`, now);

/** In the order of Date.getDay() */
export const WEEKDAYS: Record<Locale, string[]> = {
  fr: ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'],
  en: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
};

const MONTHS: Record<Locale, string[]> = {
  fr: 'janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre'.split(
    ' ',
  ),
  en: 'january february march april may june july august september october november december'.split(
    ' ',
  ),
};

interface Words {
  /** “in 2 h”, read before the time: it isn't “at 2” */
  soon: RegExp;
  time: RegExp[];
  dayAfter: RegExp;
  tomorrow: RegExp;
  today: RegExp;
  nextWeek: RegExp;
  within: RegExp;
  weekday: RegExp;
  /** The day of the month is in `date`, the month in `month`, in words or digits */
  dates: RegExp[];
  part: RegExp;
}
const WORDS: Record<Locale, Words> = {
  fr: {
    soon: /\bdans (\d+|une?|deux|trois|quatre|(?:une )?demi) ?(h|heure|min|minute)s?\b/,
    time: [/(?:\b(?:a|vers) )?\b(\d{1,2}) ?(?:h|:) ?(\d{2})?(?!\d)/],
    dayAfter: /\bapres demain\b/,
    tomorrow: /\bdemain\b/,
    today: /\b(?:aujourd ?hui|(?=cet? (?:apres midi|matin|soir)))\b/,
    nextWeek: /\b(?:la )?semaine prochaine\b/,
    within: /\bdans (\d+|une?|deux|trois|quatre) (jour|semaine|moi)s?\b/,
    weekday: new RegExp(
      `\\b(?:le )?(${WEEKDAYS.fr.join('|')})(?: prochain)?(?: (\\d{1,2})\\b(?! ?[h:]))?\\b`,
    ),
    dates: [
      new RegExp(`\\b(?:le )?(?<date>\\d{1,2})(?:er)? (?<month>${MONTHS.fr.join('|')})\\b`),
      /\b(?:le )?(?<date>\d{1,2})\/(?<month>\d{1,2})\b/,
      /\ble (?<date>\d{1,2})(?:er)?\b(?! ?h)/,
    ],
    part: /\b(?:cet? )?(matin|apres midi|soir)\b/,
  },
  en: {
    soon: /\bin (\d+|an?|one|two|three|four|half an?) ?(h|hour|min|minute)s?\b/,
    time: [
      /(?:\b(?:at|around) )?\b(\d{1,2})(?::(\d{2}))? ?(am|pm)\b/,
      /\b(?:at|around) (\d{1,2})(?::(\d{2}))?(?!\d)/,
      /\b(\d{1,2}):(\d{2})\b/,
    ],
    dayAfter: /\b(?:the )?day after tomorrow\b/,
    tomorrow: /\btomorrow\b/,
    today: /\b(?:today|(?=this (?:morning|afternoon|evening)))\b/,
    nextWeek: /\bnext week\b/,
    within: /\bin (\d+|an?|two|three|four) (day|week|month)s?\b/,
    weekday: new RegExp(`\\b(?:on |next )?(${WEEKDAYS.en.join('|')})\\b`),
    dates: [
      new RegExp(
        `\\b(?:on )?(?:the )?(?<date>\\d{1,2})(?:st|nd|rd|th)?(?: of)? (?<month>${MONTHS.en.join('|')})\\b`,
      ),
      new RegExp(
        `\\b(?:on )?(?<month>${MONTHS.en.join('|')}) (?<date>\\d{1,2})(?:st|nd|rd|th)?\\b`,
      ),
      /\b(?:on )?the (?<date>\d{1,2})(?:st|nd|rd|th)\b/,
    ],
    part: /\b(?:this )?(morning|afternoon|evening)\b/,
  },
};
const HOURS: Record<string, number> = {
  matin: 10,
  morning: 10,
  'apres midi': 14,
  afternoon: 14,
  soir: 18,
  evening: 18,
};

export interface DateInText {
  /** Null: no date in this text */
  at: Date | null;
  /** The text without the date words */
  rest: string;
}

/** The coming January 3, or the coming 3rd without a month; null: that day doesn't exist */
function nextDate(day: number, month: number | null, now: Date): Date | null {
  if (month !== null && (month < 0 || month > 11)) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let ahead = 0; ahead < 13; ahead += month === null ? 1 : 12) {
    const at = new Date(now.getFullYear(), (month ?? now.getMonth()) + ahead, day);
    if (at.getDate() === day && at >= today) return at;
  }
  return null;
}

/** `text`: already run through `plain` */
export function dateIn(text: string, locale: Locale, now = new Date()): DateInText {
  const words = WORDS[locale];
  const none = { at: null, rest: text };
  let rest = text;
  const take = (...patterns: RegExp[]): RegExpMatchArray | null => {
    for (const pattern of patterns) {
      const found = rest.match(pattern);
      if (!found) continue;
      rest = rest.replace(found[0], ' ');
      return found;
    }
    return null;
  };

  const soon = take(words.soon);
  if (soon) {
    const count = /demi|half/.test(soon[1]!) ? 0.5 : numberIn(soon[1]!);
    const minutes = count * (soon[2]!.startsWith('h') ? 60 : 1);
    return { at: new Date(Math.ceil(now.getTime() / 60_000 + minutes) * 60_000), rest };
  }

  let at: Date | null = new Date(now);
  let day = true;
  let today = false;
  let found: RegExpMatchArray | null;
  if (take(words.dayAfter)) at.setDate(at.getDate() + 2);
  else if (take(words.tomorrow)) at.setDate(at.getDate() + 1);
  else if ((found = take(words.within))) {
    const count = numberIn(found[1]!);
    if (/^(?:moi|month)/.test(found[2]!)) at.setMonth(at.getMonth() + count);
    else at.setDate(at.getDate() + count * (/^(?:semaine|week)/.test(found[2]!) ? 7 : 1));
  } else if (take(words.nextWeek)) at.setDate(at.getDate() + 7);
  else if ((found = take(...words.dates))) {
    const { date, month } = found.groups!;
    const named = MONTHS[locale].indexOf(month ?? '');
    at = nextDate(Number(date), month ? (named < 0 ? Number(month) - 1 : named) : null, now);
    // “Monday January 4”: the day name says nothing more
    take(words.weekday);
  } else if ((found = take(words.weekday))) {
    const wanted = WEEKDAYS[locale].indexOf(found[1]!);
    // Said on a Monday, “Monday” is the one of the following week; “Monday 14” is the 14th
    if (found[2]) at = nextDate(Number(found[2]), null, now);
    else at.setDate(at.getDate() + ((wanted - at.getDay() + 7) % 7 || 7));
  } else day = today = !!take(words.today);

  const part = take(words.part);
  const time = take(...words.time);
  if (!at || (!day && !time)) return none;

  let hours = time ? Number(time[1]) : (HOURS[part?.[1] ?? ''] ?? 10);
  if (time?.[3] === 'pm' && hours < 12) hours += 12;
  else if (time && !time[3] && hours > 0 && hours < 8) hours += 12;
  if (hours > 23) return none;
  // “Today”, without a time: never a date already past
  if (today && !time) return { at: new Date(todayAt(hours, now)), rest };
  at.setHours(hours, Number(time?.[2] ?? 0), 0, 0);
  // A time already past, with no day: tomorrow
  if (!day && at <= now) at.setDate(at.getDate() + 1);
  return { at, rest };
}
