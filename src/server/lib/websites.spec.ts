import { describe, expect, it } from 'vitest';

import { changeWebsites, parseWebsites } from './websites.js';

const main = 'https://studio.fr/';
const page = 'https://www.concurrent.com/lieux/studio';

describe('changeWebsites', () => {
  it('adds a link only once, never the main website', () => {
    expect(changeWebsites(main, [], { add: page })).toEqual([page]);
    expect(changeWebsites(main, [page], { add: 'http://concurrent.com/lieux/studio/' })).toEqual([
      page,
    ]);
    expect(changeWebsites(main, [], { add: 'http://www.studio.fr' })).toEqual([]);
  });

  it('keeps two different pages of the same website', () => {
    const second = 'https://concurrent.com/lieux/studio-2';
    expect(changeWebsites(main, [page], { add: second })).toEqual([page, second]);
  });

  it('removes the requested link', () => {
    expect(changeWebsites(main, [page], { remove: page })).toEqual([]);
  });
});

it('discards a link that isn’t a web address', () => {
  expect(parseWebsites(JSON.stringify(['javascript:alert(1)', page]))).toEqual([page]);
  expect(parseWebsites(null)).toEqual([]);
});
