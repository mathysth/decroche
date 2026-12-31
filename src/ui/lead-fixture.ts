/** Client d'exemple pour les tests de l'interface */
import type { LeadSummary } from '../shared/types';

/** Midi heure locale : pas de surprise de fuseau autour de minuit */
export const at = (day: number, month = 12) => new Date(2026, month - 1, day, 12).toISOString();
export const NOW = new Date(2026, 11, 20, 12);

export function lead(extra: Partial<LeadSummary> = {}): LeadSummary {
  return {
    id: 1,
    name: 'Studio Test',
    website: null,
    email: null,
    phone: null,
    city: null,
    status: 'a_appeler',
    role: (extra.role ?? extra.status ?? 'a_appeler') as LeadSummary['role'],
    alsoStatuses: [],
    awaitingSince: null,
    sentEmails: null,
    tagIds: [],
    otherWebsites: [],
    salesPlan: null,
    nextActionAt: null,
    emailDueAt: null,
    linkSentAt: null,
    meetings: [],
    contactNames: {},
    jobState: 'done',
    jobStep: null,
    jobError: null,
    updatedAt: at(19),
    activity: 'studio',
    photo: null,
    contactName: null,
    capacity: null,
    source: null,
    lastCallAt: null,
    lastNote: null,
    lastContactAt: null,
    fitScore: null,
    followUp: null,
    followUpStage: 'not_started',
    journey: 'call_first',
    autoSequence: null,
    replyAt: null,
    replyExcerpt: null,
    assignedUserId: null,
    assignedUserName: null,
    facts: {},
    ...extra,
  };
}
