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
  it('with no saved choice: the sources ticked by default, the plan’s area', () => {
    const config = defaultSourcesConfig();
    expect(resolveSelection(null, config)).toEqual({ sources: config.enabled, areaQuery: null });
  });

  it('a saved choice wins, source by source', () => {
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

describe('identity keys', () => {
  it('candidate: search keys + SIRET', () => {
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

  it('client: normalised columns, name + city only if the city is known', () => {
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
  it('adds without duplicates', () => {
    expect(
      unionOrigins([osmOrigin], [osmOrigin, { ...osmOrigin, source: 'sirene', externalId: '1' }]),
    ).toHaveLength(2);
  });
});

describe('openDataPrompt', () => {
  it('nothing for a candidate from the web search', () => {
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

  it('lists the records and the open data', () => {
    const text = openDataPrompt({
      origins: [osmOrigin],
      phone: '+33427781200',
      email: null,
      address: '50 Quai Rambaud, 69002 Lyon',
      siret: null,
      fieldSources: { phone: 'osm' },
    });
    expect(text).toContain('- osm (amenity=music_venue): https://www.openstreetmap.org/node/1');
    expect(text).toContain('Open data: address 50 Quai Rambaud, 69002 Lyon; phone +33427781200');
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

  it('keeps the open phone number Claude didn’t source, with the record as its source', () => {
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

  it('a different value found by Claude becomes “claude”', () => {
    const kept = keepOpenData(item, { phone: '+33400000000', website: null });
    expect(kept.fieldSources.phone).toBe('claude');
    expect(kept.values).toEqual({ website: 'https://le-sucre.eu/' });
  });
});

describe('source settings', () => {
  it('valid default values', () => {
    expect(SourcesConfigSchema.safeParse(defaultSourcesConfig()).success).toBe(true);
  });

  it('refuses a Google cap beyond the margin under the free quota', () => {
    const config = { ...defaultSourcesConfig(), google: { monthlyCap: GOOGLE_MAX_CAP + 1 } };
    expect(SourcesConfigSchema.safeParse(config).success).toBe(false);
  });

  it('refuses an OSM tag that could break the Overpass query', () => {
    const config = defaultSourcesConfig();
    config.osm.tags.venue = ['amenity="x"];out;'];
    expect(SourcesConfigSchema.safeParse(config).success).toBe(false);
  });

  it('damaged configuration: default values', () => {
    expect(resolveSourcesConfig('{not json')).toEqual({
      config: defaultSourcesConfig(),
      stored: false,
    });
    expect(resolveSourcesConfig(undefined).stored).toBe(false);
    expect(resolveSourcesConfig(JSON.stringify(defaultSourcesConfig())).stored).toBe(true);
  });
});
