/** Plusieurs clients à la fois : on coche leur photo, puis un seul geste pour tous */
import { computed, ref } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { errorMessage } from '../api';
import { toast } from '../feedback';
import { leadName, leads, toastUndo, type Undo } from '../leads';
import { flat } from './list';

export const selected = ref<ReadonlySet<number>>(new Set());
export const selecting = computed(() => selected.value.size > 0);
export const selectedLeads = computed(() =>
  selecting.value ? leads.value.filter((lead) => selected.value.has(lead.id)) : [],
);

/** Dernier coché : Maj + clic coche tout jusqu'à lui */
let anchor = 0;
export function toggleSelected(id: number, range = false): void {
  const next = new Set(selected.value);
  const ids = flat.value.map((lead) => lead.id);
  const [from, to] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b) as [
    number,
    number,
  ];
  if (range && from >= 0 && next.has(anchor))
    for (const other of ids.slice(from, to + 1)) next.add(other);
  else if (!next.delete(id)) next.add(id);
  anchor = id;
  selected.value = next;
}
export function selectAll(list: readonly LeadSummary[]): void {
  selected.value = new Set(list.map((lead) => lead.id));
}
export function clearSelection(): void {
  selected.value = new Set();
}

/** Où en est un geste sur plusieurs clients, un par un : « 4 sur 12 » */
export const progress = ref<{ done: number; total: number } | null>(null);
/**
 * Un client après l'autre ; ceux qui échouent sont nommés et restent cochés. Un geste rend de quoi l'annuler, s'il
 * s'annule : « Annuler » les reprend alors tous.
 */
export async function forEachSelected(
  gesture: (lead: LeadSummary) => Promise<Undo[] | void>,
  done: (count: number) => string,
): Promise<void> {
  const list = selectedLeads.value;
  const failed: { lead: LeadSummary; reason: string }[] = [];
  const undo: Undo[] = [];
  progress.value = { done: 0, total: list.length };
  for (const lead of list) {
    try {
      undo.push(...((await gesture(lead)) ?? []));
    } catch (error) {
      failed.push({ lead, reason: errorMessage(error) });
    }
    progress.value = { done: progress.value.done + 1, total: list.length };
  }
  progress.value = null;
  selectAll(failed.map(({ lead }) => lead));
  const count = list.length - failed.length;
  if (count) toastUndo(done(count), undo);
  if (failed.length)
    toast(
      tr('{count} {count:client n’a pas changé|clients n’ont pas changé} : {names}. {reason}', {
        count: failed.length,
        names: failed
          .slice(0, 3)
          .map(({ lead }) => leadName(lead))
          .join(', '),
        reason: failed[0]!.reason,
      }),
      'danger',
    );
}
