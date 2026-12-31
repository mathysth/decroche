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

/** Configuration par défaut d'avant (listes complètes par source, sans types de lieux) */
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
  it('réunit les codes, tags et catégories des types cochés', () => {
    const effective = effectiveSourcesConfig(defaultSourcesConfig());
    const codes = effective.sirene.naf.map((rule) => rule.code);
    expect(codes).toContain('59.20Z');
    expect(codes).toContain('90.04Z');
    expect(codes).not.toContain('56.30Z'); // bars : pas cochés par défaut
    expect(effective.osm.tags.venue).toContain('amenity=music_venue');
    expect(effective.overture.categories.studio).toEqual(['recording_and_rehearsal_studio']);
    expect(effective.foursquare.categories.studio).toEqual(['Rehearsal', 'Recording Studio']);
  });

  it('fusionne les mots du nom de deux types qui partagent un code', () => {
    const effective = effectiveSourcesConfig(defaultSourcesConfig());
    const studio = effective.sirene.naf.filter((rule) => rule.code === '59.20Z');
    expect(studio).toHaveLength(1);
    expect(studio[0]!.keywords).toEqual(['studio', 'répétition', 'enregistrement', 'recording']);
  });

  it('ajoute les réglages faits à la main, sans doublon', () => {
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

  it('ne cherche rien quand aucun type n’est coché', () => {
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
  it('écarte ce que l’IA écrit de travers, garde le reste', () => {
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
  it('coche les types recouverts par l’ancienne configuration et vide les listes recouvertes', () => {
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

  it('garde en ajout à la main ce qu’aucun type ne recouvre', () => {
    const legacy = legacyDefaults();
    legacy.osm.tags.venue!.push('amenity=theatre');
    legacy.sirene.naf.push(
      {
        code: '90.01Z',
        label: 'Arts du spectacle',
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

  it('complète un type de lieu ajouté après l’enregistrement avec sa valeur par défaut', () => {
    const config = defaultSourcesConfig();
    const partial: Partial<typeof config.placeKinds> = { ...config.placeKinds };
    delete partial.music_school;
    const migrated = migrateLegacyConfig({ ...config, placeKinds: partial });
    expect(migrated.placeKinds.music_school).toBe(false);
  });

  it('est appliquée à la lecture d’une configuration enregistrée', () => {
    const { config, stored } = resolveSourcesConfig(JSON.stringify(legacyDefaults()));
    expect(stored).toBe(true);
    expect(config.placeKinds.concert_venue).toBe(true);
    expect(SourcesConfigSchema.safeParse(config).success).toBe(true);
  });
});
