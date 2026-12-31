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
  it('raconte un lieu trouvé sur le web, sans lien dangereux ni page en double', () => {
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
          { key: 'capacite', label: 'Capacité', description: '' },
          { key: 'prix', label: 'Prix de location', description: '' },
        ],
      ),
    );
    expect(rows['Trouvé par']).toEqual(['Recherche web IA']);
    expect(rows['En cherchant']?.[0]).toContain('château Lyon');
    expect(rows['Vu d’abord sur']).toEqual(['mariages.net']);
    expect(rows['Son numéro']).toEqual(['vu sur alma.fr/contact']);
    expect(rows['Son e-mail']).toEqual(['ajouté à la main']);
    expect(rows['Capacité']).toEqual(['alma.fr/salles']);
    expect(rows['Prix de location']).toBeUndefined();
    expect(rows['Pages lues']).toEqual(['alma.fr']);
  });

  it('nomme la base ouverte et ce qu’elle a donné', () => {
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
    expect(rows['Trouvé par']).toEqual(['OpenStreetMap']);
    expect(rows['OpenStreetMap']).toEqual(['node/12']);
    expect(rows['Son adresse']).toEqual(['fiche OpenStreetMap']);
    expect(rows['Son numéro']).toBeUndefined();
  });
});
