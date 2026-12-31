/** Les colonnes des étapes : chaque client de la liste, dans l'ordre de la liste, rangé où il en est. */
import type { LeadSummary } from '../../../shared/types';
import type { Step } from '../../pipeline';

export interface Lane {
  step: Step;
  leads: LeadSummary[];
}
/** Le dernier client déplacé. `to` : l'étape choisie, le temps que le serveur réponde ; ensuite son statut suffit. */
export interface Moved {
  id: number;
  to: string | null;
}

/** Un client qu'on vient de déplacer est en tête de sa colonne : on le retrouve là où on l'a mis */
export function lanesOf(
  list: readonly LeadSummary[],
  steps: readonly Step[],
  moved: Moved,
): Lane[] {
  const lanes: Lane[] = steps.map((step) => ({ step, leads: [] }));
  const byStatus = new Map(
    lanes.flatMap((lane) => lane.step.statuses.map((status) => [status, lane] as const)),
  );
  const chosen = lanes.find(({ step }) => step.key === moved.to);
  for (const lead of list) {
    // Un statut inconnu va dans la première étape, comme `stepOf`
    const own = byStatus.get(lead.status) ?? lanes[0]!;
    if (lead.id === moved.id) (chosen ?? own).leads.unshift(lead);
    else own.leads.push(lead);
  }
  return lanes;
}
