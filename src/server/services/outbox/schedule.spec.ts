import { describe, expect, it } from 'vitest';

import {
  addDays,
  businessDayIndex,
  capForDay,
  dayKey,
  insideWindow,
  isBusinessDay,
  parseRampUp,
  parseTime,
  pickMailbox,
  planSendTime,
  zonedTime,
} from './schedule.js';

const TZ = 'Europe/Paris';
const RAMP = [5, 8, 11, 14, 17, 20];

describe('times and days', () => {
  it('reads “HH:MM”', () => {
    expect(parseTime('09:00')).toBe(540);
    expect(parseTime('17:30')).toBe(1050);
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('9h')).toBeNull();
  });

  it('gives Paris time in winter and in summer', () => {
    // 21/12/2026: UTC+1; 15/06/2026: UTC+2
    expect(zonedTime('2026-12-21', 9 * 60, TZ).toISOString()).toBe('2026-12-21T08:00:00.000Z');
    expect(zonedTime('2026-06-15', 9 * 60, TZ).toISOString()).toBe('2026-06-15T07:00:00.000Z');
    expect(dayKey(new Date('2026-12-21T23:30:00Z'), TZ)).toBe('2026-12-22');
  });

  it('only counts business days', () => {
    expect(isBusinessDay('2026-12-21')).toBe(true); // Monday
    expect(isBusinessDay('2026-12-26')).toBe(false); // Saturday
    expect(isBusinessDay('2026-12-27')).toBe(false); // Sunday
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    // From Monday the 21st to Monday the 28th: 5 business days
    expect(businessDayIndex('2026-12-21', '2026-12-28')).toBe(5);
    expect(businessDayIndex('2026-12-21', '2026-12-21')).toBe(0);
  });

  it('says whether a moment is within a business day’s window', () => {
    const start = 9 * 60;
    const end = 17 * 60 + 30;
    expect(insideWindow(new Date('2026-12-21T09:00:00Z'), TZ, start, end)).toBe(true); // 10:00 in Paris
    expect(insideWindow(new Date('2026-12-21T07:30:00Z'), TZ, start, end)).toBe(false); // 8:30
    expect(insideWindow(new Date('2026-12-21T16:30:00Z'), TZ, start, end)).toBe(false); // 17:30
    expect(insideWindow(new Date('2026-12-26T10:00:00Z'), TZ, start, end)).toBe(false); // Saturday
  });
});

describe('ramp-up', () => {
  it('follows the ramp on the first business days, then the mailbox cap', () => {
    const cap = (day: string) =>
      capForDay({ dailyCap: 20, rampUp: RAMP, startDay: '2026-12-21', day });
    expect(cap('2026-12-21')).toBe(5);
    expect(cap('2026-12-22')).toBe(8);
    expect(cap('2026-12-28')).toBe(20); // 6th business day
    expect(cap('2027-02-01')).toBe(20);
  });

  it('never exceeds the mailbox cap', () => {
    expect(
      capForDay({ dailyCap: 6, rampUp: RAMP, startDay: '2026-12-21', day: '2026-12-23' }),
    ).toBe(6);
  });

  it('lit la rampe saisie', () => {
    expect(parseRampUp('5, 8; 11 14')).toEqual([5, 8, 11, 14]);
    expect(parseRampUp('')).toEqual([]);
    expect(parseRampUp('5, x')).toBeNull();
  });
});

describe('time slots', () => {
  const base = {
    timeZone: TZ,
    windowStart: 9 * 60,
    windowEnd: 17 * 60 + 30,
    minGapMs: 4 * 60_000,
  };

  it('picks a time within the business day’s window', () => {
    const at = planSendTime({
      ...base,
      earliest: new Date('2026-12-21T06:00:00Z'), // Monday 7:00 in Paris
      capFor: () => 20,
      taken: () => [],
      random: () => 0.5,
    })!;
    expect(insideWindow(at, TZ, base.windowStart, base.windowEnd)).toBe(true);
    expect(dayKey(at, TZ)).toBe('2026-12-21');
  });

  it('moves to Monday after Friday’s window, and skips the weekend', () => {
    const at = planSendTime({
      ...base,
      earliest: new Date('2026-12-25T17:00:00Z'), // Friday 18:00
      capFor: () => 20,
      taken: () => [],
      random: () => 0,
    })!;
    expect(dayKey(at, TZ)).toBe('2026-12-28');
    expect(at.toISOString()).toBe('2026-12-28T08:00:00.000Z');
  });

  it('moves to the next day when the daily cap is reached', () => {
    const at = planSendTime({
      ...base,
      earliest: new Date('2026-12-21T08:00:00Z'),
      capFor: (day) => (day === '2026-12-21' ? 2 : 20),
      taken: (day) =>
        day === '2026-12-21'
          ? [new Date('2026-12-21T09:00:00Z'), new Date('2026-12-21T10:00:00Z')]
          : [],
      random: () => 0.3,
    })!;
    expect(dayKey(at, TZ)).toBe('2026-12-22');
  });

  it('keeps the minimum gap with the mailbox’s other sends', () => {
    const taken = [new Date('2026-12-21T12:00:00Z')];
    const values = [0.5, 0.9];
    let index = 0;
    const earliest = new Date('2026-12-21T11:58:00Z');
    const at = planSendTime({
      ...base,
      earliest,
      capFor: () => 20,
      taken: () => taken,
      random: () => values[Math.min(index++, values.length - 1)]!,
    })!;
    expect(Math.abs(at.getTime() - taken[0]!.getTime())).toBeGreaterThanOrEqual(base.minGapMs);
  });

  it('returns null if there is no slot (cap at 0)', () => {
    expect(
      planSendTime({
        ...base,
        earliest: new Date('2026-12-21T08:00:00Z'),
        capFor: () => 0,
        taken: () => [],
        random: () => 0.5,
        maxDays: 10,
      }),
    ).toBeNull();
  });
});

describe('mailbox rotation', () => {
  it('takes the least loaded mailbox, the oldest on a tie', () => {
    expect(
      pickMailbox([
        { id: 1, load: 3 },
        { id: 2, load: 1 },
        { id: 3, load: 1 },
      ])?.id,
    ).toBe(2);
    expect(pickMailbox([])).toBeNull();
  });
});
