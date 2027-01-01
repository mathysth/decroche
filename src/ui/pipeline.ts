/**
 * Client stages: To contact → Contacted → Interested → Converted client, with Lost apart. They are derived from the
 * status, which is still stored as is. The link sent is not one: it can be sent at any stage. What remains to be done
 * (callback, e-mail) is not a stage: see `todosOf` in stages.ts. A free status created by the admin keeps its own
 * stage.
 */
import { computed } from 'vue';

import { FREE_ROLE, isBaseStatus } from '../shared/statuses';
import { LEAD_STATUS_LABELS, type LeadStatus, type LeadSummary } from '../shared/types';
import { tr, trServer } from '../shared/i18n';
import { statusDot, statuses } from './statuses';

export interface Step {
  key: string;
  label: string;
  color: string;
  /** Statuses grouped in this stage */
  statuses: string[];
  /** Off the journey: collapsed column */
  lost: boolean;
}

const BASE: { key: string; label: string; roles: LeadStatus[]; lost?: boolean }[] = [
  { key: 'new', label: tr('To contact'), roles: ['to_call'] },
  {
    key: 'contacted',
    label: tr('Contacted'),
    roles: ['call_back', 'no_answer', 'emailed'],
  },
  { key: 'interested', label: tr('Interested'), roles: ['interested'] },
  { key: 'won', label: tr('Converted client'), roles: ['converted'] },
  { key: 'lost', label: tr('Lost'), roles: ['not_interested', 'do_not_contact'], lost: true },
];

export const steps = computed<Step[]>(() => {
  const base = BASE.map(({ key, label, roles, lost = false }) => {
    const members = roles.flatMap((role) =>
      statuses.value.filter((status) => status.role === role),
    );
    const only = members.length === 1 ? members[0]! : null;
    // Status renamed by the admin: its name wins
    const renamed =
      only && isBaseStatus(only.key) && trServer(only.label) !== LEAD_STATUS_LABELS[only.key];
    return {
      key,
      label: renamed ? trServer(only.label) : label,
      color: statusDot(members[0]?.key ?? roles[0]!),
      statuses: members.map((status) => status.key),
      lost,
    };
  });
  const free = statuses.value
    .filter((status) => status.role === FREE_ROLE)
    .map((status) => ({
      key: status.key,
      label: trServer(status.label),
      color: statusDot(status.key),
      statuses: [status.key],
      lost: false,
    }));
  const won = base.findIndex((step) => step.key === 'won');
  return [...base.slice(0, won), ...free, ...base.slice(won)];
});

export function stepOf(status: string): Step {
  return steps.value.find((step) => step.statuses.includes(status)) ?? steps.value[0]!;
}

/** Stage whose statuses are exactly those chosen in a filter */
export function stepOfStatuses(keys: readonly string[]): Step | null {
  return (
    steps.value.find(
      (step) =>
        step.statuses.length === keys.length && step.statuses.every((key) => keys.includes(key)),
    ) ?? null
  );
}

/**
 * Status to set to move a client to a stage. `log`: “Contacted” comes from a call, whose outcome must be noted.
 * `exact`: deliberate step back, without logging a call.
 */
export function moveTo(
  lead: Pick<LeadSummary, 'status' | 'nextActionAt'>,
  step: Step,
): { log: true } | { log: false; status: string; exact: boolean } {
  if (step.key !== 'contacted') return { log: false, status: step.statuses[0]!, exact: false };
  if (stepOf(lead.status).key === 'new') return { log: true };
  return {
    log: false,
    status: lead.nextActionAt ? 'call_back' : 'no_answer',
    exact: true,
  };
}
