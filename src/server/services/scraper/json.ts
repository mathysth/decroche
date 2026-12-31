/**
 * Lire une réponse JSON à une adresse tapée par quelqu'un : mêmes garde-fous que pour une page (url-safety), à chaque
 * redirection aussi. Une clé ne quitte jamais le site pour lequel elle a été donnée. Les erreurs ne citent que le nom du
 * site : l'adresse complète peut porter une clé.
 */
import { Agent, fetch, type Response } from 'undici';

import { HttpError } from '../../lib/http-client.js';
import { FetchError, readLimited, USER_AGENT } from './fetcher.js';
import { assertPublicUrl, publicLookup } from './url-safety.js';

const publicOnly = new Agent({ connect: { lookup: publicLookup } });
const MAX_REDIRECTS = 3;

export interface JsonRequest {
  method?: 'GET' | 'POST';
  headers?: Readonly<Record<string, string>>;
  /** Déjà en JSON */
  body?: string;
  /** La demande porte une clé, dans un en-tête ou dans l'adresse */
  secret?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
}

/** Ce que devient la demande après une redirection ; lève si elle emmènerait la clé ailleurs. Pur, testé. */
export function redirectTarget(
  from: URL,
  location: string,
  status: number,
  request: Pick<JsonRequest, 'method' | 'secret'>,
): string {
  let next: URL;
  try {
    next = new URL(location, from);
  } catch {
    throw new FetchError(`${from.host} renvoie vers une adresse illisible.`);
  }
  if (request.secret && next.origin !== from.origin)
    throw new FetchError(
      `${from.host} renvoie vers un autre site (${next.host}) : ta clé n’y est pas envoyée. Écris directement la bonne adresse.`,
    );
  if (request.method === 'POST' && status !== 307 && status !== 308)
    throw new FetchError(
      `${from.host} renvoie vers une autre adresse. Écris directement la bonne.`,
    );
  return next.href;
}

export async function fetchPublicJson(rawUrl: string, request: JsonRequest = {}): Promise<unknown> {
  const { method = 'GET', timeoutMs = 15_000, maxBytes = 5 * 1024 * 1024 } = request;
  const signal = AbortSignal.timeout(timeoutMs);
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicUrl(current);
    if (request.secret && url.protocol !== 'https:')
      throw new FetchError('Avec une clé, l’adresse doit commencer par https://');
    let response: Response;
    let text: string;
    try {
      response = await fetch(url, {
        method,
        redirect: 'manual',
        dispatcher: publicOnly,
        signal,
        ...(method === 'POST' && request.body !== undefined ? { body: request.body } : {}),
        headers: {
          accept: 'application/json',
          'user-agent': USER_AGENT,
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
          ...request.headers,
        },
      });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location) throw new FetchError(`${url.host} renvoie ailleurs, sans dire où.`);
        current = redirectTarget(url, location, response.status, request);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        const wait = Number(response.headers.get('retry-after'));
        throw new HttpError(
          `${url.host} a répondu une erreur (HTTP ${response.status}).`,
          response.status,
          Number.isFinite(wait) && wait > 0 ? wait : null,
        );
      }
      if (!/^[\w.+/-]*\bjson\b/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        throw new FetchError(`${url.host} n’a pas répondu en JSON.`);
      }
      text = (await readLimited(response, maxBytes)).toString('utf8');
    } catch (error) {
      if (error instanceof FetchError || error instanceof HttpError) throw error;
      const late =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new FetchError(
        late ? `${url.host} met trop de temps à répondre.` : `${url.host} ne répond pas.`,
      );
    }
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new FetchError(`${url.host} n’a pas répondu en JSON.`);
    }
  }
  throw new FetchError('Trop de redirections.');
}
