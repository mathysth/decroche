/**
 * Reading a settings page: its data, or the error that `LoadState` shows with “Retry”. A page may reread itself every
 * thirty seconds while a setting is being changed on it: a response sent before that change is discarded, it would put
 * the old value back on screen.
 */
import { computed, onMounted, ref, shallowRef } from 'vue';

import { errorMessage } from '../../api';

export function useLoad<T>(read: () => Promise<T>) {
  const value = shallowRef<T | null>(null);
  const error = ref<string | null>(null);
  let turn = 0;

  function keep(next: T | null): void {
    value.value = next;
    error.value = null;
  }
  const data = computed<T | null>({
    get: () => value.value,
    set: (next) => {
      turn += 1;
      keep(next);
    },
  });

  async function load(): Promise<void> {
    const mine = ++turn;
    try {
      const next = await read();
      if (mine === turn) keep(next);
    } catch (e) {
      if (mine === turn) error.value = errorMessage(e);
    }
  }
  onMounted(load);

  return { data, error, load };
}
