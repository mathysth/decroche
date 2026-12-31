import { describe, expect, it } from 'vitest';

import '../../../../testing/search-targets.js';
import './builtin.js';

import { fsqRecords, fsqSql } from './foursquare.js';
import { googleMatches, googleRecord } from './google.js';
import { osmRecords, overpassQuery, selectorFilter } from './osm.js';
import { overtureRecords, overtureSql } from './overture.js';
import { sireneParams, sireneRecords, type SireneResult } from './sirene.js';

const area = { bbox: [4.7, 45.7, 4.9, 45.8] as [number, number, number, number] };

describe('Sirene', () => {
  const rule = {
    code: '90.04Z',
    label: 'Gestion de salles de spectacles',
    entityType: 'venue' as const,
  };
  const result = (
    etablissements: Partial<NonNullable<SireneResult['matching_etablissements']>[number]>[],
  ) =>
    ({
      siren: '732829320',
      nom_complet: 'LE PETIT BULLETIN',
      nom_raison_sociale: 'LE PETIT BULLETIN',
      etat_administratif: 'A',
      matching_etablissements: etablissements.map((etablissement) => ({
        siret: '73282932000074',
        etat_administratif: 'A',
        ...etablissement,
      })),
    }) as SireneResult;

  it('paramètres : code NAF, départements, établissements actifs, mot-clé facultatif', () => {
    const params = sireneParams({
      code: '59.20Z',
      keyword: 'studio',
      departements: ['69', '01'],
      page: 2,
    });
    expect(Object.fromEntries(params)).toEqual({
      activite_principale: '59.20Z',
      departement: '69,01',
      etat_administratif: 'A',
      per_page: '25',
      page: '2',
      limite_matching_etablissements: '100',
      q: 'studio',
    });
    expect(
      sireneParams({ code: '90.04Z', keyword: null, departements: ['75'], page: 1 }).has('q'),
    ).toBe(false);
  });

  it('sans code : la recherche porte sur le nom seul', () => {
    const params = sireneParams({ code: null, keyword: 'garage', departements: ['69'], page: 1 });
    expect(params.has('activite_principale')).toBe(false);
    expect(params.get('q')).toBe('garage');
  });

  it('un établissement actif dans la zone = une fiche, enseigne d’abord', () => {
    const records = sireneRecords(
      [
        result([
          {
            liste_enseignes: ['LE SUCRE'],
            adresse: '50 QUAI RAMBAUD 69002 LYON',
            code_postal: '69002',
            libelle_commune: 'LYON',
            latitude: '45.74',
            longitude: '4.81',
            activite_principale: '90.04Z',
            activite_principale_naf25: '90.31Y',
          },
          {
            siret: '73282932000082',
            etat_administratif: 'F',
            latitude: '45.74',
            longitude: '4.81',
          },
          { siret: '73282932000090', latitude: '48.85', longitude: '2.35' },
        ]),
      ],
      rule,
      area,
    );
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      source: 'sirene',
      externalId: '73282932000074',
      name: 'Le Sucre',
      entityType: 'venue',
      siret: '73282932000074',
      address: '50 Quai Rambaud 69002 Lyon',
      city: 'Lyon',
      country: 'FR',
      latitude: 45.74,
      longitude: 4.81,
      url: 'https://annuaire-entreprises.data.gouv.fr/etablissement/73282932000074',
    });
    expect(records[0]!.category).toBe(
      'NAF 90.04Z Gestion de salles de spectacles (NAF 2025 90.31Y)',
    );
  });

  it('entreprise cessée : aucune fiche', () => {
    expect(
      sireneRecords(
        [{ ...result([{ latitude: '45.74', longitude: '4.81' }]), etat_administratif: 'C' }],
        rule,
        area,
      ),
    ).toEqual([]);
  });
});

