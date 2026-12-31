import { describe, expect, it } from 'vitest';

import '../../../../testing/search-targets.js';
import './builtin.js';

import type { DiscoveryOrigin } from '../../shared/types.js';
import {
  defaultSourcesConfig,
  GOOGLE_MAX_CAP,
  resolveSourcesConfig,
  SourcesConfigSchema,
} from './config.js';
import {
  identityKeys,
  keepOpenData,
  leadKeys,
  openDataPrompt,
  resolveSelection,
  unionOrigins,
} from './logic.js';

const osmOrigin: DiscoveryOrigin = {
  source: 'osm',
  externalId: 'node/1',
  url: 'https://www.openstreetmap.org/node/1',
  license: 'ODbL',
  category: 'amenity=music_venue',
};

describe('resolveSelection', () => {
  it('sans choix enregistré : les sources cochées par défaut, zone du plan', () => {
    const config = defaultSourcesConfig();
    expect(resolveSelection(null, config)).toEqual({ sources: config.enabled, areaQuery: null });
  });

  it('un choix enregistré l’emporte, source par source', () => {
    const selection = resolveSelection(
      { sources: { claude: false, google: true } as never, areaQuery: '  Villeurbanne ' },
      defaultSourcesConfig(),
    );
    expect(selection.sources.claude).toBe(false);
    expect(selection.sources.google).toBe(true);
    expect(selection.sources.osm).toBe(true);
    expect(selection.areaQuery).toBe('Villeurbanne');
  });
});

describe('clés d’identité', () => {
  it('candidat : clés de la recherche + SIRET', () => {
    expect(
      identityKeys({
        name: 'Le Sucre',
        website: 'https://le-sucre.eu/fr',
        city: 'Lyon',
        phone: '04 27 78 12 00',
        country: 'FR',
        siret: '732 829 320 00074',
      }),
    ).toEqual([
      'site:le-sucre.eu',
      'phone:+33427781200',
      'name:le sucre|lyon',
      'siret:73282932000074',
    ]);
  });

  it('prospect : colonnes normalisées, nom + ville seulement si la ville est connue', () => {
    expect(
      leadKeys({
        name: 'Le Sucre',
        city: null,
        site_key: 'le-sucre.eu',
        phone_key: '+33427781200',
        siret: null,
      }),
    ).toEqual(['site:le-sucre.eu', 'phone:+33427781200']);
  });
});

describe('unionOrigins', () => {
  it('ajoute sans doublon', () => {
    expect(
      unionOrigins([osmOrigin], [osmOrigin, { ...osmOrigin, source: 'sirene', externalId: '1' }]),
    ).toHaveLength(2);
  });
});

describe('openDataPrompt', () => {
  it('rien pour un candidat de la recherche web', () => {
    expect(
      openDataPrompt({
        origins: [],
        phone: null,
        email: null,
        address: null,
        siret: null,
        fieldSources: {},
      }),
    ).toBe('');
  });

  it('liste les fiches et les données ouvertes', () => {
    const text = openDataPrompt({
      origins: [osmOrigin],
      phone: '+33427781200',
      email: null,
      address: '50 Quai Rambaud, 69002 Lyon',
      siret: null,
      fieldSources: { phone: 'osm' },
    });
    expect(text).toContain('- osm (amenity=music_venue) : https://www.openstreetmap.org/node/1');
    expect(text).toContain(
      'Données ouvertes : adresse 50 Quai Rambaud, 69002 Lyon ; téléphone +33427781200',
    );
  });
});

describe('keepOpenData', () => {
  const item = {
    origins: [osmOrigin],
    fieldSources: { phone: 'osm' as const, website: 'osm' as const },
    website: 'https://le-sucre.eu/',
    phone: '+33427781200',
    email: null,
    siret: null,
  };

  it('garde le téléphone ouvert que Claude n’a pas sourcé, avec la fiche comme source', () => {
    const kept = keepOpenData(item, {
      website: 'https://le-sucre.eu/',
      phone: null,
      email: 'contact@le-sucre.eu',
      siret: null,
      contact_sources_json: JSON.stringify({ phone: null, email: 'https://le-sucre.eu/contact' }),
    });
    expect(kept.values).toEqual({ phone: '+33427781200' });
    expect(kept.contactSources).toEqual({
      phone: 'https://www.openstreetmap.org/node/1',
      email: 'https://le-sucre.eu/contact',
    });
    expect(kept.fieldSources).toEqual({ phone: 'osm', website: 'osm', email: 'claude' });
  });

  it('une donnée différente trouvée par Claude passe en « claude »', () => {
    const kept = keepOpenData(item, { phone: '+33400000000', website: null });
    expect(kept.fieldSources.phone).toBe('claude');
    expect(kept.values).toEqual({ website: 'https://le-sucre.eu/' });
  });
});

describe('réglages des sources', () => {
  it('valeurs par défaut valides', () => {
    expect(SourcesConfigSchema.safeParse(defaultSourcesConfig()).success).toBe(true);
  });

  it('refuse un plafond Google au-delà de la marge sous le quota gratuit', () => {
    const config = { ...defaultSourcesConfig(), google: { monthlyCap: GOOGLE_MAX_CAP + 1 } };
    expect(SourcesConfigSchema.safeParse(config).success).toBe(false);
  });

  it('refuse un tag OSM qui pourrait casser la requête Overpass', () => {
    const config = defaultSourcesConfig();
    config.osm.tags.venue = ['amenity="x"];out;'];
    expect(SourcesConfigSchema.safeParse(config).success).toBe(false);
  });

  it('configuration abîmée : valeurs par défaut', () => {
    expect(resolveSourcesConfig('{pas du json')).toEqual({
      config: defaultSourcesConfig(),
      stored: false,
    });
    expect(resolveSourcesConfig(undefined).stored).toBe(false);
    expect(resolveSourcesConfig(JSON.stringify(defaultSourcesConfig())).stored).toBe(true);
  });
});
