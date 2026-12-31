/**
 * Séquence de suivi par e-mail d'un prospect : e-mail après l'appel (jour 0), relance 1, relance 2 et dernier
 * message à des délais réglables. Partagé par le serveur et l'interface ; fonctions pures, testées dans
 * follow-up.spec.ts.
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

/** Délais croissants et raisonnables ; message d'erreur en français sinon */
export function delaysProblem(delays: FollowUpDelays): string | null {
  const { followUpDays1: a, followUpDays2: b, lastMessageDays: c } = delays;
  if (![a, b, c].every((value) => Number.isInteger(value) && value >= 1 && value <= 90))
    return tr('Délais des relances : nombres entiers de 1 à 90 jours.');
  if (!(a < b && b < c))
    return tr(
      'Délais des relances : la relance 2 doit suivre la relance 1, et le dernier message la relance 2.',
    );
  return null;
}

/** Jour d'envoi de chaque e-mail, compté depuis l'e-mail après l'appel */
export function followUpOffsets(delays: FollowUpDelays): Record<EmailKind, number> {
  // Des délais enregistrés dans le désordre ne cassent pas l'ordre de la séquence
  const first = Math.max(1, delays.followUpDays1);
  const second = Math.max(first + 1, delays.followUpDays2);
  const last = Math.max(second + 1, delays.lastMessageDays);
  return { email_after_call: 0, follow_up: first, follow_up_2: second, last_message: last };
}

export interface FollowUpInput {
  /** Date d'envoi de chaque e-mail déjà parti */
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

/** À relancer aujourd'hui : prochaine relance prévue aujourd'hui ou en retard */
export function isFollowUpDue(next: NextFollowUp | null, now = new Date()): boolean {
  if (!next) return false;
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return new Date(next.dueAt).getTime() <= end.getTime();
}

/**
 * Statut, prochaine action et arrêt de la séquence après une issue. Une réponse (positive, négative, rendez-vous)
 * arrête la séquence ; « pas de réponse » ne l'arrête qu'après le dernier message.
 */
export function afterFollowUpOutcome(
  outcome: FollowUpOutcome,
  stage: FollowUpState['stage'],
  now = new Date(),
): { stop: boolean; status?: LeadStatus; nextActionAt?: string | null } {
  switch (outcome) {
    case 'reply_positive':
      return { stop: true, status: 'interesse', nextActionAt: now.toISOString() };
    case 'meeting_booked':
      return { stop: true, status: 'interesse', nextActionAt: null };
    case 'reply_negative':
      return { stop: true, status: 'pas_interesse', nextActionAt: null };
    case 'no_reply':
      return stage === 'finished' ? { stop: true, nextActionAt: null } : { stop: false };
  }
}