describe('OpenStreetMap', () => {
  it('sélecteurs : studio=* ajoute amenity=studio, rien d’injectable', () => {
    expect(selectorFilter('amenity=music_venue')).toBe('["amenity"="music_venue"]');
    expect(selectorFilter('studio~^(audio|music)$')).toBe(
      '["amenity"="studio"]["studio"~"^(audio|music)$"]',
    );
    expect(selectorFilter('amenity="x"];out;')).toBeNull();
    expect(selectorFilter('pas un tag')).toBeNull();
  });

  it('requête Overpass sur la boîte (sud, ouest, nord, est)', () => {
    expect(overpassQuery([4.7, 45.7, 4.9, 45.8], ['amenity=music_venue'])).toBe(
      '[out:json][timeout:90];(nwr["amenity"="music_venue"](45.7,4.7,45.8,4.9););out center tags;',
    );
  });

  it('sans tag : les mots dans les noms, avec ou sans accent', () => {
    const query = overpassQuery([4.7, 45.7, 4.9, 45.8], [], ['Vétérinaires']);
    expect(query).toContain('nwr["name"~"v[eéèêëÉÈÊË]t[eéèêëÉÈÊË]r');
    expect(query).not.toContain('Vétérinaires');
  });

  it('éléments → fiches : coordonnées, contacts, SIRET, fermé', () => {
    const records = osmRecords(
      [
        {
          type: 'node',
          id: 1,
          lat: 45.75,
          lon: 4.8,
          tags: {
            amenity: 'studio',
            studio: 'audio',
            name: 'Studio Sainte-Marthe',
            'contact:website': 'https://studio.fr',
            phone: '+33 4 78 00 00 00;+33 6 00 00 00 00',
            'addr:housenumber': '11',
            'addr:street': 'Rue du Chalet',
            'addr:postcode': '69001',
            'addr:city': 'Lyon',
            'ref:FR:SIRET': '412 829 905 00014',
          },
        },
        {
          type: 'way',
          id: 2,
          center: { lat: 45.76, lon: 4.85 },
          tags: { amenity: 'nightclub', name: 'Le Club', 'disused:amenity': 'nightclub' },
        },
        { type: 'node', id: 3, lat: 45.75, lon: 4.8, tags: { amenity: 'music_venue' } },
      ],
      area,
      ({ amenity }) => (amenity === 'studio' ? 'studio' : 'venue'),
    );
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      externalId: 'node/1',
      entityType: 'studio',
      category: 'amenity=studio, studio=audio',
      website: 'https://studio.fr',
      phone: '+33 4 78 00 00 00',
      address: '11 Rue du Chalet, 69001 Lyon',
      siret: '41282990500014',
      closed: false,
      url: 'https://www.openstreetmap.org/node/1',
    });
    expect(records[1]).toMatchObject({
      externalId: 'way/2',
      entityType: 'venue',
      closed: true,
      latitude: 45.76,
    });
  });
});

describe('Overture', () => {
  it('requête DuckDB : fichiers, boîte, catégories sûres, confiance', () => {
    const sql = overtureSql({
      files: ['https://x/part-0.parquet'],
      bbox: [4.7, 45.7, 4.9, 45.8],
      categories: ['music_venue', "x'); DROP"],
      minConfidence: 0.5,
    });
    expect(sql).toContain("read_parquet(['https://x/part-0.parquet'])");
    expect(sql).toContain('bbox.xmin BETWEEN 4.7 AND 4.9');
    expect(sql).toContain('bbox.ymin BETWEEN 45.7 AND 45.8');
    expect(sql).toContain("taxonomy.primary IN ('music_venue')");
    expect(sql).toContain('>= 0.5');
  });

  it('sans catégorie : les mots dans les noms, sans rien d’injectable', () => {
    const sql = overtureSql({
      files: ['https://x/part-0.parquet'],
      bbox: [4.7, 45.7, 4.9, 45.8],
      categories: [],
      words: ["garage'); DROP"],
      minConfidence: 0.5,
    });
    expect(sql).toContain("'garage drop'");
    expect(sql).not.toContain('taxonomy.primary IN');
  });

  it('lignes → fiches avec licence et fermeture', () => {
    const records = overtureRecords(
      [
        {
          id: 'g1',
          name: 'La Seine Musicale',
          category: 'music_venue',
          confidence: 0.99,
          operating_status: 'open',
          websites: '["https://www.laseinemusicale.com/"]',
          phones: '["+33174345400"]',
          emails: null,
          addresses:
            '[{"freeform":"48 Quai Georges Gorse","locality":"Boulogne-Billancourt","postcode":"92100","country":"FR"}]',
          sources:
            '[{"dataset":"meta","license":"CDLA-Permissive-2.0"},{"dataset":"Overture","license":"CDLA-Permissive-2.0"}]',
          longitude: 2.229,
          latitude: 48.826,
        },
        {
          id: 'g2',
          name: 'Fermé',
          category: 'music_venue',
          operating_status: 'permanently_closed',
        },
        { id: 'g3', name: '' },
      ],
      (category) => (category === 'music_venue' ? 'venue' : null),
      '2026-12-16.0',
    );
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({
      externalId: 'g1',
      entityType: 'venue',
      website: 'https://www.laseinemusicale.com/',
      phone: '+33174345400',
      address: '48 Quai Georges Gorse, 92100 Boulogne-Billancourt',
      city: 'Boulogne-Billancourt',
      country: 'FR',
      confidence: 0.99,
      closed: false,
      license: 'Overture Maps 2026-12-16.0 : CDLA-Permissive-2.0 (meta)',
    });
    expect(records[1]!.closed).toBe(true);
  });
});

