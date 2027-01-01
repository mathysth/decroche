/**
 * Email follow-up sequence of a lead: after-call email (day 0), follow-up 1, follow-up 2 and last message at adjustable
 * delays. Shared by the server and the interface; pure functions, tested in follow-up.spec.ts.
 */
import {
  EMAIL_KINDS,
  type EmailKind,
  type FollowUpOutcome,
  type FollowUpState,
  type LeadStatus,
  type NextFollowUp,
} from './types.js';
import { tr } from './i18n.js';

export interface FollowUpDelays {
  followUpDays1: number;
  followUpDays2: number;
  lastMessageDays: number;
}

export const DEFAULT_FOLLOW_UP_DELAYS: FollowUpDelays = {
  followUpDays1: 3,
  followUpDays2: 7,
  lastMessageDays: 14,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Increasing and reasonable delays; error message in French otherwise */
export function delaysProblem(delays: FollowUpDelays): string | null {
  const { followUpDays1: a, followUpDays2: b, lastMessageDays: c } = delays;
  if (![a, b, c].every((value) => Number.isInteger(value) && value >= 1 && value <= 90))
    return tr('Follow-up delays: whole numbers from 1 to 90 days.');
  if (!(a < b && b < c))
    return tr(
      'Follow-up delays: follow-up 2 must come after follow-up 1, and the last message after follow-up 2.',
    );
  return null;
}

/** Sending day of each email, counted from the after-call email */
export function followUpOffsets(delays: FollowUpDelays): Record<EmailKind, number> {
  // Delays saved out of order don't break the order of the sequence
  const first = Math.max(1, delays.followUpDays1);
  const second = Math.max(first + 1, delays.followUpDays2);
  const last = Math.max(second + 1, delays.lastMessageDays);
  return { email_after_call: 0, follow_up: first, follow_up_2: second, last_message: last };
}

export interface FollowUpInput {
  /** Sending date of each email already sent */
  sentAt: Partial<Record<EmailKind, string | null>>;
  stoppedAt: string | null;
  outcome: FollowUpOutcome | null;
  delays: FollowUpDelays;
}

export function followUpState(input: FollowUpInput): FollowUpState {
  const offsets = followUpOffsets(input.delays);
  const startedAt = input.sentAt.email_after_call ?? null;
  const start = startedAt ? new Date(startedAt).getTime() : null;
  const steps = EMAIL_KINDS.map((kind) => ({
    kind,
    dueAt: start === null ? null : new Date(start + offsets[kind] * DAY_MS).toISOString(),
    sentAt: input.sentAt[kind] ?? null,
  }));
  const base = { startedAt, steps, stoppedAt: input.stoppedAt, outcome: input.outcome };
  if (input.stoppedAt) return { ...base, stage: 'stopped', next: null };
  if (start === null) return { ...base, stage: 'not_started', next: null };
  const pending = steps.find((step) => !step.sentAt);
  if (!pending) return { ...base, stage: 'finished', next: null };
  return { ...base, stage: 'active', next: { kind: pending.kind, dueAt: pending.dueAt! } };
}

/** To follow up today: next follow-up due today or overdue */
export function isFollowUpDue(next: NextFollowUp | null, now = new Date()): boolean {
  if (!next) return false;
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return new Date(next.dueAt).getTime() <= end.getTime();
}

/**
 * Status, next action and stopping of the sequence after an outcome. A response (positive, negative, appointment) stops
 * the sequence; “no answer” only stops it after the last message.
 */
export function afterFollowUpOutcome(
  outcome: FollowUpOutcome,
  stage: FollowUpState['stage'],
  now = new Date(),
): { stop: boolean; status?: LeadStatus; nextActionAt?: string | null } {
  switch (outcome) {
    case 'reply_positive':
      return { stop: true, status: 'interested', nextActionAt: now.toISOString() };
    case 'meeting_booked':
      return { stop: true, status: 'interested', nextActionAt: null };
    case 'reply_negative':
      return { stop: true, status: 'not_interested', nextActionAt: null };
    case 'no_reply':
      return stage === 'finished' ? { stop: true, nextActionAt: null } : { stop: false };
  }
}
