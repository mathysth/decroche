import { describe, expect, it } from 'vitest';

import type { Meeting } from '../../shared/types';
import { lead } from '../lead-fixture';
import { agendaOf, forgotten, itemsOf, ofKind } from './days';

const now = new Date(2026, 11, 29, 9, 0);
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const meeting = (id: number, when: string): Meeting => ({
  id,
  at: when,
  place: null,
  contactName: null,
  note: null,
});

describe('agendaOf', () => {
  const leads = [
    lead({ id: 1, role: 'call_back', status: 'call_back', nextActionAt: at(27) }),
    lead({ id: 2, role: 'call_back', status: 'call_back', nextActionAt: at(29, 15) }),
    lead({
      id: 3,
      role: 'interested',
      status: 'interested',
      linkSentAt: at(20),
      meetings: [meeting(1, at(29, 11)), meeting(2, at(31, 14))],
    }),
    lead({ id: 4, role: 'to_call', status: 'to_call' }),
    lead({ id: 5, role: 'not_interested', status: 'not_interested', emailDueAt: at(31, 9) }),
  ];
  const items = itemsOf(leads, now);

  it('sorts by day, at the set time', () => {
    const agenda = agendaOf(items, now);
    expect(agenda.late.map((item) => item.lead.id)).toEqual([1]);
    expect(agenda.today.map((item) => item.lead.id)).toEqual([3, 2]);
    expect(agenda.days.map((day) => day.items.map((item) => item.lead.id))).toEqual([[5, 3]]);
  });

  it('leaves clients never called in “New ones”', () => {
    expect(items.some((item) => item.lead.id === 4)).toBe(false);
  });

  it('keeps only the meetings', () => {
    expect(ofKind(items, 'meeting').map(({ key }) => key)).toEqual(['3-meeting-1', '3-meeting-2']);
  });
});

describe('no news', () => {
  const written = { role: 'interested', status: 'interested' } as const;
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const silent = (extra: Parameters<typeof lead>[0]) =>
    agendaOf(itemsOf([lead({ id: 1, ...written, ...extra })], now), now).silent.length;

  it('comes up six days after the email, not before', () => {
    expect(silent({ awaitingSince: daysAgo(6) })).toBe(1);
    expect(silent({ awaitingSince: daysAgo(5) })).toBe(0);
  });

  it('keeps waiting if we called them since, or if something is planned', () => {
    expect(silent({ awaitingSince: daysAgo(9), lastContactAt: daysAgo(2) })).toBe(0);
    expect(silent({ awaitingSince: daysAgo(9), nextActionAt: at(31) })).toBe(0);
    expect(silent({ awaitingSince: daysAgo(9), meetings: [meeting(1, at(31))] })).toBe(0);
  });

  it('also follows a refusal we wrote to anyway', () => {
    const refused = { role: 'not_interested', status: 'not_interested' } as const;
    expect(silent({ ...refused, awaitingSince: daysAgo(7) })).toBe(1);
    expect(silent(refused)).toBe(0);
  });
});

describe('forgotten', () => {
  it('finds the interested ones with nothing planned', () => {
    const interested = { role: 'interested', status: 'interested', linkSentAt: at(20) } as const;
    const leads = [
      lead({ id: 1, ...interested }),
      lead({ id: 2, ...interested, meetings: [meeting(1, at(31))] }),
      lead({ id: 3, ...interested, role: 'not_interested' }),
    ];
    expect(forgotten(leads, now).map(({ id }) => id)).toEqual([1]);
  });
});
