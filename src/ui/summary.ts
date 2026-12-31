import { ref } from 'vue';

import type { AppSummary } from '../shared/types';
import { api } from './api';

/** Résumé partagé (budget, compteurs, collectes en cours), rafraîchi par les vues */
export const summary = ref<AppSummary | null>(null);

export async function refreshSummary(): Promise<void> {
  try {
    summary.value = await api.get<AppSummary>('/summary');
  } catch {
    // serveur arrêté : la bannière d'erreur des vues suffit
  }
}
