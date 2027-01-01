import { describe, expect, it } from 'vitest';

import type { AppSettings } from '../../../shared/types.js';
import { resolveSettings, SettingsSchema } from './schema.js';

const defaults: AppSettings = {
  monthlyBudgetUsd: 50,
  discoveryMaxUsdPerSearch: 5,
  usdToEur: 0.92,
  qualificationThreshold: 60,
  displayCurrency: 'USD',
  followUpDays1: 3,
  followUpDays2: 7,
  lastMessageDays: 14,
};

describe('resolveSettings', () => {
  it('prend les valeurs initiales quand rien n’est enregistré', () => {
    expect(resolveSettings({}, defaults)).toEqual({ values: defaults, stored: [] });
  });

  it('une valeur enregistrée l’emporte sur la valeur initiale', () => {
    expect(resolveSettings({ monthlyBudgetUsd: '120', usdToEur: '0.95' }, defaults)).toEqual({
      values: { ...defaults, monthlyBudgetUsd: 120, usdToEur: 0.95 },
      stored: ['monthlyBudgetUsd', 'usdToEur'],
    });
  });

  it('ignore une valeur abîmée ou hors bornes', () => {
    const result = resolveSettings(
      {
        monthlyBudgetUsd: 'abc',
        discoveryMaxUsdPerSearch: '-3',
        usdToEur: '50',
        displayCurrency: 'GBP',
        other: '1',
      },
      defaults,
    );
    expect(result).toEqual({ values: defaults, stored: [] });
  });

  it('lit le seuil de qualification enregistré (entier de 0 à 100)', () => {
    expect(
      resolveSettings({ qualificationThreshold: '75' }, defaults).values.qualificationThreshold,
    ).toBe(75);
    expect(
      resolveSettings({ qualificationThreshold: '150' }, defaults).values.qualificationThreshold,
    ).toBe(60);
    expect(
      resolveSettings({ qualificationThreshold: '62.5' }, defaults).values.qualificationThreshold,
    ).toBe(60);
  });

  it('accepte un budget à 0 $ (tout appel refusé)', () => {
    expect(resolveSettings({ monthlyBudgetUsd: '0' }, defaults).values.monthlyBudgetUsd).toBe(0);
  });

  it('lit la monnaie d’affichage (dollars par défaut)', () => {
    expect(resolveSettings({}, defaults).values.displayCurrency).toBe('USD');
    expect(resolveSettings({ displayCurrency: 'EUR' }, defaults).values.displayCurrency).toBe(
      'EUR',
    );
  });

  it('convertit les anciennes clés en euros avec le taux, si la clé en dollars manque', () => {
    const result = resolveSettings(
      { monthlyBudgetEur: '46', discoveryMaxEurPerSearch: '4.6', usdToEur: '0.92' },
      defaults,
    );
    expect(result.values.monthlyBudgetUsd).toBe(50);
    expect(result.values.discoveryMaxUsdPerSearch).toBe(5);
    expect(result.stored).toEqual(['usdToEur', 'monthlyBudgetUsd', 'discoveryMaxUsdPerSearch']);
  });

  it('la clé en dollars l’emporte sur l’ancienne clé en euros', () => {
    expect(
      resolveSettings({ monthlyBudgetUsd: '70', monthlyBudgetEur: '10' }, defaults).values
        .monthlyBudgetUsd,
    ).toBe(70);
  });
});

describe('SettingsSchema', () => {
  const delays = { followUpDays1: 3, followUpDays2: 7, lastMessageDays: 14 };

  it('refuse les valeurs hors bornes avec un message en français', () => {
    const result = SettingsSchema.safeParse({
      ...delays,
      monthlyBudgetUsd: -1,
      discoveryMaxUsdPerSearch: 0,
      usdToEur: 20,
      qualificationThreshold: 101,
      displayCurrency: 'GBP',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Budget du mois : 0 $ au moins',
      'Plafond par recherche : 0,10 $ au moins',
      'Taux dollar → euro : 10 au plus',
      'Seuil de qualification : 100 au plus',
      'Monnaie : USD ou EUR attendu',
    ]);
  });

  it('accepte des valeurs dans les bornes', () => {
    expect(
      SettingsSchema.safeParse({
        ...delays,
        monthlyBudgetUsd: 80,
        discoveryMaxUsdPerSearch: 3,
        usdToEur: 0.9,
        qualificationThreshold: 60,
        displayCurrency: 'EUR',
      }).success,
    ).toBe(true);
  });
});

describe('délais des relances', () => {
  it('lit un délai enregistré et ignore un délai hors bornes', () => {
    expect(resolveSettings({ followUpDays1: '4', lastMessageDays: '400' }, defaults)).toEqual({
      values: { ...defaults, followUpDays1: 4 },
      stored: ['followUpDays1'],
    });
  });
});
