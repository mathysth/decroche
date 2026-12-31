import { describe, expect, it } from 'vitest';

import { refusedSetting, settingValues, type ModuleSetting } from './module-settings.js';

const settings: ModuleSetting[] = [
  { key: 'tone', label: 'Ton', type: 'text' },
  { key: 'limit', label: 'Limite', type: 'number', default: 5, min: 1, max: 10 },
  { key: 'on', label: 'Actif', type: 'boolean', default: true },
  {
    key: 'unit',
    label: 'Unité',
    type: 'choice',
    default: 'c',
    choices: [
      { value: 'c', label: '°C' },
      { value: 'f', label: '°F' },
    ],
  },
];

describe('réglages d’un module', () => {
  it('propose les valeurs de départ', () => {
    expect(settingValues(settings)).toEqual({ tone: '', limit: 5, on: true, unit: 'c' });
  });

  it('garde ce qui convient et oublie le reste', () => {
    expect(
      settingValues(settings, { tone: ' vif ', limit: 40, on: false, unit: 'k', autre: 1 }),
    ).toEqual({ tone: 'vif', limit: 5, on: false, unit: 'c' });
  });

  it('dit quel réglage est refusé', () => {
    expect(refusedSetting(settings, { limit: 40 })?.key).toBe('limit');
    expect(refusedSetting(settings, { limit: 4 })).toBeNull();
  });
});
