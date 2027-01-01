/**
 * HTTP requests to open sources: generic User-Agent (no personal data in headers), maximum timeout and minimum spacing
 * per service (Nominatim: 1 request per second; Recherche d'entreprises: 7 per second at most, we make 3).
 */

/** Identifies the tool without personal data (usage policy of Nominatim and the Recherche d'entreprises API) */
export const SOURCES_USER_AGENT = 'Decroche/1.0';

const lastCall = new Map<string, number>();
const chains = new Map<string, Promise<unknown>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs fn while keeping a minimum spacing between two calls to the same service (one queue per service: concurrent
 * calls wait their turn).
 */
export function throttled<T>(
  service: string,
  minIntervalMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  const previous = chains.get(service) ?? Promise.resolve();
  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const wait = (lastCall.get(service) ?? 0) + minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait);
      try {
        return await fn();
      } finally {
        lastCall.set(service, Date.now());
      }
    });
  chains.set(service, next);
  return next;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds: number | null = null,
  ) {
    super(message);
  }
}

export async function fetchJson<T = unknown>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = 30_000, headers, ...rest } = init;
  const response = await fetch(url, {
    ...rest,
    headers: { accept: 'application/json', 'user-agent': SOURCES_USER_AGENT, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const retryAfter = Number(response.headers.get('retry-after'));
    throw new HttpError(
      `HTTP ${response.status}`,
      response.status,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    );
  }
  return (await response.json()) as T;
}

/** One retry after a 429 (Retry-After honored, 10 s at most) or a 5xx error */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpError && (error.status === 429 || error.status >= 500)) {
      await sleep(Math.min(10, error.retryAfterSeconds ?? 2) * 1000);
      return fn();
    }
    throw error;
  }
}
