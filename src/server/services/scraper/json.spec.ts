import { describe, expect, it } from 'vitest';

import { fetchPublicJson, redirectTarget } from './json.js';

const from = new URL('https://api.exemple.fr/v1/search');

describe('redirectTarget', () => {
  it('follows a redirect on the same site, key included', () => {
    expect(redirectTarget(from, '/v2/search', 301, { secret: true })).toBe(
      'https://api.exemple.fr/v2/search',
    );
  });

  it.each(['https://autre.fr/', 'http://api.exemple.fr/v1', 'https://api.exemple.fr:444/'])(
    'never takes the key to %s',
    (location) => {
      expect(() => redirectTarget(from, location, 302, { secret: true })).toThrow(/your key/);
      expect(redirectTarget(from, location, 302, {})).toBe(new URL(location).href);
    },
  );

  it('resends the content only if the redirect asks for it', () => {
    expect(() => redirectTarget(from, '/b', 302, { method: 'POST' })).toThrow();
    expect(redirectTarget(from, '/b', 308, { method: 'POST' })).toBe('https://api.exemple.fr/b');
  });
});

describe('fetchPublicJson', () => {
  it.each([
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://[::ffff:10.0.0.1]/',
    'http://localhost./',
    'ftp://exemple.fr/',
  ])('refuses %s before sending anything', async (url) => {
    await expect(fetchPublicJson(url)).rejects.toThrow();
  });
});
