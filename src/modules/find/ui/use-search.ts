/** An open search: its state, reread while it runs, and one action at a time on it */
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

  /** Changes made here: a read sent before one of them is already stale when it arrives */
  let edits = 0;
  /** The new state the server returns after an action */
  function update(next: DiscoverySearchDetail): void {
    edits += 1;
    detail.value = keepSame(detail.value, next);
  }
  /** A modified candidate (contact, competitor, other site): the server's response takes its place */
  function replaceItem(item: DiscoveryItem): void {
    if (!detail.value) return;
    edits += 1;
    const items = detail.value.items.map((other) => (other.id === item.id ? item : other));
    detail.value = { ...detail.value, items };
  }

  /* ---- Read, one after another: an old response never arrives after a more recent one --------------- */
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

  /** One action at a time; false if it didn't go through */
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
  /** Action whose response is the new state of the search */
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
  // Finished: the list and the month's budget have moved
  watch(active, (now, before) => {
    if (!before || now) return;
    void loadSearches();
    void refreshSummary();
  });

  return { detail, error, missing, busy, active, load, attempt, act, update, replaceItem };
}
export type OpenSearch = ReturnType<typeof useSearch>;
