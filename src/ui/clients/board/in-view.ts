/**
 * Rien ne disparaît sous la main. Un client qu'on vient de déplacer ou de remplir peut ne plus répondre à
 * l'onglet ou au filtre : il reste sous les yeux, pour se relire, jusqu'à ce qu'on regarde une autre liste.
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

/** Ceux qui ne sont plus dans la liste, à ajouter à ce qu'elle montre */
export const keptInView = computed<LeadSummary[]>(() => {
  if (!touched.value.size) return [];
  const ids = new Set(listed.value.map((lead) => lead.id));
  return leads.value.filter(({ id }) => touched.value.has(id) && !ids.has(id));
});
