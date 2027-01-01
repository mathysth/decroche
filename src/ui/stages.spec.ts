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

/** How many clients in each filter */
const counts = (list: LeadSummary[]) =>
  Object.fromEntries(
    SEGMENTS.map((key) => [key, list.filter((item) => inSegment(item, key, NOW)).length]),
  );

describe('stageOf', () => {
  it('classifies closed statuses and the converted client', () => {
    expect(stageOf(lead({ status: 'converted' }), NOW)).toBe('won');
    expect(stageOf(lead({ status: 'not_interested' }), NOW)).toBe('closed');
    expect(stageOf(lead({ status: 'do_not_contact', replyAt: at(19) }), NOW)).toBe('closed');
  });

  it('puts a received reply before everything else', () => {
    expect(stageOf(lead({ status: 'emailed', replyAt: at(19) }), NOW)).toBe('replied');
  });

  it('follows the automatic sequence', () => {
    expect(stageOf(lead({ autoSequence: 'pending_approval' }), NOW)).toBe('to_email');
    expect(stageOf(lead({ autoSequence: 'active' }), NOW)).toBe('waiting');
  });

  it('tells a follow-up that is due from an upcoming one', () => {
    const due = { kind: 'follow_up' as const, dueAt: at(20) };
    const later = { kind: 'follow_up' as const, dueAt: at(23) };
    expect(stageOf(lead({ status: 'emailed', followUp: due }), NOW)).toBe('to_email');
    expect(stageOf(lead({ status: 'emailed', followUp: later }), NOW)).toBe('waiting');
  });

  it('sends the email after a positive call, then waits', () => {
    expect(stageOf(lead({ status: 'interested' }), NOW)).toBe('to_email');
    expect(stageOf(lead({ status: 'interested', followUpStage: 'finished' }), NOW)).toBe('waiting');
  });

  it('puts an interested client to call back in the calls, when the day comes', () => {
    const later = lead({ status: 'interested', nextActionAt: at(25) });
    expect(stageOf(later, NOW)).toBe('to_call');
    expect(isToday(later, NOW)).toBe(false);
    expect(isToday(lead({ status: 'interested', nextActionAt: at(18) }), NOW)).toBe(true);
    // E-mail sequence in progress: the callback only takes priority when its day comes
    const mailing = { status: 'emailed' as const, autoSequence: 'active' as const };
    expect(stageOf(lead({ ...mailing, nextActionAt: at(25) }), NOW)).toBe('waiting');
    expect(stageOf(lead({ ...mailing, nextActionAt: at(18) }), NOW)).toBe('to_call');
  });

  it('keeps call statuses to call', () => {
    expect(stageOf(lead({ status: 'no_answer' }), NOW)).toBe('to_call');
    expect(stageOf(lead({ status: 'call_back', nextActionAt: at(25) }), NOW)).toBe('to_call');
  });
});

describe('isToday and inSegment', () => {
  it('only counts calls planned today or overdue', () => {
    // Never called: it waits in “New”
    expect(isToday(lead(), NOW)).toBe(false);
    expect(isToday(lead({ status: 'call_back', nextActionAt: at(18) }), NOW)).toBe(true);
    expect(isToday(lead({ status: 'call_back', nextActionAt: at(25) }), NOW)).toBe(false);
    expect(isToday(lead({ replyAt: at(19) }), NOW)).toBe(true);
    expect(isToday(lead({ autoSequence: 'active' }), NOW)).toBe(false);
  });

  it('puts each client in its filters', () => {
    const list = [
      lead({ id: 1 }),
      lead({ id: 2, status: 'call_back', nextActionAt: at(25) }),
      lead({ id: 3, replyAt: at(19) }),
      lead({ id: 4, status: 'converted' }),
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
  it('keeps both the callback and the email for an interested client', () => {
    const both = lead({ status: 'interested', nextActionAt: at(25), emailDueAt: at(20) });
    expect(todosOf(both, NOW)).toEqual([
      { kind: 'call', at: at(25) },
      { kind: 'email', at: at(20) },
    ]);
    expect(hasCallback(both, NOW)).toBe(true);
    expect(hasEmailTodo(both, NOW)).toBe(true);
    expect(counts([both])).toMatchObject({ today: 1, to_call: 1, to_email: 1 });
  });

  it('doesn’t count a new client as one to call back', () => {
    expect(todosOf(lead(), NOW)).toEqual([{ kind: 'call', at: null }]);
    expect(hasCallback(lead(), NOW)).toBe(false);
  });

  it('plans nothing with someone marked “Do not contact”', () => {
    expect(
      todosOf(lead({ status: 'do_not_contact', nextActionAt: at(25), emailDueAt: at(20) }), NOW),
    ).toEqual([]);
  });

  it('keeps what is dated with someone not interested', () => {
    const refused = lead({ status: 'not_interested', nextActionAt: at(25) });
    expect(todosOf(refused, NOW)).toEqual([{ kind: 'call', at: at(25) }]);
    expect(todosOf(lead({ status: 'not_interested' }), NOW)).toEqual([]);
  });

  it('keeps a converted client’s replies and what is dated', () => {
    expect(todosOf(lead({ status: 'converted' }), NOW)).toEqual([]);
    expect(
      todosOf(lead({ status: 'converted', replyAt: at(19), nextActionAt: at(25) }), NOW),
    ).toEqual([
      { kind: 'reply', at: null },
      { kind: 'call', at: at(25) },
    ]);
  });

  it('counts a meeting, even with a won client', () => {
    const meeting = { id: 1, at: at(22), place: null, contactName: 'Anne', note: null };
    for (const status of ['interested', 'converted', 'not_interested'] as const)
      expect(todosOf(lead({ status, linkSentAt: at(10), meetings: [meeting] }), NOW)).toEqual([
        { kind: 'meeting', at: at(22), meeting },
      ]);
    expect(todosOf(lead({ status: 'do_not_contact', meetings: [meeting] }), NOW)).toEqual([]);
  });
});

describe('periodOf: Calls and Emails tabs', () => {
  const both = lead({ status: 'interested', nextActionAt: at(25), emailDueAt: at(18) });

  it('puts the call and the email of the same client each on its own date', () => {
    expect(periodOf(both, 'call', NOW)).toBe('later');
    expect(periodOf(both, 'email', NOW)).toBe('late');
  });

  it('keeps under today what was planned earlier in the day', () => {
    const morning = new Date(2026, 11, 20, 8).toISOString();
    expect(periodOf(lead({ status: 'emailed', emailDueAt: morning }), 'email', NOW)).toBe('today');
  });

  it('shows an email planned by hand even with no answer on the phone', () => {
    const missed = lead({ status: 'no_answer', emailDueAt: at(30) });
    expect(periodOf(missed, 'email', NOW)).toBe('later');
  });

  it('leaves a client never called in “New ones”', () => {
    expect(periodOf(lead(), 'call', NOW)).toBeNull();
    expect(periodOf(lead(), 'email', NOW)).toBeNull();
  });
});
