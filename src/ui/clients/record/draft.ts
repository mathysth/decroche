/**
 * The record while it is being corrected. You type as you would say it, “1 h 30” or “45,50”; a single reading
 * (`readDraft`) translates the draft and reports what it didn't understand. It is used for everything: knowing whether
 * something changed, stopping what the server would refuse, and preparing what gets sent.
 */
import { countryOrDefault, currencyForCountry, type Currency } from '../../../shared/base';

import { tr } from '../../../shared/i18n';
import { parseEuros } from '../../../shared/sales';
import type { LeadRecord, RecordOpeningSlot, RecordRoom } from '../../../shared/types';
import { minutesToTime, timeToMinutes } from '../../format';
import { eurosInput } from '../../sales';

/** Server limits (LeadRecordSchema) */
export const MAX_PRICES = 20;
export const MAX_EQUIPMENT = 50;
export const MAX_DESCRIPTION = 2000;
/** One per day and per opening hours line */
const MAX_OPENINGS = 50;
const MAX_CENTS = 10_000_000;
const DAY = 24 * 60;
/** Latest closing: 8 am the next day */
const LATEST_END = DAY + 8 * 60;

/** Beyond that, each room fits on one line and opens with a click */
export const OPEN_ROOMS = 3;

const TEXTS = [
  'name',
  'contactName',
  'address',
  'city',
  'country',
  'description',
  'siret',
  'legalName',
  'website',
  'instagram',
] as const;
type TextField = (typeof TEXTS)[number];

export interface PriceDraft {
  key: number;
  label: string;
  duration: string;
  amount: string;
}
export interface RoomDraft {
  key: number;
  /** Expanded on screen */
  open: boolean;
  name: string;
  capacity: string;
  surface: string;
  equipment: string[];
  prices: PriceDraft[];
  photoUrls: string[];
}
/** Hours and their days, as you say it: “from 10 am to 11 pm, Monday to Friday” */
export interface HoursDraft {
  key: number;
  start: string;
  end: string;
  /** 0 = Sunday */
  days: number[];
}
export type RecordDraft = Omit<LeadRecord, TextField | 'rooms' | 'openingHours'> &
  Record<TextField, string> &
  Required<Pick<LeadRecord, 'amenities' | 'smoking' | 'custom'>> & {
    rooms: RoomDraft[];
    openingHours: HoursDraft[];
  };

/** What prevents saving, and the field to go to: “rooms.0.prices.1.amount”, “openingHours.0.days” */
export interface Problem {
  field: string;
  message: string;
}
export interface Reading {
  record: LeadRecord;
  problems: Problem[];
}

/* ---- What is typed, and what it means: null if empty, NaN if unreadable ----------------------------------------------- */
/** A number of people or of m² */
export function readCount(text: string): number | null {
  const value = text.replace(/\s/g, '');
  if (!value) return null;
  return /^\d{1,6}$/.test(value) && Number(value) >= 1 && Number(value) <= 100_000
    ? Number(value)
    : NaN;
}

/** “1h30”, “1:30”, “90 min”, “2,5 h”; a number alone counts as hours up to 24, as minutes beyond */
export function readDuration(text: string): number | null {
  const value = text.toLowerCase().replace(/\s/g, '').replace(',', '.');
  if (!value) return null;
  const clock = /^(\d{1,2})[h:]([0-5]?\d)(?:min|mn)?$/.exec(value);
  const plain = /^(\d{1,4}(?:\.\d+)?)(h(?:eures?|ours?|rs?)?|m(?:in(?:ute)?s?|n)?)?$/.exec(value);
  const inHours = plain?.[2] ? plain[2].startsWith('h') : Number(plain?.[1]) <= 24;
  const minutes = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : Math.round(Number(plain?.[1]) * (inHours ? 60 : 1));
  return minutes >= 5 && minutes <= DAY ? minutes : NaN;
}

