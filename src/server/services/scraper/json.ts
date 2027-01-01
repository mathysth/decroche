/**
 * Reading a JSON response from an address typed by someone: same safeguards as for a page (url-safety), on every
 * redirect too. A key never leaves the site it was given for. Errors only name the site: the full address may carry a
 * key.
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
  /** Already JSON */
  body?: string;
  /** The request carries a key, in a header or in the address */
  secret?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
}

/** What the request becomes after a redirect; throws if it would take the key elsewhere. Pure, tested. */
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
    throw new FetchError(`${from.host} redirects to an address that can’t be read.`);
  }
  if (request.secret && next.origin !== from.origin)
    throw new FetchError(
      `${from.host} redirects to another site (${next.host}): your key isn’t sent there. Write the right address directly.`,
    );
  if (request.method === 'POST' && status !== 307 && status !== 308)
    throw new FetchError(
      `${from.host} redirects to another address. Write the right one directly.`,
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
      throw new FetchError('With a key, the address must start with https://');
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
        if (!location)
          throw new FetchError(`${url.host} redirects elsewhere, without saying where.`);
        current = redirectTarget(url, location, response.status, request);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        const wait = Number(response.headers.get('retry-after'));
        throw new HttpError(
          `${url.host} answered with an error (HTTP ${response.status}).`,
          response.status,
          Number.isFinite(wait) && wait > 0 ? wait : null,
        );
      }
      if (!/^[\w.+/-]*\bjson\b/i.test(response.headers.get('content-type') ?? '')) {
        await response.body?.cancel();
        throw new FetchError(`${url.host} didn’t answer in JSON.`);
      }
      text = (await readLimited(response, maxBytes)).toString('utf8');
    } catch (error) {
      if (error instanceof FetchError || error instanceof HttpError) throw error;
      const late =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      throw new FetchError(
        late ? `${url.host} takes too long to answer.` : `${url.host} doesn’t answer.`,
      );
    }
    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new FetchError(`${url.host} didn’t answer in JSON.`);
    }
  }
  throw new FetchError('Too many redirects.');
}
