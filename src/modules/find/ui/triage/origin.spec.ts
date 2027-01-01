import { describe, expect, it } from 'vitest';

import '../../../../testing/trade';

import type { DiscoveryItem } from '../../shared/types';
import { originOf } from './origin';

const item = (extra: Partial<DiscoveryItem>) =>
  ({
    website: null,
    phone: null,
    email: null,
    instagram: null,
    address: null,
    siret: null,
    discoveryNote: null,
    foundVia: null,
    manualFields: [],
    contactSources: {},
    fieldSources: {},
    origins: [],
    enrichments: {},
    pagesRead: [],
    sources: [],
    ...extra,
  }) as unknown as DiscoveryItem;

const textsOf = (rows: ReturnType<typeof originOf>) =>
  Object.fromEntries(rows.map(({ label, parts }) => [label, parts.map(({ text }) => text)]));

describe('originOf', () => {
  it('tells the story of a place found on the web, with no dangerous link or duplicate page', () => {
    const rows = textsOf(
      originOf(
        item({
          phone: '04 72 00 00 00',
          email: 'a@alma.fr',
          manualFields: ['email'],
          contactSources: { phone: 'https://alma.fr/contact' },
          foundVia: { query: 'château Lyon', sources: ['https://mariages.net'], round: 1 },
          enrichments: {
            capacite: { value: '250 assis', sources: ['https://alma.fr/salles'] },
            prix: { value: null, sources: ['https://alma.fr/tarifs'] },
          },
          pagesRead: ['https://alma.fr/', 'javascript:alert(1)'],
          sources: ['https://alma.fr/'],
        }),
        [
          { key: 'capacite', label: 'Capacity', description: '' },
          { key: 'prix', label: 'Hire price', description: '' },
        ],
      ),
    );
    expect(rows['Found by']).toEqual(['AI web search']);
    expect(rows['Searching for']?.[0]).toContain('château Lyon');
    expect(rows['First seen on']).toEqual(['mariages.net']);
    expect(rows['Their number']).toEqual(['seen on alma.fr/contact']);
    expect(rows['Their email']).toEqual(['added by hand']);
    expect(rows['Capacity']).toEqual(['alma.fr/salles']);
    expect(rows['Hire price']).toBeUndefined();
    expect(rows['Pages read']).toEqual(['alma.fr']);
  });

  it('names the open database and what it gave', () => {
    const rows = textsOf(
      originOf(
        item({
          address: '1 rue du Parc, Lyon',
          fieldSources: { address: 'osm' },
          origins: [
            {
              source: 'osm',
              externalId: 'node/12',
              url: 'https://openstreetmap.org/node/12',
              license: 'ODbL',
              category: null,
            },
          ],
        }),
        [],
      ),
    );
    expect(rows['Found by']).toEqual(['OpenStreetMap']);
    expect(rows['OpenStreetMap']).toEqual(['node/12']);
    expect(rows['Their address']).toEqual(['OpenStreetMap record']);
    expect(rows['Their number']).toBeUndefined();
  });
});