/** “30 min”, “1 h”, “1 h 30” */
export function durationText(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

/** A missing price is unreadable too: zero gets written, it isn't guessed */
export function readAmount(text: string): number {
  const cents = parseEuros(text);
  return cents !== null && cents <= MAX_CENTS ? cents : NaN;
}

/** Their prices show in their country's currency, in euros as long as it's unknown */
export const currencyOf = (country: string): Currency =>
  currencyForCountry(countryOrDefault(country));

/** Closes after midnight */
export const isNextDay = ({ start, end }: Pick<HoursDraft, 'start' | 'end'>): boolean =>
  !!start && !!end && end <= start;

/* ---- Names given to what was left unnamed ----------------------------------------------------------------------------- */
export const roomName = (room: Pick<RoomDraft, 'name'>, index: number): string =>
  room.name.trim() || tr('Salle {index}', { index: index + 1 });

/** Its duration, as you would say it; empty when not given */
export const priceName = ({ label, duration }: Pick<PriceDraft, 'label' | 'duration'>): string =>
  label.trim() || durationText(readDuration(duration) || 60);

/* ---- Lines ------------------------------------------------------------------------------------------------------------ */
/** A line keeps its key as long as it exists: the cursor stays in it when the others move */
let lastKey = 0;
const newKey = (): number => ++lastKey;

export const newPrice = (): PriceDraft => ({ key: newKey(), label: '', duration: '', amount: '' });
export const isBlank = ({ label, duration, amount }: PriceDraft): boolean =>
  !`${label}${duration}${amount}`.trim();

export const newRoom = (): RoomDraft => ({
  key: newKey(),
  open: true,
  name: '',
  capacity: '',
  surface: '',
  equipment: [],
  prices: [],
  photoUrls: [],
});

/** A similar room: everything is copied except its name and photos, which are its own */
export const copyRoom = (room: RoomDraft): RoomDraft => ({
  ...newRoom(),
  capacity: room.capacity,
  surface: room.surface,
  equipment: [...room.equipment],
  prices: room.prices.map((price) => ({ ...price, key: newKey() })),
});

/** Monday to Sunday */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
const inWeek = (day: number): number => WEEK.indexOf(day);
export const closedDays = (hours: readonly HoursDraft[]): number[] =>
  WEEK.filter((day) => !hours.some(({ days }) => days.includes(day)));

/** Other hours apply first to the days that have nothing yet */
export const newHours = (hours: readonly HoursDraft[]): HoursDraft => ({
  key: newKey(),
  start: '',
  end: '',
  days: closedDays(hours),
});

/* ---- Record to draft -------------------------------------------------------------------------------------------------- */
const roomDraft = (room: RecordRoom, open: boolean): RoomDraft => ({
  key: newKey(),
  open,
  name: room.name,
  capacity: String(room.capacity ?? ''),
  surface: String(room.surfaceM2 ?? ''),
  equipment: room.equipment,
  prices: room.prices.map(({ label, durationMin, priceCents }) => ({
    key: newKey(),
    label,
    duration: durationMin === null ? '' : durationText(durationMin),
    amount: eurosInput(priceCents),
  })),
  photoUrls: room.photoUrls,
});

const inOrder = (slots: readonly RecordOpeningSlot[]): RecordOpeningSlot[] =>
  [...slots].sort((a, b) => inWeek(a.weekday) - inWeek(b.weekday) || a.startMin - b.startMin);

/** Days with the same hours go together */
function hoursDraft(slots: readonly RecordOpeningSlot[]): HoursDraft[] {
  const lines = new Map<string, HoursDraft>();
  for (const { weekday, startMin, endMin } of inOrder(slots)) {
    const [start, end] = [minutesToTime(startMin % DAY), minutesToTime(endMin % DAY)];
    const line = lines.get(`${start}-${end}`) ?? { key: newKey(), start, end, days: [] };
    if (!line.days.includes(weekday)) line.days.push(weekday);
    lines.set(`${start}-${end}`, line);
  }
  return [...lines.values()];
}

export function draftOf(record: LeadRecord): RecordDraft {
  // JSON: the received record is a reactive proxy, which structuredClone refuses
  const copy = JSON.parse(JSON.stringify(record)) as LeadRecord;
  return {
    ...copy,
    ...(Object.fromEntries(TEXTS.map((field) => [field, copy[field] ?? ''])) as Record<
      TextField,
      string
    >),
    // Absent from old records
    amenities: copy.amenities ?? [],
    smoking: copy.smoking ?? null,
    // A field the AI didn't find and a field never requested are equivalent
    custom: Object.fromEntries(
      Object.entries(copy.custom ?? {}).filter(([, value]) => value !== null),
    ),
    rooms: copy.rooms.map((room) => roomDraft(room, copy.rooms.length <= OPEN_ROOMS)),
    openingHours: hoursDraft(copy.openingHours),
  };
}

/* ---- Draft to record -------------------------------------------------------------------------------------------------- */
function readRoom(room: RoomDraft, index: number, problems: Problem[]): RecordRoom {
  const at = `rooms.${index}`;
  const name = roomName(room, index);
  const [capacity, surfaceM2] = [readCount(room.capacity), readCount(room.surface)];
  if (Number.isNaN(capacity))
    problems.push({
      field: `${at}.capacity`,
      message: tr('{room} : écris juste le nombre de personnes, comme 40.', { room: name }),
    });
  if (Number.isNaN(surfaceM2))
    problems.push({
      field: `${at}.surfaceM2`,
      message: tr('{room} : écris juste sa surface en m², comme 25.', { room: name }),
    });
  const prices = room.prices.flatMap((price, line) => {
    if (isBlank(price)) return [];
    const [label, durationMin] = [priceName(price), readDuration(price.duration)];
    const priceCents = readAmount(price.amount);
    if (Number.isNaN(durationMin))
      problems.push({
        field: `${at}.prices.${line}.duration`,
        message: tr('{room}, {price} : écris sa durée comme 1 h 30 ou 45 min.', {
          room: name,
          price: label,
        }),
      });
    if (Number.isNaN(priceCents))
      problems.push({
        field: `${at}.prices.${line}.amount`,
        message: tr('{room}, {price} : écris son prix, comme 25 ou 25,50.', {
          room: name,
          price: label,
        }),
      });
    return [{ label, durationMin, priceCents }];
  });
  return {
    name,
    capacity,
    surfaceM2,
    equipment: room.equipment.slice(0, MAX_EQUIPMENT).map((item) => item.slice(0, 80)),
    prices,
    photoUrls: room.photoUrls,
  };
}

function readHours(lines: readonly HoursDraft[], problems: Problem[]): RecordOpeningSlot[] {
  const slots = lines.flatMap((line, index) => {
    if (!line.start && !line.end) return [];
    const report = (part: keyof HoursDraft, message: string) =>
      problems.push({ field: `openingHours.${index}.${part}`, message });
    const startMin = timeToMinutes(line.start) ?? NaN;
    const endMin = (timeToMinutes(line.end) ?? NaN) + (isNextDay(line) ? DAY : 0);
    if (Number.isNaN(startMin + endMin))
      report(line.start ? 'end' : 'start', tr('Ses horaires : il manque une heure.'));
    else if (endMin > LATEST_END)
      report('end', tr('Ses horaires : il peut fermer à 8 h le lendemain au plus tard.'));
    else if (!line.days.length)
      report(
        'days',
        tr('Ses horaires : choisis les jours de {start} à {end}.', {
          start: line.start,
          end: line.end,
        }),
      );
    return line.days.map((weekday) => ({ weekday, startMin, endMin }));
  });
  if (slots.length > MAX_OPENINGS)
    problems.push({
      field: 'openingHours',
      message: tr('Ses horaires : {max} ouvertures par semaine au plus.', { max: MAX_OPENINGS }),
    });
  return inOrder(slots);
}

/** “www.exemple.fr” becomes a link that opens */
const withScheme = (url: string): string => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

export function readDraft(draft: RecordDraft): Reading {
  const problems: Problem[] = [];
  const texts = Object.fromEntries(
    TEXTS.map((field) => [field, draft[field].trim() || null]),
  ) as Record<TextField, string | null>;
  const record: LeadRecord = {
    ...draft,
    ...texts,
    siret: texts.siret && texts.siret.replace(/\s/g, ''),
    website: texts.website && withScheme(texts.website),
    rooms: draft.rooms.map((room, index) => readRoom(room, index, problems)),
    openingHours: readHours(draft.openingHours, problems),
  };
  if ((record.description?.length ?? 0) > MAX_DESCRIPTION)
    problems.push({
      field: 'description',
      message: tr('Sa présentation est trop longue : {max} caractères au plus.', {
        max: MAX_DESCRIPTION,
      }),
    });
  return { record, problems };
}

/* ---- Compare ---------------------------------------------------------------------------------------------------------- */
/** JSON writes null for an unreadable number: without this marker, it would pass for an empty field */
const print = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) => (Number.isNaN(item) ? '?' : item));

/** Field by field: from one record to another, fields don't always come in the same order */
export const sameReading = (a: Reading, b: Reading): boolean =>
  print(a.problems) === print(b.problems) &&
  (Object.keys(a.record) as (keyof LeadRecord)[]).every(
    (field) => print(a.record[field]) === print(b.record[field]),
  );

/**
 * The record just changed on the server (its site reread, a colleague, or what was just saved): what was typed stays,
 * the rest follows.
 */
export function merge(draft: RecordDraft, before: LeadRecord, after: LeadRecord): RecordDraft {
  const fresh = draftOf(after);
  const typed = readDraft(draft).record;
  const old = readDraft(draftOf(before)).record;
  const now = readDraft(fresh).record;
  const merged = { ...draft };
  for (const field of Object.keys(fresh) as (keyof RecordDraft)[]) {
    const mine = print(typed[field]);
    // Changed over there and not here: its version. Otherwise our lines don't move, and the cursor stays in them.
    if (mine === print(old[field]) && mine !== print(now[field]))
      Object.assign(merged, { [field]: fresh[field] });
  }
  return merged;
}
