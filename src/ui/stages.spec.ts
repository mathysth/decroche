import { describe, expect, it } from 'vitest';

import { at, lead, NOW } from './lead-fixture';
import type { LeadSummary } from '../shared/types';
import {
  hasCallback,
  hasEmailTodo,
  inSegment,
  isToday,
  SEGMENTS,
  stageOf,
  periodOf,
  todosOf,
} from './stages';

/** Combien de clients dans chaque filtre */
const counts = (list: LeadSummary[]) =>
  Object.fromEntries(
    SEGMENTS.map((key) => [key, list.filter((item) => inSegment(item, key, NOW)).length]),
  );

describe('stageOf', () => {
  it('classe les statuts clos et le client converti', () => {
    expect(stageOf(lead({ status: 'converti' }), NOW)).toBe('won');
    expect(stageOf(lead({ status: 'pas_interesse' }), NOW)).toBe('closed');
    expect(stageOf(lead({ status: 'ne_plus_contacter', replyAt: at(19) }), NOW)).toBe('closed');
  });

  it('met une réponse reçue avant tout le reste', () => {
    expect(stageOf(lead({ status: 'lien_envoye', replyAt: at(19) }), NOW)).toBe('replied');
  });

  it('suit la séquence automatique', () => {
    expect(stageOf(lead({ autoSequence: 'pending_approval' }), NOW)).toBe('to_email');
    expect(stageOf(lead({ autoSequence: 'active' }), NOW)).toBe('waiting');
  });

  it('sépare une relance due d’une relance à venir', () => {
    const due = { kind: 'follow_up' as const, dueAt: at(20) };
    const later = { kind: 'follow_up' as const, dueAt: at(23) };
    expect(stageOf(lead({ status: 'lien_envoye', followUp: due }), NOW)).toBe('to_email');
    expect(stageOf(lead({ status: 'lien_envoye', followUp: later }), NOW)).toBe('waiting');
  });

  it('envoie l’e-mail après un appel positif, puis attend', () => {
    expect(stageOf(lead({ status: 'interesse' }), NOW)).toBe('to_email');
    expect(stageOf(lead({ status: 'interesse', followUpStage: 'finished' }), NOW)).toBe('waiting');
  });

  it('place un intéressé à rappeler dans les appels, le jour venu', () => {
    const later = lead({ status: 'interesse', nextActionAt: at(25) });
    expect(stageOf(later, NOW)).toBe('to_call');
    expect(isToday(later, NOW)).toBe(false);
    expect(isToday(lead({ status: 'interesse', nextActionAt: at(18) }), NOW)).toBe(true);
    // Séquence d'e-mails en cours : le rappel ne passe devant que le jour venu
    const mailing = { status: 'lien_envoye' as const, autoSequence: 'active' as const };
    expect(stageOf(lead({ ...mailing, nextActionAt: at(25) }), NOW)).toBe('waiting');
    expect(stageOf(lead({ ...mailing, nextActionAt: at(18) }), NOW)).toBe('to_call');
  });

  it('garde les statuts d’appel à appeler', () => {
    expect(stageOf(lead({ status: 'pas_de_reponse' }), NOW)).toBe('to_call');
    expect(stageOf(lead({ status: 'rappeler', nextActionAt: at(25) }), NOW)).toBe('to_call');
  });
});

describe('isToday et inSegment', () => {
  it('ne compte que les appels prévus aujourd’hui ou en retard', () => {
    // Jamais appelé : il attend dans « Nouveaux »
    expect(isToday(lead(), NOW)).toBe(false);
    expect(isToday(lead({ status: 'rappeler', nextActionAt: at(18) }), NOW)).toBe(true);
    expect(isToday(lead({ status: 'rappeler', nextActionAt: at(25) }), NOW)).toBe(false);
    expect(isToday(lead({ replyAt: at(19) }), NOW)).toBe(true);
    expect(isToday(lead({ autoSequence: 'active' }), NOW)).toBe(false);
  });

  it('range chaque client dans ses filtres', () => {
    const list = [
      lead({ id: 1 }),
      lead({ id: 2, status: 'rappeler', nextActionAt: at(25) }),
      lead({ id: 3, replyAt: at(19) }),
      lead({ id: 4, status: 'converti' }),
    ];
    expect(counts(list)).toMatchObject({
      all: 4,
      today: 1,
      to_call: 2,
      replied: 1,
      won: 1,
      closed: 0,
    });
  });
});

