import { describe, expect, it } from 'vitest';

import {
  copyRoom,
  draftOf,
  durationText,
  merge,
  newHours,
  newPrice,
  newRoom,
  readAmount,
  readCount,
  readDraft,
  readDuration,
  sameReading,
  type RecordDraft,
} from './draft';
import { record, room } from './record-fixture';

const fieldsOf = (draft: RecordDraft) => readDraft(draft).problems.map(({ field }) => field);

describe('what people type', () => {
  it('reads a duration the way people say it', () => {
    for (const text of ['1h30', '1 h 30', '1:30', '90', '90 min', '1,5 h'])
      expect(readDuration(text)).toBe(90);
    // A number alone: hours up to 24, minutes beyond
    expect(readDuration('2')).toBe(120);
    expect(readDuration('45')).toBe(45);
    expect(readDuration('1 hour')).toBe(60);
  });

  it('tells an empty duration apart from one that is unreadable or refused by the server', () => {
    expect(readDuration('')).toBeNull();
    for (const text of ['all day', '2 min', '25 h']) expect(readDuration(text)).toBeNaN();
  });

  it('writes a duration the way people say it', () => {
    expect([30, 60, 90, 65].map(durationText)).toEqual(['30 min', '1 h', '1 h 30', '1 h 05']);
  });

  it('doesn’t guess a missing price: zero has to be typed', () => {
    expect(readAmount('45,50')).toBe(4_550);
    expect(readAmount('1 200 €')).toBe(120_000);
    expect(readAmount('0')).toBe(0);
    for (const text of ['', 'on quote', '999 999']) expect(readAmount(text)).toBeNaN();
  });

  it('reads a whole number, one person at least', () => {
    expect(readCount('1 200')).toBe(1_200);
    expect(readCount(' ')).toBeNull();
    for (const text of ['0', '12,5', 'a dozen']) expect(readCount(text)).toBeNaN();
  });
});

describe('the record and its draft', () => {
  it('returns the record as it is when nothing was changed', () => {
    const before = record({
      rooms: [room({ prices: [{ label: 'Forfait', durationMin: null, priceCents: 4_550 }] })],
      // On Saturday, it closes at 2 am
      openingHours: [...record().openingHours, { weekday: 6, startMin: 600, endMin: 1560 }],
    });
    expect(readDraft(draftOf(before))).toEqual({
      record: { ...before, custom: {} },
      problems: [],
    });
  });

  it('groups the days that have the same hours', () => {
    const { openingHours } = draftOf(
      record({
        openingHours: [
          { weekday: 0, startMin: 600, endMin: 1560 },
          { weekday: 2, startMin: 600, endMin: 1380 },
          { weekday: 1, startMin: 600, endMin: 1380 },
        ],
      }),
    );
    expect(openingHours).toMatchObject([
      { start: '10:00', end: '23:00', days: [1, 2] },
      { start: '10:00', end: '02:00', days: [0] },
    ]);
  });

  it('names what was left unnamed, and drops an empty line', () => {
    const draft = draftOf(record());
    draft.rooms = [
      {
        ...newRoom(),
        prices: [{ ...newPrice(), duration: '2h', amount: '40' }, newPrice()],
      },
    ];
    expect(readDraft(draft).record.rooms).toMatchObject([
      { name: 'Room 1', prices: [{ label: '2 h', durationMin: 120, priceCents: 4_000 }] },
    ]);
  });

  it('completes their website address and removes the spaces from the SIRET', () => {
    const draft = { ...draftOf(record()), website: 'www.exemple.fr', siret: '123 456 789' };
    expect(readDraft(draft).record).toMatchObject({
      website: 'https://www.exemple.fr',
      siret: '123456789',
    });
  });

  it('says which field to fix', () => {
    const draft = draftOf(record());
    draft.description = 'a'.repeat(2_001);
    draft.rooms[0]!.capacity = 'a dozen';
    draft.rooms[0]!.prices[0]!.amount = '';
    draft.openingHours.push(
      { ...newHours([]), start: '09:00' },
      { ...newHours([]), start: '12:00', end: '11:00' },
      { ...newHours([]), start: '09:00', end: '12:00', days: [] },
    );
    expect(fieldsOf(draft)).toEqual([
      'rooms.0.capacity',
      'rooms.0.prices.0.amount',
      'openingHours.1.end',
      'openingHours.2.end',
      'openingHours.3.days',
      'description',
    ]);
  });
});

describe('their opening hours', () => {
  const split = (lines: number) =>
    Array.from({ length: lines }, (_, line) => ({
      ...newHours([]),
      start: `0${line}:00`,
      end: `0${line}:30`,
    }));

  it('accept different hours each day, and stop where the server would refuse', () => {
    expect(fieldsOf({ ...draftOf(record()), openingHours: split(7) })).toEqual([]);
    expect(fieldsOf({ ...draftOf(record()), openingHours: split(8) })).toEqual(['openingHours']);
  });
});

describe('sameReading', () => {
  it('doesn’t count the same thing written differently as a change', () => {
    const [draft, before] = [draftOf(record()), readDraft(draftOf(record()))];
    draft.rooms[0]!.prices[0]!.duration = '60 min';
    expect(sameReading(readDraft(draft), before)).toBe(true);
    draft.rooms[0]!.prices[0]!.duration = '2 h';
    expect(sameReading(readDraft(draft), before)).toBe(false);
  });

  it('doesn’t mistake an unreadable number for an empty field', () => {
    const empty = record({ rooms: [room({ capacity: null })] });
    const draft = draftOf(empty);
    draft.rooms[0]!.capacity = 'beaucoup';
    expect(sameReading(readDraft(draft), readDraft(draftOf(empty)))).toBe(false);
  });
});

describe('merge', () => {
  it('keeps what was typed and takes the rest', () => {
    const draft = { ...draftOf(record()), name: 'Studio Neuf' };
    const merged = merge(draft, record(), record({ name: 'Studio Relu', city: 'Villeurbanne' }));
    expect(merged).toMatchObject({ name: 'Studio Neuf', city: 'Villeurbanne' });
  });

  it('doesn’t touch the lines when the server sends back what was just typed', () => {
    const draft = draftOf(record());
    draft.rooms[0]!.name = 'Main room';
    const merged = merge(draft, record(), readDraft(draft).record);
    expect(merged.rooms).toBe(draft.rooms);
  });
});

describe('added lines', () => {
  it('duplicates a room without its name or photos, and without linking it to the other', () => {
    const [first] = draftOf(
      record({ rooms: [room({ photoUrls: ['https://studio.fr/a.jpg'] })] }),
    ).rooms;
    const copy = copyRoom(first!);
    expect(copy).toMatchObject({
      name: '',
      capacity: '6',
      prices: [{ amount: '20' }],
      photoUrls: [],
    });
    expect(copy.key).not.toBe(first!.key);
    copy.equipment.push('Piano');
    expect(first!.equipment).toEqual(['Batterie']);
  });

  it('suggests other hours for the days with nothing yet', () => {
    expect(newHours(draftOf(record()).openingHours).days).toEqual([6, 0]);
  });
});
