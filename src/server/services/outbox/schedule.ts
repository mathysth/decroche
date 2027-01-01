/**
 * Sending slots: business days only, within a time window (Paris time), cap per mailbox and per day with a ramp-up over
 * the first days, sendings spread at random within the window with a minimum gap, and distribution of leads across
 * mailboxes. Pure functions (randomness is injected), tested in schedule.spec.ts.
 */

import { clockTime, dayKey, zonedParts } from '../../../shared/zoned.js';

export { clockTime, dayKey };

const DAY_MS = 24 * 60 * 60 * 1000;

/** “HH:MM” → minutes since midnight; null if unreadable */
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

/** Monday to Friday */
export function isBusinessDay(key: string): boolean {
  const weekday = new Date(dayUtc(key)).getUTCDay();
  return weekday >= 1 && weekday <= 5;
}

/** Time zone offset at this instant, in milliseconds (local time − UTC) */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Instant corresponding to `minutes` after midnight, local time of day `key` in the time zone */
export function zonedTime(key: string, minutes: number, timeZone: string): Date {
  const guess = dayUtc(key) + minutes * 60_000;
  let result = guess - offsetMs(new Date(guess), timeZone);
  // Second pass: daylight saving time can change between the estimate and the result
  result = guess - offsetMs(new Date(result), timeZone);
  return new Date(result);
}

/** Business days between `start` (included) and `day` (excluded): 0 on the first day */
export function businessDayIndex(start: string, day: string): number {
  if (day <= start) return 0;
  let count = 0;
  for (let key = start; key < day; key = addDays(key, 1)) if (isBusinessDay(key)) count += 1;
  return count;
}

/** A mailbox's cap on a given day: its cap, limited by the ramp-up over the first business days */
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
  /** Not before this instant */
  earliest: Date;
  timeZone: string;
  /** Window in minutes since midnight, local time */
  windowStart: number;
  windowEnd: number;
  minGapMs: number;
  /** The mailbox's cap that day */
  capFor: (day: string) => number;
  /** Sendings already done or scheduled for the mailbox that day */
  taken: (day: string) => Date[];
  /** Random number in [0, 1) */
  random: () => number;
  /** Maximum days explored (30 by default) */
  maxDays?: number;
}

/**
 * Next sending slot: first business day, from `earliest`, where the mailbox still has room, at a time drawn at random
 * in what remains of the window and away from the mailbox's other sendings. null if nothing within `maxDays` days (cap
 * at 0, empty window).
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

/** Instant within the window of a business day? */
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

/** Least loaded mailbox (e-mails scheduled or upcoming), the oldest in case of a tie: lead rotation */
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

/** Ramp-up entered as “5, 8, 11” → [5, 8, 11]; null if unreadable */
export function parseRampUp(value: string): number[] | null {
  const items = value
    .split(/[,;\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (items.length > 30) return null;
  const numbers = items.map(Number);
  return numbers.every((n) => Number.isInteger(n) && n >= 0 && n <= 500) ? numbers : null;
}
