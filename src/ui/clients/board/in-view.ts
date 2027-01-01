/**
 * Nothing disappears from under your hand. A client just moved or filled in may no longer match the tab or filter: it
 * stays in sight, to be reread, until you look at another list.
 */
import { computed, ref, watch } from 'vue';

import type { LeadSummary } from '../../../shared/types';
import { leads } from '../../leads';
import { filters, listed, query, tab } from '../list';

const touched = ref<ReadonlySet<number>>(new Set());
watch([tab, query, filters], () => (touched.value = new Set()));

export function keepInView(id: number): void {
  touched.value = new Set([...touched.value, id]);
}

/** Those no longer in the list, to add to what it shows */
export const keptInView = computed<LeadSummary[]>(() => {
  if (!touched.value.size) return [];
  const ids = new Set(listed.value.map((lead) => lead.id));
  return leads.value.filter(({ id }) => touched.value.has(id) && !ids.has(id));
});
