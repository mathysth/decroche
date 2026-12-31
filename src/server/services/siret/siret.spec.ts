import { describe, expect, it } from 'vitest';

import {
  pickNameCityMatch,
  registryStatus,
  siretMismatches,
  type RegistryResult,
} from './index.js';

describe('siretMismatches', () => {
  it('ne signale rien quand nom et ville concordent', () => {
    expect(
      siretMismatches(
        {
          officialName: 'ELECTRICITE DE FRANCE',
          address: '22 AVENUE DE WAGRAM 75008 PARIS',
          status: 'active',
        },
        { name: 'EDF', legalName: 'Électricité de France', city: 'Paris' },
      ),
    ).toEqual([]);
  });

  it('signale établissement fermé, nom et ville différents', () => {
    expect(
      siretMismatches(
        { officialName: 'SARL LES ROCHERS', address: '1 RUE X 75001 PARIS', status: 'closed' },
        { name: 'Studio Bleu', legalName: null, city: 'Lyon' },
      ),
    ).toHaveLength(3);
  });
});

describe('pickNameCityMatch', () => {
  const results = [
    {
      siren: '111111111',
      nom_complet: 'STUDIO DU NORD (LE RIFF)',
      nom_raison_sociale: 'STUDIO DU NORD',
      etat_administratif: 'A',
      siege: {
        siret: '11111111100011',
        libelle_commune: 'LILLE',
        adresse: '1 RUE X 59000 LILLE',
        etat_administratif: 'A',
      },
      matching_etablissements: [],
    },
    {
      siren: '222222222',
      nom_complet: 'LE RIFF',
      nom_raison_sociale: 'LE RIFF',
      etat_administratif: 'A',
      siege: {
        siret: '22222222200011',
        libelle_commune: 'PARIS',
        adresse: '2 RUE Y 75011 PARIS',
        etat_administratif: 'A',
      },
      matching_etablissements: [
        {
          siret: '22222222200029',
          libelle_commune: 'LYON',
          adresse: '3 RUE Z 69003 LYON',
          etat_administratif: 'F',
        },
      ],
    },
  ] as unknown as RegistryResult[];

  it('garde le résultat dont le nom et la commune concordent', () => {
    const match = pickNameCityMatch(results, 'Le Riff', 'Lyon');
    expect(match?.result.siren).toBe('222222222');
    expect(match?.etablissement?.siret).toBe('22222222200029');
    expect(registryStatus(match!.result, match!.etablissement)).toBe('closed');
  });

  it('refuse un nom proche dans une autre ville', () => {
    expect(pickNameCityMatch(results, 'Studio du Nord', 'Roubaix')).toBeNull();
  });

  it('refuse quand seul un mot générique est commun', () => {
    expect(pickNameCityMatch(results, 'Studio Mars', 'Lille')).toBeNull();
  });

  it('reconnaît l’enseigne d’un établissement de la ville', () => {
    const withSign = [
      {
        siren: '333333333',
        nom_complet: 'SAS MUSIQUES ACTUELLES',
        nom_raison_sociale: 'SAS MUSIQUES ACTUELLES',
        etat_administratif: 'A',
        siege: null,
        matching_etablissements: [
          {
            siret: '33333333300015',
            libelle_commune: 'GRENOBLE',
            adresse: '5 RUE A 38000 GRENOBLE',
            etat_administratif: 'A',
            liste_enseignes: ['LA BOBINE'],
          },
        ],
      },
    ] as unknown as RegistryResult[];
    expect(pickNameCityMatch(withSign, 'La Bobine', 'Grenoble')?.etablissement?.siret).toBe(
      '33333333300015',
    );
  });

  it('préfère une entreprise active à une homonyme fermée', () => {
    const twins = [
      {
        siren: '444444444',
        nom_complet: 'LE RESERVOIR',
        nom_raison_sociale: 'LE RESERVOIR',
        etat_administratif: 'C',
        siege: {
          siret: '44444444400011',
          libelle_commune: 'PARIS',
          adresse: '1 RUE A 75003 PARIS',
          etat_administratif: 'F',
        },
        matching_etablissements: [],
      },
      {
        siren: '555555555',
        nom_complet: 'LE RESERVOIR',
        nom_raison_sociale: 'LE RESERVOIR',
        etat_administratif: 'A',
        siege: {
          siret: '55555555500011',
          libelle_commune: 'PARIS',
          adresse: '2 RUE B 75011 PARIS 11',
          etat_administratif: 'A',
        },
        matching_etablissements: [],
      },
    ] as unknown as RegistryResult[];
    expect(pickNameCityMatch(twins, 'Le Réservoir', 'Paris')?.result.siren).toBe('555555555');
  });

  it('refuse une commune qui commence seulement par le même nom', () => {
    const other = [
      {
        siren: '666666666',
        nom_complet: 'LA MARBRERIE',
        nom_raison_sociale: 'LA MARBRERIE',
        etat_administratif: 'A',
        siege: {
          siret: '66666666600011',
          libelle_commune: 'MONTREUIL-SUR-ILLE',
          adresse: '4 RUE DE COUBRY 35440 MONTREUIL-SUR-ILLE',
          etat_administratif: 'A',
        },
        matching_etablissements: [],
      },
    ] as unknown as RegistryResult[];
    expect(pickNameCityMatch(other, 'La Marbrerie', 'Montreuil')).toBeNull();
  });

  it('refuse un nom d’un seul mot noyé dans un nom officiel plus long', () => {
    const longer = [
      {
        siren: '777777777',
        nom_complet: 'MAROQUINERIE PARIS NEW YORK',
        nom_raison_sociale: 'MAROQUINERIE PARIS NEW YORK',
        etat_administratif: 'A',
        siege: {
          siret: '77777777700011',
          libelle_commune: 'PARIS',
          adresse: '21 RUE DES VERTUS 75003 PARIS',
          etat_administratif: 'A',
        },
        matching_etablissements: [],
      },
    ] as unknown as RegistryResult[];
    expect(pickNameCityMatch(longer, 'La Maroquinerie', 'Paris')).toBeNull();
  });

  it('refuse sans ville', () => {
    expect(pickNameCityMatch(results, 'Le Riff', null)).toBeNull();
  });
});
