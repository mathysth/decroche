/**
 * La fiche pendant qu'on la corrige. On tape comme on le dirait, « 1 h 30 » ou « 45,50 » ; une seule lecture
 * (`readDraft`) traduit le brouillon et signale ce qu'elle n'a pas compris. Elle sert à tout : savoir si quelque chose a
 * changé, arrêter ce que le serveur refuserait, et préparer ce qu'on envoie.
 */
import { countryOrDefault, currencyForCountry, type Currency } from '../../../shared/base';

import { tr } from '../../../shared/i18n';
import { parseEuros } from '../../../shared/sales';
import type { LeadRecord, RecordOpeningSlot, RecordRoom } from '../../../shared/types';
import { minutesToTime, timeToMinutes } from '../../format';
import { eurosInput } from '../../sales';

/** Limites du serveur (LeadRecordSchema) */
export const MAX_PRICES = 20;
export const MAX_EQUIPMENT = 50;
export const MAX_DESCRIPTION = 2000;
/** Une par jour et par ligne d'horaires */
const MAX_OPENINGS = 50;
const MAX_CENTS = 10_000_000;
const DAY = 24 * 60;
/** Fermeture la plus tardive : 8 h le lendemain */
const LATEST_END = DAY + 8 * 60;

/** Au-delà, chaque salle tient sur une ligne et s'ouvre d'un clic */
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
  /** Dépliée à l'écran */
  open: boolean;
  name: string;
  capacity: string;
  surface: string;
  equipment: string[];
  prices: PriceDraft[];
  photoUrls: string[];
}
/** Des heures et leurs jours, comme on le dit : « de 10 h à 23 h, du lundi au vendredi » */
export interface HoursDraft {
  key: number;
  start: string;
  end: string;
  /** 0 = dimanche */
  days: number[];
}
export type RecordDraft = Omit<LeadRecord, TextField | 'rooms' | 'openingHours'> &
  Record<TextField, string> &
  Required<Pick<LeadRecord, 'amenities' | 'smoking' | 'custom'>> & {
    rooms: RoomDraft[];
    openingHours: HoursDraft[];
  };

/** Ce qui empêche d'enregistrer, et le champ où aller : « rooms.0.prices.1.amount », « openingHours.0.days » */
export interface Problem {
  field: string;
  message: string;
}
export interface Reading {
  record: LeadRecord;
  problems: Problem[];
}

/* ---- Ce qu'on tape, et ce que ça veut dire : null si c'est vide, NaN si c'est illisible ------------------------------- */
/** Un nombre de personnes ou de m² */
export function readCount(text: string): number | null {
  const value = text.replace(/\s/g, '');
  if (!value) return null;
  return /^\d{1,6}$/.test(value) && Number(value) >= 1 && Number(value) <= 100_000
    ? Number(value)
    : NaN;
}

/** « 1h30 », « 1:30 », « 90 min », « 2,5 h » ; un nombre seul compte en heures jusqu'à 24, en minutes au-delà */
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

/** « 30 min », « 1 h », « 1 h 30 » */
export function durationText(minutes: number): string {
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')}` : `${hours} h`;
}

/** Un prix manquant est illisible lui aussi : zéro s'écrit, il ne se devine pas */
export function readAmount(text: string): number {
  const cents = parseEuros(text);
  return cents !== null && cents <= MAX_CENTS ? cents : NaN;
}

/** Ses prix s'affichent dans la monnaie de son pays, en euros tant qu'on ne le connaît pas */
export const currencyOf = (country: string): Currency =>
  currencyForCountry(countryOrDefault(country));

/** Ferme après minuit */
export const isNextDay = ({ start, end }: Pick<HoursDraft, 'start' | 'end'>): boolean =>
  !!start && !!end && end <= start;

/* ---- Noms donnés à ce qu'on a laissé sans nom ------------------------------------------------------------------------- */
export const roomName = (room: Pick<RoomDraft, 'name'>, index: number): string =>
  room.name.trim() || tr('Salle {index}', { index: index + 1 });