describe('Foursquare', () => {
  it('requête DuckDB sur la copie Hugging Face, ouverte seulement', () => {
    const sql = fsqSql({
      release: '2026-12-17',
      bbox: [4.7, 45.7, 4.9, 45.8],
      categories: ['Music Venue', "Rock'); x"],
    });
    expect(sql).toContain(
      "'hf://datasets/foursquare/fsq-os-places/release/dt=2026-12-17/places/parquet/*.parquet'",
    );
    expect(sql).toContain('date_closed IS NULL');
    expect(sql).toContain("'music venue|rock'' x'");
  });

  it('lignes → fiches', () => {
    const records = fsqRecords(
      [
        {
          fsq_place_id: 'abc',
          name: 'Le Ninkasi',
          latitude: 45.74,
          longitude: 4.83,
          address: '267 Rue Marcel Mérieux',
          locality: 'Lyon',
          postcode: '69007',
          country: 'fr',
          tel: '04 72 76 89 00',
          website: 'https://ninkasi.fr',
          email: null,
          date_closed: null,
          labels: '["Arts and Entertainment > Music Venue"]',
        },
      ],
      () => 'venue',
    );
    expect(records[0]).toMatchObject({
      source: 'foursquare',
      externalId: 'abc',
      category: 'Arts and Entertainment > Music Venue',
      address: '267 Rue Marcel Mérieux, 69007 Lyon',
      country: 'FR',
      phone: '04 72 76 89 00',
      closed: false,
    });
  });
});

describe('Google', () => {
  const place = {
    id: 'ChIJ1',
    displayName: { text: 'Le Sucre' },
    location: { latitude: 45.7405, longitude: 4.8155 },
    businessStatus: 'OPERATIONAL',
    internationalPhoneNumber: '+33 4 27 78 12 00',
    websiteUri: 'https://le-sucre.eu',
    googleMapsUri: 'https://maps.google.com/?cid=1',
  };

  it('accepte le même lieu tout près, refuse un autre nom ou un lieu loin', () => {
    expect(googleMatches(place, { name: 'Sucre', latitude: 45.7406, longitude: 4.8156 })).toBe(
      true,
    );
    expect(
      googleMatches(place, { name: 'Le Transbordeur', latitude: 45.7406, longitude: 4.8156 }),
    ).toBe(false);
    expect(googleMatches(place, { name: 'Le Sucre', latitude: 45.8, longitude: 4.9 })).toBe(false);
  });

  it('lieu → fiche, téléphone en E.164, fermeture définitive', () => {
    expect(googleRecord(place, 'FR')).toMatchObject({
      source: 'google',
      externalId: 'ChIJ1',
      phone: '+33427781200',
      website: 'https://le-sucre.eu',
      closed: false,
      url: 'https://maps.google.com/?cid=1',
    });
    expect(googleRecord({ ...place, businessStatus: 'CLOSED_PERMANENTLY' }, 'FR')?.closed).toBe(
      true,
    );
  });
});
