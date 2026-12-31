/** Concurrents, chargés pour le choix sur une fiche et le filtre de la liste */
import { ref } from 'vue';

import { api, type LeadSummary } from '../../../sdk/ui';

import type { CompetitorSummary } from '../shared/competitors';

export const competitors = ref<CompetitorSummary[]>([]);

/** Concurrents à ajouter à un prospect ou un candidat, ou à lui retirer */
export interface CompetitorChange {
  add?: number[];
  remove?: number[];
}

export async function loadCompetitors(): Promise<void> {
  competitors.value = await api.get<CompetitorSummary[]>('/modules/competitors');
}

/** Concurrents chez qui est ce client */
export const linkedTo = (lead: Pick<LeadSummary, 'facts'>): { ids: number[]; names: string[] } =>
  (lead.facts.competitors as { ids: number[]; names: string[] } | undefined) ?? {
    ids: [],
    names: [],
  };
