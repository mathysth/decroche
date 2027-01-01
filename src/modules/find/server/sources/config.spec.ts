import { describe, expect, it } from 'vitest';

import '../../../../testing/search-targets.js';
import './builtin.js';

import {
  cleanTerms,
  defaultSourcesConfig,
  effectiveSourcesConfig,
  migrateLegacyConfig,
  resolveSourcesConfig,
  SourcesConfigSchema,
  type LegacySourcesConfig,
} from './config.js';

/** Previous default configuration (full lists per source, no place types) */
function legacyDefaults(): LegacySourcesConfig {
  const rest: LegacySourcesConfig = defaultSourcesConfig();
  delete rest.placeKinds;
  return {
    ...rest,
    sirene: {
      maxPagesPerQuery: 8,
      naf: [
        {
          code: '59.20Z',
          label: 'Enregistrement',
          entityType: 'studio',
          keywords: ['studio', 'répétition', 'enregistrement', 'recording'],
          enabled: true,
        },
        { code: '90.04Z', label: 'Salles', entityType: 'venue', keywords: [], enabled: true },
        {
          code: '93.29Z',
          label: 'Loisirs',
          entityType: 'venue',
          keywords: ['discothèque'],
          enabled: true,
        },
        { code: '82.30Z', label: 'Foires', entityType: 'venue', keywords: [], enabled: false },
        { code: '56.30Z', label: 'Bars', entityType: 'venue', keywords: [], enabled: false },
      ],
    },
    osm: {
      tags: {
        studio: ['studio~^(audio|music|recording|musical_instrument_practice|rehearsal)$'],
        venue: ['amenity=music_venue', 'amenity=events_venue', 'amenity=nightclub'],
      },
    },
    overture: {
      categories: {
        studio: ['recording_and_rehearsal_studio'],
        venue: ['music_venue', 'event_venue'],
      },
      minConfidence: 0.5,
    },
    foursquare: { categories: { studio: ['Recording Studio'], venue: ['Night Club'] } },
  };
}

describe('effectiveSourcesConfig', () => {
  it('combines the codes, tags and categories of the ticked types', () => {
    const effective = effectiveSourcesConfig(defaultSourcesConfig());
    const codes = effective.sirene.naf.map((rule) => rule.code);
    expect(codes).toContain('59.20Z');
    expect(codes).toContain('90.04Z');
    expect(codes).not.toContain('56.30Z'); // bars: not ticked by default
    expect(effective.osm.tags.venue).toContain('amenity=music_venue');
    expect(effective.overture.categories.studio).toEqual(['recording_and_rehearsal_studio']);
    expect(effective.foursquare.categories.studio).toEqual(['Rehearsal', 'Recording Studio']);
  });

  it('merges the name words of two types that share a code', () => {
    const effective = effectiveSourcesConfig(defaultSourcesConfig());
    const studio = effective.sirene.naf.filter((rule) => rule.code === '59.20Z');
    expect(studio).toHaveLength(1);
    expect(studio[0]!.keywords).toEqual(['studio', 'répétition', 'enregistrement', 'recording']);
  });

  it('adds the hand-made settings, without duplicates', () => {
    const config = defaultSourcesConfig();
    config.osm.tags.venue = ['amenity=theatre', 'amenity=music_venue'];
    config.sirene.naf = [
      { code: '90.01Z', label: '', entityType: 'venue', keywords: [], enabled: true },
    ];
    const effective = effectiveSourcesConfig(config);
    expect(effective.osm.tags.venue!.filter((tag) => tag === 'amenity=music_venue')).toHaveLength(
      1,
    );
    expect(effective.osm.tags.venue).toContain('amenity=theatre');
    expect(effective.sirene.naf.map((rule) => rule.code)).toContain('90.01Z');
  });

  it('searches for nothing when no type is ticked', () => {
    const config = defaultSourcesConfig();
    for (const id of Object.keys(config.placeKinds) as (keyof typeof config.placeKinds)[])
      config.placeKinds[id] = false;
    const effective = effectiveSourcesConfig(config);
    expect(effective.sirene.naf).toEqual([]);
    expect(effective.osm.tags.studio ?? []).toEqual([]);
    expect(effective.osm.tags.venue ?? []).toEqual([]);
  });
});

describe('cleanTerms', () => {
  it('discards what the AI writes wrong, keeps the rest', () => {
    expect(
      cleanTerms({
        words: ['garage', 'x', ' garage '],
        osm: ['shop=car_repair', 'shop~.*', 'shop="x"];out;'],
        naf: ['45.20A', '4520'],
        overture: ['automotive_repair', 'Car Repair'],
      }),
    ).toEqual({
      words: ['garage'],
      osm: ['shop=car_repair'],
      naf: ['45.20A'],
      overture: ['automotive_repair'],
    });
  });
});

describe('migrateLegacyConfig', () => {
  it('ticks the types covered by the old configuration and empties the covered lists', () => {
    const migrated = migrateLegacyConfig(legacyDefaults());
    expect(migrated.placeKinds).toMatchObject({
      rehearsal_studio: true,
      recording_studio: true,
      concert_venue: true,
      club: true,
      event_venue: true,
      bar_live: false,
      music_school: false,
    });
    expect(migrated.sirene.naf).toEqual([]);
    expect(Object.values(migrated.osm.tags).flat()).toEqual([]);
    expect(Object.values(migrated.overture.categories).flat()).toEqual([]);
    expect(Object.values(migrated.foursquare.categories).flat()).toEqual([]);
    expect(migrated.overture.minConfidence).toBe(0.5);
  });

  it('keeps as manual additions what no type covers', () => {
    const legacy = legacyDefaults();
    legacy.osm.tags.venue!.push('amenity=theatre');
    legacy.sirene.naf.push(
      {
        code: '90.01Z',
        label: 'Performing arts',
        entityType: 'venue',
        keywords: [],
        enabled: true,
      },
      { code: '47.59B', label: 'Inactif', entityType: 'venue', keywords: [], enabled: false },
    );
    const migrated = migrateLegacyConfig(legacy);
    expect(migrated.osm.tags.venue).toEqual(['amenity=theatre']);
    expect(migrated.sirene.naf.map((rule) => rule.code)).toEqual(['90.01Z']);
  });

  it('fills in a place type added after saving with its default value', () => {
    const config = defaultSourcesConfig();
    const partial: Partial<typeof config.placeKinds> = { ...config.placeKinds };
    delete partial.music_school;
    const migrated = migrateLegacyConfig({ ...config, placeKinds: partial });
    expect(migrated.placeKinds.music_school).toBe(false);
  });

  it('is applied when reading a saved configuration', () => {
    const { config, stored } = resolveSourcesConfig(JSON.stringify(legacyDefaults()));
    expect(stored).toBe(true);
    expect(config.placeKinds.concert_venue).toBe(true);
    expect(SourcesConfigSchema.safeParse(config).success).toBe(true);
  });
});
