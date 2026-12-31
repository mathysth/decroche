import { describe, expect, it } from 'vitest';

import { changeWebsites, parseWebsites } from './websites.js';

const main = 'https://studio.fr/';
const page = 'https://www.concurrent.com/lieux/studio';

describe('changeWebsites', () => {
  it('ajoute un lien une seule fois, jamais le site principal', () => {
    expect(changeWebsites(main, [], { add: page })).toEqual([page]);
    expect(changeWebsites(main, [page], { add: 'http://concurrent.com/lieux/studio/' })).toEqual([
      page,
    ]);
    expect(changeWebsites(main, [], { add: 'http://www.studio.fr' })).toEqual([]);
  });

  it('garde deux pages différentes du même site', () => {
    const second = 'https://concurrent.com/lieux/studio-2';
    expect(changeWebsites(main, [page], { add: second })).toEqual([page, second]);
  });

  it('retire le lien demandé', () => {
    expect(changeWebsites(main, [page], { remove: page })).toEqual([]);
  });
});

it('écarte un lien qui n’est pas une adresse web', () => {
  expect(parseWebsites(JSON.stringify(['javascript:alert(1)', page]))).toEqual([page]);
  expect(parseWebsites(null)).toEqual([]);
});
