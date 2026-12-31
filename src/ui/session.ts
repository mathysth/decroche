/** Compte connecté, chargé au démarrage par main.ts avant de monter l'application */
import { computed, ref } from 'vue';

import type { AccountOption, CurrentUser } from '../shared/accounts';
import { api } from './api';

export const me = ref<CurrentUser | null>(null);
export const isAdmin = computed(() => me.value?.role === 'admin');

/** Comptes pour « Assigné à » (admin), chargés à la demande */
export const accountOptions = ref<AccountOption[]>([]);
export async function loadAccountOptions(): Promise<void> {
  accountOptions.value = await api.get<AccountOption[]>('/accounts/options');
}

/** Ce qu'on garde dans le navigateur pour ne rien perdre (voir kept.ts) commence par ces mots */
export const KEPT_PREFIX = 'decroche.kept.';

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } finally {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(KEPT_PREFIX)) localStorage.removeItem(key);
    // Rechargement complet : aucune donnée de la session précédente ne reste en mémoire
    window.location.assign('/');
  }
}
