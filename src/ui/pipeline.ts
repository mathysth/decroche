/**
 * Étapes d'un client : À contacter → Contacté → Intéressé → Client converti, et Perdu à part. Elles se déduisent du
 * statut, qui reste enregistré tel quel. Le lien envoyé n'en est pas une : on l'envoie à n'importe quelle étape. Ce qu'il reste à faire (rappel, e-mail) n'est pas une étape : voir
 * `todosOf` dans stages.ts. Un statut libre créé par l'admin garde sa propre étape.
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
  /** Statuts réunis dans cette étape */
  statuses: string[];
  /** Hors du parcours : colonne repliée */
  lost: boolean;
}

const BASE: { key: string; label: string; roles: LeadStatus[]; lost?: boolean }[] = [
  { key: 'new', label: tr('À contacter'), roles: ['a_appeler'] },
  { key: 'contacted', label: tr('Contacté'), roles: ['rappeler', 'pas_de_reponse', 'lien_envoye'] },
  { key: 'interested', label: tr('Intéressé'), roles: ['interesse'] },
  { key: 'won', label: tr('Client converti'), roles: ['converti'] },
  { key: 'lost', label: tr('Perdu'), roles: ['pas_interesse', 'ne_plus_contacter'], lost: true },
];

export const steps = computed<Step[]>(() => {
  const base = BASE.map(({ key, label, roles, lost = false }) => {
    const members = roles.flatMap((role) =>
      statuses.value.filter((status) => status.role === role),
    );
    const only = members.length === 1 ? members[0]! : null;
    // Statut renommé par l'admin : son nom l'emporte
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

/** Étape dont les statuts sont exactement ceux choisis dans un filtre */
export function stepOfStatuses(keys: readonly string[]): Step | null {
  return (
    steps.value.find(
      (step) =>
        step.statuses.length === keys.length && step.statuses.every((key) => keys.includes(key)),
    ) ?? null
  );
}

/**
 * Statut à poser pour passer un client à une étape. `log` : « Contacté » vient d'un appel, dont il faut noter l'issue.
 * `exact` : retour en arrière voulu, sans noter d'appel.
 */
export function moveTo(
  lead: Pick<LeadSummary, 'status' | 'nextActionAt'>,
  step: Step,
): { log: true } | { log: false; status: string; exact: boolean } {
  if (step.key !== 'contacted') return { log: false, status: step.statuses[0]!, exact: false };
  if (stepOf(lead.status).key === 'new') return { log: true };
  return {
    log: false,
    status: lead.nextActionAt ? 'rappeler' : 'pas_de_reponse',
    exact: true,
  };
}
