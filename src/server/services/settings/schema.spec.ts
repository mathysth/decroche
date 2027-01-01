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
  it('takes the initial values when nothing is saved', () => {
    expect(resolveSettings({}, defaults)).toEqual({ values: defaults, stored: [] });
  });

  it('a saved value takes precedence over the initial value', () => {
    expect(resolveSettings({ monthlyBudgetUsd: '120', usdToEur: '0.95' }, defaults)).toEqual({
      values: { ...defaults, monthlyBudgetUsd: 120, usdToEur: 0.95 },
      stored: ['monthlyBudgetUsd', 'usdToEur'],
    });
  });

  it('ignores a damaged or out-of-range value', () => {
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

  it('reads the saved qualification threshold (integer from 0 to 100)', () => {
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

  it('accepts a budget of $0 (every call refused)', () => {
    expect(resolveSettings({ monthlyBudgetUsd: '0' }, defaults).values.monthlyBudgetUsd).toBe(0);
  });

  it('reads the display currency (dollars by default)', () => {
    expect(resolveSettings({}, defaults).values.displayCurrency).toBe('USD');
    expect(resolveSettings({ displayCurrency: 'EUR' }, defaults).values.displayCurrency).toBe(
      'EUR',
    );
  });

  it('converts the old keys in euros with the rate when the key in dollars is missing', () => {
    const result = resolveSettings(
      { monthlyBudgetEur: '46', discoveryMaxEurPerSearch: '4.6', usdToEur: '0.92' },
      defaults,
    );
    expect(result.values.monthlyBudgetUsd).toBe(50);
    expect(result.values.discoveryMaxUsdPerSearch).toBe(5);
    expect(result.stored).toEqual(['usdToEur', 'monthlyBudgetUsd', 'discoveryMaxUsdPerSearch']);
  });

  it('the key in dollars takes precedence over the old key in euros', () => {
    expect(
      resolveSettings({ monthlyBudgetUsd: '70', monthlyBudgetEur: '10' }, defaults).values
        .monthlyBudgetUsd,
    ).toBe(70);
  });
});

describe('SettingsSchema', () => {
  const delays = { followUpDays1: 3, followUpDays2: 7, lastMessageDays: 14 };

  it('refuses out-of-range values with a readable message', () => {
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
      'Monthly budget: at least $0',
      'Cap per search: at least $0.10',
      'Dollar → euro rate: at most 10',
      'Qualification threshold: at most 100',
      'Currency: expected USD or EUR',
    ]);
  });

  it('accepts values within range', () => {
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

describe('follow-up delays', () => {
  it('reads a saved delay and ignores an out-of-range one', () => {
    expect(resolveSettings({ followUpDays1: '4', lastMessageDays: '400' }, defaults)).toEqual({
      values: { ...defaults, followUpDays1: 4 },
      stored: ['followUpDays1'],
    });
  });
});
