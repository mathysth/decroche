import { randomUUID } from 'node:crypto';

import { NotFoundError } from '../../../sdk/server.js';

/**
 * The AI only knows that a module works once its page has been drawn, with the real data. The editor draws it in the browser
 * of the person who asked, then says here what came out.
 */
export interface Seen {
  /** What broke; null when the page is there */
  problem: string | null;
  /** The page on screen; null when the module has nothing to show */
  page: string | null;
}

/** Long enough for a page that reads a lot; a closed or sleeping tab answers nothing */
const WAIT_MS = 15_000;

const waiting = new Map<string, { appId: string; finish: (seen: Seen) => void }>();

/** Null: nobody answered */
export function waitForPage(
  appId: string,
  signal: AbortSignal,
): { check: string; seen: Promise<Seen | null> } {
  // Nobody but the tab that is asked can answer: what it says goes to the AI
  const check = randomUUID();
  const seen = new Promise<Seen | null>((resolve) => {
    const finish = (answer: Seen | null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      waiting.delete(check);
      resolve(answer);
    };
    const stop = () => finish(null);
    const timer = setTimeout(stop, WAIT_MS);
    signal.addEventListener('abort', stop);
    waiting.set(check, { appId, finish });
  });
  return { check, seen };
}

export function pageSeen(appId: string, check: string, seen: Seen): void {
  const asked = waiting.get(check);
  if (asked?.appId !== appId) throw new NotFoundError('Vérification introuvable');
  asked.finish(seen);
}
