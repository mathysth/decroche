/**
 * Work in progress, across all services. Restoring a backup while a job is running would mix two databases: it read the
 * old one and would write into the new one, where the same number means another client.
 *
 * Names are shown to the admin: in lowercase, to be translated in ui/locales/en-server.ts.
 */
const running = new Map<string, number>();
const watchers = new Map<string, () => boolean>();

/** Reports a start; returns the function to call once, at the end */
export function beginActivity(name: string): () => void {
  running.set(name, (running.get(name) ?? 0) + 1);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const left = running.get(name)! - 1;
    if (left > 0) running.set(name, left);
    else running.delete(name);
  };
}

/** Reports a job until the end of its promise, successful or not */
export async function trackActivity<T>(name: string, promise: Promise<T>): Promise<T> {
  const end = beginActivity(name);
  try {
    return await promise;
  } finally {
    end();
  }
}

/** For a service that already knows whether it is working (task queue…): queried on every request */
export function watchActivity(name: string, isActive: () => boolean): void {
  watchers.set(name, isActive);
}

/** Names of jobs in progress, without duplicates */
export function activeWork(): string[] {
  const watched = [...watchers].filter(([, isActive]) => isActive()).map(([name]) => name);
  return [...new Set([...running.keys(), ...watched])];
}
