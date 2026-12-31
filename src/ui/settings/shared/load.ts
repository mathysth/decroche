/**
 * Lecture d'une page de réglages : ses données, ou l'erreur que `LoadState` montre avec « Réessayer ». Une page peut se
 * relire toutes les trente secondes pendant qu'on y change un réglage : une réponse partie avant ce changement est jetée,
 * elle remettrait l'ancienne valeur à l'écran.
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
