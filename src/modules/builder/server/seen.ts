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

const waiting = new Map<number, (seen: Seen) => void>();
let lastCheck = 0;

/** Null: nobody answered */
export function waitForPage(signal: AbortSignal): { check: number; seen: Promise<Seen | null> } {
  const check = (lastCheck += 1);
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
    waiting.set(check, finish);
  });
  return { check, seen };
}

export const pageSeen = (check: number, seen: Seen): void => waiting.get(check)?.(seen);
