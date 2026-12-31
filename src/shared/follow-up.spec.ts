import { describe, expect, it } from 'vitest';

import {
  afterFollowUpOutcome,
  DEFAULT_FOLLOW_UP_DELAYS,
  delaysProblem,
  followUpOffsets,
  followUpState,
  isFollowUpDue,
} from './follow-up.js';

const delays = DEFAULT_FOLLOW_UP_DELAYS;
const day0 = '2026-12-01T10:00:00.000Z';

describe('followUpState', () => {
  it('ne commence qu’une fois l’e-mail après l’appel envoyé', () => {
    const state = followUpState({ sentAt: {}, stoppedAt: null, outcome: null, delays });
    expect(state.stage).toBe('not_started');
    expect(state.next).toBeNull();
    expect(state.steps.every((step) => step.dueAt === null)).toBe(true);
  });

  it('prévoit la relance 1 à J+3, puis J+7 et le dernier message à J+14', () => {
    const state = followUpState({
      sentAt: { email_after_call: day0 },
      stoppedAt: null,
      outcome: null,
      delays,
    });
    expect(state.stage).toBe('active');
    expect(state.next).toEqual({ kind: 'follow_up', dueAt: '2026-12-04T10:00:00.000Z' });
    expect(state.steps.map((step) => step.dueAt?.slice(0, 10))).toEqual([
      '2026-12-01',
      '2026-12-04',
      '2026-12-08',
      '2026-12-15',
    ]);
  });

  it('passe au premier e-mail pas encore envoyé, et se termine après le dernier', () => {
    const sentAt = { email_after_call: day0, follow_up: '2026-12-04T09:00:00.000Z' };
    expect(followUpState({ sentAt, stoppedAt: null, outcome: null, delays }).next?.kind).toBe(
      'follow_up_2',
    );
    const all = { ...sentAt, follow_up_2: day0, last_message: day0 };
    expect(followUpState({ sentAt: all, stoppedAt: null, outcome: null, delays }).stage).toBe(
      'finished',
    );
  });

  it('s’arrête dès qu’une issue est notée', () => {
    const state = followUpState({
      sentAt: { email_after_call: day0 },
      stoppedAt: '2026-12-02T08:00:00.000Z',
      outcome: 'reply_positive',
      delays,
    });
    expect(state.stage).toBe('stopped');
    expect(state.next).toBeNull();
  });
});

describe('délais', () => {
  it('refuse des délais qui ne se suivent pas', () => {
    expect(delaysProblem(delays)).toBeNull();
    expect(delaysProblem({ followUpDays1: 7, followUpDays2: 7, lastMessageDays: 14 })).toMatch(
      /doit suivre/,
    );
    expect(delaysProblem({ followUpDays1: 0, followUpDays2: 7, lastMessageDays: 14 })).toMatch(
      /1 à 90/,
    );
  });

  it('garde l’ordre même avec des délais enregistrés dans le désordre', () => {
    expect(followUpOffsets({ followUpDays1: 5, followUpDays2: 2, lastMessageDays: 3 })).toEqual({
      email_after_call: 0,
      follow_up: 5,
      follow_up_2: 6,
      last_message: 7,
    });
  });

  it('une relance est due le jour prévu ou en retard', () => {
    const now = new Date('2026-12-04T08:00:00');
    expect(
      isFollowUpDue(
        { kind: 'follow_up', dueAt: new Date('2026-12-04T18:00:00').toISOString() },
        now,
      ),
    ).toBe(true);
    expect(
      isFollowUpDue(
        { kind: 'follow_up', dueAt: new Date('2026-12-05T09:00:00').toISOString() },
        now,
      ),
    ).toBe(false);
    expect(isFollowUpDue(null, now)).toBe(false);
  });
});

describe('afterFollowUpOutcome', () => {
  const now = new Date('2026-12-05T09:00:00.000Z');

  it('toute réponse arrête la séquence', () => {
    expect(afterFollowUpOutcome('reply_positive', 'active', now)).toEqual({
      stop: true,
      status: 'interesse',
      nextActionAt: now.toISOString(),
    });
    expect(afterFollowUpOutcome('meeting_booked', 'active', now)).toMatchObject({
      stop: true,
      status: 'interesse',
    });
    expect(afterFollowUpOutcome('reply_negative', 'active', now)).toEqual({
      stop: true,
      status: 'pas_interesse',
      nextActionAt: null,
    });
  });

  it('« pas de réponse » ne l’arrête qu’après le dernier message', () => {
    expect(afterFollowUpOutcome('no_reply', 'active', now)).toEqual({ stop: false });
    expect(afterFollowUpOutcome('no_reply', 'finished', now)).toEqual({
      stop: true,
      nextActionAt: null,
    });
  });
});
