/**
 * A page's actions, one after another: two switches hit in quick succession both go through, in order. `busy` holds the
 * name of the action in progress; a server refusal is shown as a message and `run` returns `null`.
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
