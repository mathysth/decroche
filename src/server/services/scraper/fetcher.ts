/**
 * Careful download of a page or image: 15 s timeout, capped size, redirects followed by hand (each step goes through
 * the url-safety safeguards again).
 */
import { Agent, fetch, type Response } from 'undici';

import { fullSizeImageUrl } from '../../../shared/normalize.js';
import { assertPublicUrl, publicLookup, UnsafeUrlError } from './url-safety.js';

export const USER_AGENT = 'Decroche/1.0';
export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const publicOnly = new Agent({ connect: { lookup: publicLookup } });

export class FetchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FetchError';
  }
}

export interface FetchedResource {
  url: string;
  contentType: string;
  body: Buffer;
}

export interface SafeFetchOptions {
  maxBytes: number;
  accept: string;
  /** Accepted content types (prefixes: “text/html”, “image/”) */
  contentTypes: readonly string[];
}

/** Body of a response, refused beyond `maxBytes` */
export async function readLimited(
  response: Pick<Response, 'headers' | 'body'> | Pick<globalThis.Response, 'headers' | 'body'>,
  maxBytes: number,
): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length') ?? '0');
  if (declared > maxBytes) throw new FetchError(`Fichier trop lourd (${declared} octets)`);
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new FetchError(`Fichier trop lourd (plus de ${maxBytes} octets)`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions,
): Promise<FetchedResource> {
  let current = rawUrl;
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicUrl(current);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        dispatcher: publicOnly,
        signal,
        headers: {
          'user-agent': USER_AGENT,
          accept: options.accept,
          'accept-language': 'fr,en;q=0.8',
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new FetchError(`Délai dépassé (${FETCH_TIMEOUT_MS / 1000} s) : ${url.href}`);
      }
      throw new FetchError(`Connexion impossible : ${url.href}`);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new FetchError(`Redirection sans destination : ${url.href}`);
      current = new URL(location, url).href;
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new FetchError(`HTTP ${response.status} : ${url.href}`);
    }
    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    if (!options.contentTypes.some((prefix) => contentType.startsWith(prefix))) {
      await response.body?.cancel();
      throw new FetchError(`Type de contenu refusé (${contentType || 'inconnu'}) : ${url.href}`);
    }
    const body = await readLimited(response, options.maxBytes);
    return { url: url.href, contentType, body };
  }
  throw new FetchError(`Trop de redirections : ${rawUrl}`);
}

export function fetchHtml(url: string): Promise<FetchedResource> {
  return safeFetch(url, {
    maxBytes: MAX_PAGE_BYTES,
    accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
    contentTypes: ['text/html', 'application/xhtml+xml'],
  });
}

export function fetchImage(url: string, maxBytes: number): Promise<FetchedResource> {
  // No AVIF requested: modules only take JPEG, PNG and WebP; a host's thumbnail is replaced by the full-size image
  return safeFetch(fullSizeImageUrl(url), {
    maxBytes,
    accept: 'image/webp,image/jpeg,image/png;q=0.9,image/*;q=0.5',
    contentTypes: ['image/'],
  });
}

export interface ProbeResult {
  /** Last HTTP status received (after redirects) */
  status: number;
  finalUrl: string;
}

/**
 * Does the site respond? GET (many servers refuse HEAD) without reading the body, redirects followed by hand with the
 * same safeguards as safeFetch. Throws FetchError or UnsafeUrlError if the address is refused or unreachable.
 */
export async function probeUrl(rawUrl: string, timeoutMs = 10_000): Promise<ProbeResult> {
  let current = rawUrl;
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const url = await assertPublicUrl(current);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: 'manual',
        dispatcher: publicOnly,
        signal,
        headers: {
          'user-agent': USER_AGENT,
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          'accept-language': 'fr,en;q=0.8',
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new FetchError(`délai dépassé (${timeoutMs / 1000} s)`);
      }
      throw new FetchError('connexion impossible');
    }
    await response.body?.cancel().catch(() => undefined);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) return { status: response.status, finalUrl: url.href };
      current = new URL(location, url).href;
      continue;
    }
    return { status: response.status, finalUrl: url.href };
  }
  throw new FetchError('trop de redirections');
}

export { UnsafeUrlError };
