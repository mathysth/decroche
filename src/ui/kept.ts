/**
 * What isn't finished: a call to note, a message, a note, a series of calls. Kept in this browser for this account,
 * until sign-out: closing the tab by mistake loses nothing. Two tabs see the same thing.
 */
import { ref, watch, type Ref } from 'vue';

import { KEPT_PREFIX, me } from './session';

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
}

/**
 * `read` receives what was kept, possibly from an earlier version: it takes back only what still makes sense. It is
 * used only on opening: what another tab has just written is in progress, we take it as is.
 */
export function kept<T>(name: string, read: (value: unknown) => T): Ref<T> {
  const value = ref(read(null)) as Ref<T>;
  let key = '';
  /** Comes from another tab: rewriting it would erase what is being typed there meanwhile */
  let received: string | null = null;
  watch(
    () => me.value?.id,
    (id) => {
      key = id ? `${KEPT_PREFIX}${id}.${name}` : '';
      value.value = read(key ? parse(localStorage.getItem(key)) : null);
    },
    { immediate: true, flush: 'sync' },
  );
  watch(
    value,
    (next) => {
      const text = JSON.stringify(next);
      const echo = text === received;
      received = null;
      if (!key || echo) return;
      try {
        localStorage.setItem(key, text);
      } catch {
        // Browser without storage: the open tab remains
      }
    },
    { deep: true },
  );
  // Outside the browser (the tests), there is no other tab
  globalThis.window?.addEventListener('storage', (event) => {
    if (event.key !== key || event.newValue === null) return;
    received = event.newValue;
    value.value = parse(event.newValue) as T;
  });
  return value;
}

/** A text started per client; once emptied, it no longer exists */
export const keptTexts = (name: string): Ref<Record<string, string>> =>
  kept(name, (value) =>
    Object.fromEntries(
      Object.entries((value ?? {}) as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && !!entry[1].trim(),
      ),
    ),
  );