describe('todosOf', () => {
  it('garde le rappel et l’e-mail ensemble pour un client intéressé', () => {
    const both = lead({ status: 'interesse', nextActionAt: at(25), emailDueAt: at(20) });
    expect(todosOf(both, NOW)).toEqual([
      { kind: 'call', at: at(25) },
      { kind: 'email', at: at(20) },
    ]);
    expect(hasCallback(both, NOW)).toBe(true);
    expect(hasEmailTodo(both, NOW)).toBe(true);
    expect(counts([both])).toMatchObject({ today: 1, to_call: 1, to_email: 1 });
  });

  it('ne compte pas un nouveau client comme à rappeler', () => {
    expect(todosOf(lead(), NOW)).toEqual([{ kind: 'call', at: null }]);
    expect(hasCallback(lead(), NOW)).toBe(false);
  });

  it('ne prévoit rien avec quelqu’un à ne plus contacter', () => {
    expect(
      todosOf(lead({ status: 'ne_plus_contacter', nextActionAt: at(25), emailDueAt: at(20) }), NOW),
    ).toEqual([]);
  });

  it('garde ce qui est daté avec quelqu’un de pas intéressé', () => {
    const refused = lead({ status: 'pas_interesse', nextActionAt: at(25) });
    expect(todosOf(refused, NOW)).toEqual([{ kind: 'call', at: at(25) }]);
    expect(todosOf(lead({ status: 'pas_interesse' }), NOW)).toEqual([]);
  });

  it('garde avec un client converti ses réponses et ce qui est daté', () => {
    expect(todosOf(lead({ status: 'converti' }), NOW)).toEqual([]);
    expect(
      todosOf(lead({ status: 'converti', replyAt: at(19), nextActionAt: at(25) }), NOW),
    ).toEqual([
      { kind: 'reply', at: null },
      { kind: 'call', at: at(25) },
    ]);
  });

  it('compte un rendez-vous, même avec un client gagné', () => {
    const meeting = { id: 1, at: at(22), place: null, contactName: 'Anne', note: null };
    for (const status of ['interesse', 'converti', 'pas_interesse'] as const)
      expect(todosOf(lead({ status, linkSentAt: at(10), meetings: [meeting] }), NOW)).toEqual([
        { kind: 'meeting', at: at(22), meeting },
      ]);
    expect(todosOf(lead({ status: 'ne_plus_contacter', meetings: [meeting] }), NOW)).toEqual([]);
  });
});

describe('periodOf : onglets Appels et E-mails', () => {
  const both = lead({ status: 'interesse', nextActionAt: at(25), emailDueAt: at(18) });

  it('range l’appel et l’e-mail d’un même client chacun à sa date', () => {
    expect(periodOf(both, 'call', NOW)).toBe('later');
    expect(periodOf(both, 'email', NOW)).toBe('late');
  });

  it('garde pour aujourd’hui ce qui était prévu plus tôt dans la journée', () => {
    const morning = new Date(2026, 11, 20, 8).toISOString();
    expect(periodOf(lead({ status: 'lien_envoye', emailDueAt: morning }), 'email', NOW)).toBe(
      'today',
    );
  });

  it('montre un e-mail prévu à la main même sans réponse au téléphone', () => {
    const missed = lead({ status: 'pas_de_reponse', emailDueAt: at(30) });
    expect(periodOf(missed, 'email', NOW)).toBe('later');
  });

  it('laisse un client jamais appelé dans « Nouveaux »', () => {
    expect(periodOf(lead(), 'call', NOW)).toBeNull();
    expect(periodOf(lead(), 'email', NOW)).toBeNull();
  });
});
