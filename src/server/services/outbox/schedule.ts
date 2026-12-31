/**
 * Créneaux d'envoi : jours ouvrés seulement, dans une fenêtre horaire (heure de Paris), plafond par boîte et
 * par jour avec montée en charge les premiers jours, envois étalés au hasard dans la fenêtre avec un écart minimal, et
 * répartition des prospects entre les boîtes. Fonctions pures (l'aléa est injecté), testées dans schedule.spec.ts.
 */

import { clockTime, dayKey, zonedParts } from '../../../shared/zoned.js';

export { clockTime, dayKey };

const DAY_MS = 24 * 60 * 60 * 1000;

/** « HH:MM » → minutes depuis minuit ; null si illisible */
export function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function dayUtc(key: string): number {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

export function addDays(key: string, days: number): string {
  return new Date(dayUtc(key) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Lundi à vendredi */
export function isBusinessDay(key: string): boolean {
  const weekday = new Date(dayUtc(key)).getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

/** Décalage du fuseau à cet instant, en millisecondes (heure locale − UTC) */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Instant correspondant à `minutes` après minuit, heure locale du jour `key` dans le fuseau */
export function zonedTime(key: string, minutes: number, timeZone: string): Date {
  const guess = dayUtc(key) + minutes * 60_000;
  let result = guess - offsetMs(new Date(guess), timeZone);
  // Second passage : l'heure d'été peut changer entre l'estimation et le résultat
  result = guess - offsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** Jours ouvrés entre `start` (compris) et `day` (exclu) : 0 le premier jour */
export function businessDayIndex(start: string, day: string): number {
  if (day <= start) return 0;
  let count = 0;
  for (let key = start; key < day; key = addDays(key, 1)) if (isBusinessDay(key)) count += 1;
  return count;
}

/** Plafond d'une boîte un jour donné : son plafond, limité par la montée en charge des premiers jours ouvrés */
export function capForDay(input: {
  dailyCap: number;
  rampUp: readonly number[];
  startDay: string;
  day: string;
}): number {
  const index = businessDayIndex(input.startDay, input.day);
  const ramp = input.rampUp[index];
  return Math.max(0, Math.min(input.dailyCap, ramp ?? input.dailyCap));
}

export interface SlotInput {
  /** Pas avant cet instant */
  earliest: Date;
  timeZone: string;
  /** Fenêtre en minutes depuis minuit, heure locale */
  windowStart: number;
  windowEnd: number;
  minGapMs: number;
  /** Plafond de la boîte ce jour-là */
  capFor: (day: string) => number;
  /** Envois déjà faits ou programmés pour la boîte ce jour-là */
  taken: (day: string) => Date[];
  /** Nombre aléatoire dans [0, 1) */
  random: () => number;
  /** Jours explorés au plus (30 par défaut) */
  maxDays?: number;
}

/**
 * Prochain créneau d'envoi : premier jour ouvré, à partir de `earliest`, où la boîte a encore de la place, à une heure
 * tirée au hasard dans ce qui reste de la fenêtre et à distance des autres envois de la boîte. null si rien dans
 * `maxDays` jours (plafond à 0, fenêtre vide).
 */
export function planSendTime(input: SlotInput): Date | null {
  if (input.windowEnd <= input.windowStart) return null;
  const first = dayKey(input.earliest, input.timeZone);
  for (let offset = 0; offset < (input.maxDays ?? 30); offset += 1) {
    const day = addDays(first, offset);
    if (!isBusinessDay(day)) continue;
    const start = zonedTime(day, input.windowStart, input.timeZone).getTime();
    const end = zonedTime(day, input.windowEnd, input.timeZone).getTime();
    const from = Math.max(start, input.earliest.getTime());
    if (from >= end) continue;
    const taken = input.taken(day).map((date) => date.getTime());
    if (taken.length >= input.capFor(day)) continue;
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const at = from + Math.floor(input.random() * (end - from));
      if (taken.every((other) => Math.abs(other - at) >= input.minGapMs)) return new Date(at);
    }
  }
  return null;
}

/** Instant dans la fenêtre d'un jour ouvré ? */
export function insideWindow(
  at: Date,
  timeZone: string,
  windowStart: number,
  windowEnd: number,
): boolean {
  const day = dayKey(at, timeZone);
  if (!isBusinessDay(day)) return false;
  const time = at.getTime();
  return (
    time >= zonedTime(day, windowStart, timeZone).getTime() &&
    time < zonedTime(day, windowEnd, timeZone).getTime()
  );
}

/** Boîte la moins chargée (e-mails programmés ou à venir), la plus ancienne à égalité : rotation des prospects */
export function pickMailbox<T extends { id: number; load: number }>(
  candidates: readonly T[],
): T | null {
  let best: T | null = null;
  for (const candidate of candidates)
    if (
      !best ||
      candidate.load < best.load ||
      (candidate.load === best.load && candidate.id < best.id)
    )
      best = candidate;
  return best;
}

/** Montée en charge saisie « 5, 8, 11 » → [5, 8, 11] ; null si illisible */
export function parseRampUp(value: string): number[] | null {
  const items = value
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length > 30) return null;
  const numbers = items.map(Number);
  return numbers.every((n) => Number.isInteger(n) && n >= 0 && n <= 500) ? numbers : null;
}
