import { describe, expect, it } from 'vitest';

import type { AiTask, ModelChoice } from '../../../shared/types.js';
import { claudeDefaults, OPENAI_SUGGESTED } from './catalog.js';
import {
  decodeModelChoice,
  encodeModelChoice,
  modelSettingKey,
  resolveModelChoices,
} from './model-choice.js';
import { hasKnownPrices } from '../budget/pricing.js';

const defaults: Record<AiTask, ModelChoice> = claudeDefaults({
  extractionModel: 'claude-haiku-5-5',
  writingModel: 'claude-sonnet-5-5',
  discoveryModel: 'claude-opus-5-5',
  discoveryVerifyModel: 'claude-sonnet-5-5',
});
const both = { claude: true, openai: true };
const claudeOnly = { claude: true, openai: false };

describe('claudeDefaults', () => {
  it('garde Claude partout, le modèle de découverte servant aussi au plan', () => {
    expect(defaults.discoveryPlan).toEqual({ provider: 'claude', model: 'claude-opus-5-5' });
    expect(defaults.discoverySearch).toEqual({ provider: 'claude', model: 'claude-opus-5-5' });
    expect(defaults.verification).toEqual({ provider: 'claude', model: 'claude-sonnet-5-5' });
    expect(Object.values(defaults).every((choice) => choice.provider === 'claude')).toBe(true);
  });
});

describe('resolveModelChoices', () => {
  it('prend les valeurs initiales quand rien n’est enregistré', () => {
    expect(resolveModelChoices({}, defaults, both)).toEqual({ values: defaults, stored: [] });
  });

  it('un choix enregistré l’emporte', () => {
    const stored = {
      [modelSettingKey('writing')]: encodeModelChoice({
        provider: 'openai',
        model: 'gpt-6.1-terra',
      }),
    };
    const result = resolveModelChoices(stored, defaults, both);
    expect(result.values.writing).toEqual({ provider: 'openai', model: 'gpt-6.1-terra' });
    expect(result.values.extraction).toEqual(defaults.extraction);
    expect(result.stored).toEqual(['writing']);
  });

  it('revient à Claude quand la clé OpenAI a disparu', () => {
    const stored = {
      [modelSettingKey('verification')]: encodeModelChoice({
        provider: 'openai',
        model: 'gpt-6.2-sol',
      }),
    };
    expect(resolveModelChoices(stored, defaults, claudeOnly)).toEqual({
      values: defaults,
      stored: [],
    });
  });

  it('ignore un choix abîmé', () => {
    const stored = {
      [modelSettingKey('extraction')]: 'pas du json',
      [modelSettingKey('writing')]: JSON.stringify({ provider: 'mistral', model: 'x' }),
      [modelSettingKey('discoveryPlan')]: JSON.stringify({ provider: 'openai', model: 'a b' }),
      monthlyBudgetUsd: '50',
    };
    expect(resolveModelChoices(stored, defaults, both)).toEqual({ values: defaults, stored: [] });
  });
});

describe('decodeModelChoice', () => {
  it('nettoie les espaces autour de l’identifiant', () => {
    expect(
      decodeModelChoice(JSON.stringify({ provider: 'openai', model: ' gpt-6-luna ' })),
    ).toEqual({
      provider: 'openai',
      model: 'gpt-6-luna',
    });
  });
});

describe('OPENAI_SUGGESTED', () => {
  it('ne propose que des modèles dont le prix est connu', () => {
    for (const model of Object.values(OPENAI_SUGGESTED))
      expect(hasKnownPrices(model, 'openai')).toBe(true);
  });
});
