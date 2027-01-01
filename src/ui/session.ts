/** Signed-in account, loaded at startup by main.ts before mounting the app */
import { computed, ref } from 'vue';

import type { AccountOption, CurrentUser } from '../shared/accounts';
import { api } from './api';

export const me = ref<CurrentUser | null>(null);
export const isAdmin = computed(() => me.value?.role === 'admin');

/** Accounts for “Assigned to” (admin), loaded on demand */
export const accountOptions = ref<AccountOption[]>([]);
export async function loadAccountOptions(): Promise<void> {
  accountOptions.value = await api.get<AccountOption[]>('/accounts/options');
}

/** What is kept in the browser so nothing is lost (see kept.ts) starts with these words */
export const KEPT_PREFIX = 'decroche.kept.';

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } finally {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(KEPT_PREFIX)) localStorage.removeItem(key);
    // Full reload: no data from the previous session stays in memory
    window.location.assign('/');
  }
}
