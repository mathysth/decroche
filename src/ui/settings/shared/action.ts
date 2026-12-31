/**
 * Gestes d'une page, l'un après l'autre : deux interrupteurs touchés coup sur coup partent tous les deux, dans l'ordre.
 * `busy` porte le nom du geste en cours ; un refus du serveur s'affiche en message et `run` rend `null`.
 */
import { ref } from 'vue';

import { errorMessage } from '../../api';
import { toast } from '../../feedback';

export function useAction() {
  const busy = ref<string | null>(null);
  let queue: Promise<unknown> = Promise.resolve();

  function run<T>(name: string, action: () => Promise<T>): Promise<T | null> {
    const next = queue.then(async () => {
      busy.value = name;
      try {
        return await action();
      } catch (error) {
        toast(errorMessage(error), 'danger');
        return null;
      } finally {
        busy.value = null;
      }
    });
    queue = next;
    return next;
  }

  return { busy, run };
}
