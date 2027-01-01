/**
 * The request sent to an added source: the address and body with their variables filled in, and the key in its place.
 * Pure functions, tested in request.spec.ts; reading goes through the core safeguards (`fetchPublicJson`).
 */
import { BadRequestError, checkUrlShape, type JsonRequest } from '../../../../../sdk/server.js';
import {
  type OwnSourceConfig,
  type Variable,
  VARIABLES,
  variablesIn,
} from '../../../shared/own-sources.js';

export type RequestConfig = Pick<OwnSourceConfig, 'url' | 'method' | 'body' | 'auth'>;
export type Values = Record<Variable, string>;

const ORIGIN = /^https?:\/\/[^/?#\s{}]+/i;
/** What the sending sets itself, or what would change the targeted site */
const OWN_HEADERS =
  /^(host|content-length|content-type|content-encoding|transfer-encoding|connection|keep-alive|upgrade|te|trailer|expect|cookie|origin|referer|proxy-.*|sec-.*|x-forwarded-.*|forwarded)$/i;
const KEY_NAME =
  /^(api[-_]?key|key|access[-_]?key|token|api[-_]?token|access[-_]?token|auth|secret|client[-_]?secret|password|pwd)$/i;

function parsedBody({ method, body }: RequestConfig): unknown {
  if (method !== 'POST' || !body.trim()) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    throw new BadRequestError(
      'Ce qu’on envoie n’est pas du JSON. Les variables aussi se mettent entre guillemets : "{lat}".',
    );
  }
}
function checkKeys(value: unknown): void {
  if (typeof value !== 'object' || value === null) return;
  for (const [name, child] of Object.entries(value)) {
    if (KEY_NAME.test(name) && typeof child === 'string' && child && !/^\{\w+\}$/.test(child))
      throw new BadRequestError(KEY_IN_CLEAR);
    checkKeys(child);
  }
}
const KEY_IN_CLEAR =
  'Ne mets pas ta clé dans l’adresse ni dans ce qu’on envoie : écris-la dans « Clé », elle y est gardée chiffrée.';

/** Rejects a badly written request, before anything is sent. The key does not need to be known. */
export function checkRequest(config: RequestConfig): void {
  const { url, body, auth } = config;
  if (!ORIGIN.test(url))
    throw new BadRequestError(
      'L’adresse doit commencer par https:// et le nom du site, sans variable dedans.',
    );
  const unknown = variablesIn(url + (config.method === 'POST' ? body : '')).find(
    (name) => !VARIABLES.includes(name as Variable),
  );
  if (unknown) throw new BadRequestError(`Variable inconnue : {${unknown}}`);
  // Numbers go anywhere a word goes
  const example = Object.fromEntries(VARIABLES.map((name) => [name, '1'])) as Values;
  const target = checkUrlShape(fillUrl(url, example));
  for (const [name, value] of new URL(url).searchParams)
    if (KEY_NAME.test(name) && value && !/^\{\w+\}$/.test(value))
      throw new BadRequestError(KEY_IN_CLEAR);
  checkKeys(parsedBody(config));
  if (auth.place === 'none') return;
  if (target.protocol !== 'https:')
    throw new BadRequestError('Avec une clé, l’adresse doit commencer par https://');
  if (auth.place === 'header') {
    if (!/^[a-z0-9!#$%&'*+.^_`|~-]{1,60}$/i.test(auth.name) || OWN_HEADERS.test(auth.name))
      throw new BadRequestError('Ce nom d’en-tête ne va pas. Il ressemble à X-Api-Key.');
  } else if (auth.place === 'query') {
    if (!/^[\w.[\]-]{1,60}$/.test(auth.name))
      throw new BadRequestError('Ce nom de paramètre ne va pas. Il ressemble à api_key.');
    if (target.searchParams.has(auth.name))
      throw new BadRequestError(`« ${auth.name} » est déjà dans l’adresse : enlève-le.`);
  }
}

/** A key fits on one line, without accents: nothing that could add a header */
export function checkKey(key: string): string {
  const clean = key.trim();
  if (!/^[\x20-\x7e]{6,2000}$/.test(clean))
    throw new BadRequestError('Cette clé ne va pas : vérifie que tu l’as copiée en entier.');
  return clean;
}

const fill = (text: string, values: Values, write: (value: string) => string): string =>
  text.replace(/\{([a-z_]{1,30})\}/gi, (whole, name: string) =>
    name in values ? write(values[name as Variable]) : whole,
  );
const fillUrl = (url: string, values: Values) => fill(url, values, encodeURIComponent);

/** “{lat}” alone in its quotes becomes a number, as most services expect */
function fillBody(value: unknown, values: Values): unknown {
  if (typeof value === 'string') {
    const alone = /^\{([a-z_]{1,30})\}$/i.exec(value)?.[1];
    if (alone && NUMBERS.has(alone)) return Number(values[alone as Variable]);
    return fill(value, values, (text) => text);
  }
  if (Array.isArray(value)) return value.map((item) => fillBody(item, values));
  if (typeof value === 'object' && value !== null)
    return Object.fromEntries(
      Object.entries(value).map(([name, child]) => [name, fillBody(child, values)]),
    );
  return value;
}
const NUMBERS = new Set<string>(['lat', 'lng', 'radius', 'radius_km', 'limit', 'page', 'offset']);

export function buildRequest(
  config: RequestConfig,
  values: Values,
  key: string | null,
): { url: string; request: JsonRequest } {
  const { auth, method } = config;
  const url = new URL(fillUrl(config.url, values));
  if (url.origin !== new URL(ORIGIN.exec(config.url)![0]).origin)
    throw new BadRequestError('L’adresse ne mène plus au même site.');
  const body = parsedBody(config);
  const headers: Record<string, string> = {};
  if (key && auth.place === 'bearer') headers.authorization = `Bearer ${key}`;
  if (key && auth.place === 'header') headers[auth.name.toLowerCase()] = key;
  if (key && auth.place === 'query')
    url.search += `${url.search ? '&' : '?'}${encodeURIComponent(auth.name)}=${encodeURIComponent(key)}`;
  return {
    url: url.href,
    request: {
      method,
      headers,
      secret: key !== null && auth.place !== 'none',
      ...(body === undefined ? {} : { body: JSON.stringify(fillBody(body, values)) }),
    },
  };
}

export const requestOrigin = (url: string): string | null => {
  const origin = ORIGIN.exec(url)?.[0];
  try {
    return origin ? new URL(origin).origin : null;
  } catch {
    return null;
  }
};

/** A service may repeat the key in its response: it will go neither to the screen nor to the database */
export function withoutKey<T>(answer: T, key: string | null): T {
  if (!key) return answer;
  const forms = [...new Set([key, encodeURIComponent(key), encodeURI(key)])];
  const hide = (text: string) => forms.reduce((kept, form) => kept.replaceAll(form, '…'), text);
  const visit = (value: unknown): unknown => {
    if (typeof value === 'string') return hide(value);
    if (Array.isArray(value)) return value.map(visit);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.entries(value).map(([name, child]) => [hide(name), visit(child)]),
    );
  };
  return visit(answer) as T;
}
