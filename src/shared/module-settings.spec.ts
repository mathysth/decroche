import { describe, expect, it } from 'vitest';

import { refusedSetting, settingValues, type ModuleSetting } from './module-settings.js';

const settings: ModuleSetting[] = [
  { key: 'tone', label: 'Tone', type: 'text' },
  { key: 'limit', label: 'Limite', type: 'number', default: 5, min: 1, max: 10 },
  { key: 'on', label: 'Actif', type: 'boolean', default: true },
  {
    key: 'unit',
    label: 'Unit',
    type: 'choice',
    default: 'c',
    choices: [
      { value: 'c', label: '°C' },
      { value: 'f', label: '°F' },
    ],
  },
];

describe('a module’s settings', () => {
  it('offers the starting values', () => {
    expect(settingValues(settings)).toEqual({ tone: '', limit: 5, on: true, unit: 'c' });
  });

  it('keeps what fits and forgets the rest', () => {
    expect(
      settingValues(settings, { tone: ' vif ', limit: 40, on: false, unit: 'k', autre: 1 }),
    ).toEqual({ tone: 'vif', limit: 5, on: false, unit: 'c' });
  });

  it('says which setting is refused', () => {
    expect(refusedSetting(settings, { limit: 40 })?.key).toBe('limit');
    expect(refusedSetting(settings, { limit: 4 })).toBeNull();
  });
});