/** Sa durée, comme on le dirait ; vide quand elle n'est pas donnée */
export const priceName = ({ label, duration }: Pick<PriceDraft, 'label' | 'duration'>): string =>
  label.trim() || durationText(readDuration(duration) || 60);

/* ---- Lignes ----------------------------------------------------------------------------------------------------------- */
/** Une ligne garde sa clé tant qu'elle existe : le curseur reste dedans quand les autres bougent */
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

/** Une salle qui ressemble : tout est repris sauf son nom et ses photos, qui ne sont qu'à elle */
export const copyRoom = (room: RoomDraft): RoomDraft => ({
  ...newRoom(),
  capacity: room.capacity,
  surface: room.surface,
  equipment: [...room.equipment],
  prices: room.prices.map((price) => ({ ...price, key: newKey() })),
});

/** Du lundi au dimanche */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
const inWeek = (day: number): number => WEEK.indexOf(day);
export const closedDays = (hours: readonly HoursDraft[]): number[] =>
  WEEK.filter((day) => !hours.some(({ days }) => days.includes(day)));

/** D'autres heures valent d'abord pour les jours où il n'y a encore rien */
export const newHours = (hours: readonly HoursDraft[]): HoursDraft => ({
  key: newKey(),
  start: '',
  end: '',
  days: closedDays(hours),
});

/* ---- Fiche vers brouillon --------------------------------------------------------------------------------------------- */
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

/** Les jours qui ont les mêmes heures vont ensemble */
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
  // JSON : la fiche reçue est un proxy réactif, que structuredClone refuse
  const copy = JSON.parse(JSON.stringify(record)) as LeadRecord;
  return {
    ...copy,
    ...(Object.fromEntries(TEXTS.map((field) => [field, copy[field] ?? ''])) as Record<
      TextField,
      string
    >),
    // Absents des anciennes fiches
    amenities: copy.amenities ?? [],
    smoking: copy.smoking ?? null,
    // Un champ que l'IA n'a pas trouvé et un champ jamais demandé se valent
    custom: Object.fromEntries(
      Object.entries(copy.custom ?? {}).filter(([, value]) => value !== null),
    ),
    rooms: copy.rooms.map((room) => roomDraft(room, copy.rooms.length <= OPEN_ROOMS)),
    openingHours: hoursDraft(copy.openingHours),
  };
}

/* ---- Brouillon vers fiche --------------------------------------------------------------------------------------------- */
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

/** « www.exemple.fr » devient un lien qui s'ouvre */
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

/* ---- Comparer --------------------------------------------------------------------------------------------------------- */
/** JSON écrit null pour un nombre illisible : sans ce repère, il passerait pour un champ vide */
const print = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) => (Number.isNaN(item) ? '?' : item));

/** Champ par champ : d'une fiche à l'autre, les champs n'arrivent pas toujours dans le même ordre */
export const sameReading = (a: Reading, b: Reading): boolean =>
  print(a.problems) === print(b.problems) &&
  (Object.keys(a.record) as (keyof LeadRecord)[]).every(
    (field) => print(a.record[field]) === print(b.record[field]),
  );

/**
 * La fiche vient de changer sur le serveur (son site relu, un collègue, ou ce qu'on vient d'enregistrer) : ce qu'on a
 * tapé reste, le reste suit.
 */
export function merge(draft: RecordDraft, before: LeadRecord, after: LeadRecord): RecordDraft {
  const fresh = draftOf(after);
  const typed = readDraft(draft).record;
  const old = readDraft(draftOf(before)).record;
  const now = readDraft(fresh).record;
  const merged = { ...draft };
  for (const field of Object.keys(fresh) as (keyof RecordDraft)[]) {
    const mine = print(typed[field]);
    // Changé là-bas et pas ici : sa version. Sinon nos lignes ne bougent pas, et le curseur reste dedans.
    if (mine === print(old[field]) && mine !== print(now[field]))
      Object.assign(merged, { [field]: fresh[field] });
  }
  return merged;
}
