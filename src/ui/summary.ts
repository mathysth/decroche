import { ref } from 'vue';

import type { AppSummary } from '../shared/types';
import { api } from './api';

/** Shared summary (budget, counters, collections in progress), refreshed by views */
export const summary = ref<AppSummary | null>(null);

export async function refreshSummary(): Promise<void> {
  try {
    summary.value = await api.get<AppSummary>('/summary');
  } catch {
    // server stopped: the views' error banner is enough
  }
}
