/** The stage columns: each client of the list, in list order, placed where they stand. */
import type { LeadSummary } from '../../../shared/types';
import type { Step } from '../../pipeline';

export interface Lane {
  step: Step;
  leads: LeadSummary[];
}
/** The last client moved. `to`: the chosen stage, until the server replies; after that their status is enough. */
export interface Moved {
  id: number;
  to: string | null;
}

/** A client just moved is at the top of their column: you find them where you put them */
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
    // An unknown status goes into the first stage, like `stepOf`
    const own = byStatus.get(lead.status) ?? lanes[0]!;
    if (lead.id === moved.id) (chosen ?? own).leads.unshift(lead);
    else own.leads.push(lead);
  }
  return lanes;
}
