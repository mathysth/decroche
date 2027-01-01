import { describe, expect, it } from 'vitest';

import { buildRequest, checkKey, checkRequest, requestOrigin, withoutKey } from './request.js';
import { valuesFor } from './fetch.js';

type Config = Parameters<typeof checkRequest>[0];
const config = (more: Partial<Config> = {}): Config => ({
  url: 'https://api.exemple.fr/search?q={query}&near={city}',
  method: 'GET',
  body: '',
  auth: { place: 'none', name: '' },
  ...more,
});
const area = {
  label: 'Lyon, France',
  bbox: [4.77, 45.7, 4.9, 45.81] as [number, number, number, number],
  countryCode: 'FR',
};
const values = (page = 0) => valuesFor({ firstPage: 1, pageSize: 50 }, area, 'garage & co', page);
const KEY = 'sk-une-cle-secrete';

describe('checkRequest', () => {
  it('accepts a public address with its variables', () => {
    expect(() => checkRequest(config())).not.toThrow();
  });

  it.each([
    'http://localhost:4399/api',
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data/{query}',
    'http://[::1]/{query}',
    'https://{city}.exemple.fr/',
    'https://{query}/',
    'file:///etc/passwd',
    'https://user:pass@exemple.fr/',
    'https://api.exemple.fr:22/{query}',
    'https://api.exemple.fr/?q={inconnue}',
    'https://api.exemple.fr/?q={query}&api_key=abcdef123',
  ])('refuse %s', (url) => {
    expect(() => checkRequest(config({ url }))).toThrow();
  });

  it('refuses badly written content, or a key written into it', () => {
    const post = (body: string) => () => checkRequest(config({ method: 'POST', body }));
    expect(post('{"q":"{query}","lat":"{lat}"}')).not.toThrow();
    expect(post('{"q": {query}}')).toThrow(/JSON/);
    expect(post('{"auth":{"token":"abcdef"}}')).toThrow(/key/);
  });

  it('only sends a key over https, and never in a header that changes how the request is sent', () => {
    const auth = { place: 'header', name: 'X-Api-Key' } as const;
    expect(() => checkRequest(config({ auth }))).not.toThrow();
    expect(() => checkRequest(config({ url: 'http://api.exemple.fr/', auth }))).toThrow(/https/);
    for (const name of ['Host', 'Cookie', 'X-Forwarded-For', 'a b', 'x\r\ny', ''])
      expect(() => checkRequest(config({ auth: { place: 'header', name } }))).toThrow();
  });
});

describe('buildRequest', () => {
  it('writes the variables without breaking the address', () => {
    const { url, request } = buildRequest(config(), values(), null);
    expect(url).toBe('https://api.exemple.fr/search?q=garage%20%26%20co&near=Lyon');
    expect(request).toMatchObject({ method: 'GET', secret: false });
  });

  it('puts the key in its place, and only there', () => {
    const at = (auth: Config['auth']) => buildRequest(config({ auth }), values(), KEY);
    expect(at({ place: 'bearer', name: '' }).request.headers).toEqual({
      authorization: `Bearer ${KEY}`,
    });
    expect(at({ place: 'header', name: 'X-Api-Key' }).request.headers).toEqual({
      'x-api-key': KEY,
    });
    expect(at({ place: 'query', name: 'key' }).url).toMatch(new RegExp(`&key=${KEY}$`));
    expect(at({ place: 'bearer', name: '' }).url).not.toContain(KEY);
    expect(at({ place: 'bearer', name: '' }).request.secret).toBe(true);
  });

  it('fills the JSON: a lone number stays a number, a word doesn’t escape its quotes', () => {
    const body = '{"text":"{query} in {city}","limit":"{limit}","page":["{page}"]}';
    const { request } = buildRequest(
      config({ method: 'POST', body }),
      { ...values(2), query: '","admin":"1' },
      null,
    );
    expect(JSON.parse(request.body!)).toEqual({
      text: '","admin":"1 in Lyon',
      limit: 50,
      page: [3],
    });
  });

  it('moves on page after page', () => {
    expect(values(0)).toMatchObject({ page: '1', offset: '0', limit: '50', country: 'FR' });
    expect(values(2)).toMatchObject({ page: '3', offset: '100' });
  });
});

describe('key', () => {
  it('refuses what would add a header', () => {
    expect(checkKey(`  ${KEY} `)).toBe(KEY);
    for (const key of ['abc', 'a\r\nHost: b.fr', 'clé-accentuée'])
      expect(() => checkKey(key)).toThrow();
  });

  it('disappears from the response of a service that repeats it', () => {
    const answer = { args: { key: KEY }, list: [`Bearer ${KEY}`], [KEY]: 1, n: 2 };
    expect(JSON.stringify(withoutKey(answer, KEY))).not.toContain(KEY);
    expect(withoutKey(answer, KEY)).toMatchObject({ n: 2 });
  });

  it('recognises a change of site', () => {
    expect(requestOrigin('https://a.fr/x?q={query}')).toBe('https://a.fr');
    expect(requestOrigin('https://a.fr')).not.toBe(requestOrigin('https://a.fr.evil.com'));
    expect(requestOrigin('https://{city}.fr')).toBeNull();
  });
});
