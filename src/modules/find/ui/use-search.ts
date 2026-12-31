/** Une recherche ouverte : son état, relu pendant qu'elle tourne, et une action à la fois dessus */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from 'vue';

import { api, ApiError, errorMessage, refreshSummary, toast } from '../../../sdk/ui';

import type { DiscoveryItem, DiscoverySearchDetail } from '../shared/types';
import { keepSame } from './same';
import { loadSearches } from './searches';
import { isActive } from './words';

export function useSearch(id: number) {
  const detail = shallowRef<DiscoverySearchDetail | null>(null);
  const error = ref('');
  const missing = ref(false);
  const busy = ref(false);
  const active = computed(() => !!detail.value && isActive(detail.value.status));

  /** Changements faits ici : une lecture partie avant l'un d'eux est déjà périmée à son arrivée */
  let edits = 0;
  /** Le nouvel état que le serveur rend après une action */
  function update(next: DiscoverySearchDetail): void {
    edits += 1;
    detail.value = keepSame(detail.value, next);
  }
  /** Un candidat modifié (contact, concurrent, autre site) : la réponse du serveur prend sa place */
  function replaceItem(item: DiscoveryItem): void {
    if (!detail.value) return;
    edits += 1;
    const items = detail.value.items.map((other) => (other.id === item.id ? item : other));
    detail.value = { ...detail.value, items };
  }

  /* ---- Lire, une fois après l'autre : une vieille réponse n'arrive jamais après une plus récente ---- */
  let line = Promise.resolve();
  let waiting = 0;
  async function read(): Promise<void> {
    const before = edits;
    try {
      const next = await api.get<DiscoverySearchDetail>(`/modules/find/searches/${id}`);
      if (before !== edits) return await read();
      detail.value = keepSame(detail.value, next);
      error.value = '';
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) error.value = errorMessage(e);
      else [missing.value, detail.value] = [true, null];
    }
  }
  function load(): Promise<void> {
    waiting += 1;
    return (line = line.then(read).finally(() => (waiting -= 1)));
  }

  /** Une action à la fois ; faux si elle n'est pas passée */
  async function attempt(task: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      await task();
      return true;
    } catch (e) {
      toast(errorMessage(e), 'danger');
      return false;
    } finally {
      busy.value = false;
    }
  }
  /** Action dont la réponse est le nouvel état de la recherche */
  const act = (task: () => Promise<DiscoverySearchDetail>) =>
    attempt(async () => update(await task()));

  let timer = 0;
  onMounted(() => {
    void load();
    timer = window.setInterval(() => {
      if (active.value && !busy.value && !waiting && !document.hidden) void load();
    }, 3000);
  });
  onUnmounted(() => window.clearInterval(timer));
  // Fini : la liste et le budget du mois ont bougé
  watch(active, (now, before) => {
    if (!before || now) return;
    void loadSearches();
    void refreshSummary();
  });

  return { detail, error, missing, busy, active, load, attempt, act, update, replaceItem };
}
export type OpenSearch = ReturnType<typeof useSearch>;
