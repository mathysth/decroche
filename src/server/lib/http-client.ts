/**
 * Requêtes HTTP vers les sources ouvertes : User-Agent générique (aucune donnée personnelle dans les en-têtes), délai
 * maximal et espacement minimal par service (Nominatim : 1 requête par seconde ; Recherche d'entreprises : 7 par
 * seconde au plus, on en fait 3).
 */

/** Identifie l'outil sans donnée personnelle (politique d'usage de Nominatim et de l'API Recherche d'entreprises) */
export const SOURCES_USER_AGENT = 'Decroche/1.0';

const lastCall = new Map<string, number>();
const chains = new Map<string, Promise<unknown>>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Exécute fn en respectant un espacement minimal entre deux appels du même service (file d'attente par service : les
 * appels concurrents attendent leur tour).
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

/** Une nouvelle tentative après un 429 (Retry-After respecté, 10 s au plus) ou une erreur 5xx */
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
