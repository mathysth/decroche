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
    lead({ id: 1, role: 'rappeler', status: 'rappeler', nextActionAt: at(27) }),
    lead({ id: 2, role: 'rappeler', status: 'rappeler', nextActionAt: at(29, 15) }),
    lead({
      id: 3,
      role: 'interesse',
      status: 'interesse',
      linkSentAt: at(20),
      meetings: [meeting(1, at(29, 11)), meeting(2, at(31, 14))],
    }),
    lead({ id: 4, role: 'a_appeler', status: 'a_appeler' }),
    lead({ id: 5, role: 'pas_interesse', status: 'pas_interesse', emailDueAt: at(31, 9) }),
  ];
  const items = itemsOf(leads, now);

  it('range par jour, à l’heure dite', () => {
    const agenda = agendaOf(items, now);
    expect(agenda.late.map((item) => item.lead.id)).toEqual([1]);
    expect(agenda.today.map((item) => item.lead.id)).toEqual([3, 2]);
    expect(agenda.days.map((day) => day.items.map((item) => item.lead.id))).toEqual([[5, 3]]);
  });

  it('laisse les clients jamais appelés dans « Nouveaux »', () => {
    expect(items.some((item) => item.lead.id === 4)).toBe(false);
  });

  it('ne garde que les rendez-vous', () => {
    expect(ofKind(items, 'meeting').map(({ key }) => key)).toEqual(['3-meeting-1', '3-meeting-2']);
  });
});

describe('sans nouvelles', () => {
  const written = { role: 'interesse', status: 'interesse' } as const;
  const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
  const silent = (extra: Parameters<typeof lead>[0]) =>
    agendaOf(itemsOf([lead({ id: 1, ...written, ...extra })], now), now).silent.length;

  it('remonte six jours après l’e-mail, pas avant', () => {
    expect(silent({ awaitingSince: daysAgo(6) })).toBe(1);
    expect(silent({ awaitingSince: daysAgo(5) })).toBe(0);
  });

  it('attend encore si on l’a appelé depuis, ou si quelque chose est prévu', () => {
    expect(silent({ awaitingSince: daysAgo(9), lastContactAt: daysAgo(2) })).toBe(0);
    expect(silent({ awaitingSince: daysAgo(9), nextActionAt: at(31) })).toBe(0);
    expect(silent({ awaitingSince: daysAgo(9), meetings: [meeting(1, at(31))] })).toBe(0);
  });

  it('suit aussi un refus à qui on a écrit quand même', () => {
    const refused = { role: 'pas_interesse', status: 'pas_interesse' } as const;
    expect(silent({ ...refused, awaitingSince: daysAgo(7) })).toBe(1);
    expect(silent(refused)).toBe(0);
  });
});

describe('forgotten', () => {
  it('retrouve les intéressés avec qui rien n’est prévu', () => {
    const interested = { role: 'interesse', status: 'interesse', linkSentAt: at(20) } as const;
    const leads = [
      lead({ id: 1, ...interested }),
      lead({ id: 2, ...interested, meetings: [meeting(1, at(31))] }),
      lead({ id: 3, ...interested, role: 'pas_interesse' }),
    ];
    expect(forgotten(leads, now).map(({ id }) => id)).toEqual([1]);
  });
});
