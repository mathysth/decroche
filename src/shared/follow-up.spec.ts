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
  it('only starts once the email after the call has been sent', () => {
    const state = followUpState({ sentAt: {}, stoppedAt: null, outcome: null, delays });
    expect(state.stage).toBe('not_started');
    expect(state.next).toBeNull();
    expect(state.steps.every((step) => step.dueAt === null)).toBe(true);
  });

  it('schedules follow-up 1 on day 3, then day 7, and the last message on day 14', () => {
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

  it('moves to the first email not sent yet, and ends after the last one', () => {
    const sentAt = { email_after_call: day0, follow_up: '2026-12-04T09:00:00.000Z' };
    expect(followUpState({ sentAt, stoppedAt: null, outcome: null, delays }).next?.kind).toBe(
      'follow_up_2',
    );
    const all = { ...sentAt, follow_up_2: day0, last_message: day0 };
    expect(followUpState({ sentAt: all, stoppedAt: null, outcome: null, delays }).stage).toBe(
      'finished',
    );
  });

  it('stops as soon as an outcome is recorded', () => {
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

describe('delays', () => {
  it('refuses delays that are out of order', () => {
    expect(delaysProblem(delays)).toBeNull();
    expect(delaysProblem({ followUpDays1: 7, followUpDays2: 7, lastMessageDays: 14 })).toMatch(
      /must come after/,
    );
    expect(delaysProblem({ followUpDays1: 0, followUpDays2: 7, lastMessageDays: 14 })).toMatch(
      /1 to 90/,
    );
  });

  it('keeps the order even with delays saved out of order', () => {
    expect(followUpOffsets({ followUpDays1: 5, followUpDays2: 2, lastMessageDays: 3 })).toEqual({
      email_after_call: 0,
      follow_up: 5,
      follow_up_2: 6,
      last_message: 7,
    });
  });

  it('a follow-up is due on the planned day or when overdue', () => {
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

  it('any reply stops the sequence', () => {
    expect(afterFollowUpOutcome('reply_positive', 'active', now)).toEqual({
      stop: true,
      status: 'interested',
      nextActionAt: now.toISOString(),
    });
    expect(afterFollowUpOutcome('meeting_booked', 'active', now)).toMatchObject({
      stop: true,
      status: 'interested',
    });
    expect(afterFollowUpOutcome('reply_negative', 'active', now)).toEqual({
      stop: true,
      status: 'not_interested',
      nextActionAt: null,
    });
  });

  it('“no answer” only stops it after the last message', () => {
    expect(afterFollowUpOutcome('no_reply', 'active', now)).toEqual({ stop: false });
    expect(afterFollowUpOutcome('no_reply', 'finished', now)).toEqual({
      stop: true,
      nextActionAt: null,
    });
  });
});
