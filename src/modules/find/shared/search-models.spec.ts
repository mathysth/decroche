import { describe, expect, it } from 'vitest';

import type { AiTask, ModelChoice } from '../../../sdk/shared.js';

import { otherProvider, searchModelChoices } from './search-models.js';

const values: Record<AiTask, ModelChoice> = {
  extraction: { provider: 'claude', model: 'claude-haiku-5-5' },
  writing: { provider: 'claude', model: 'claude-sonnet-5-5' },
  discoveryPlan: { provider: 'claude', model: 'claude-opus-5-5' },
  discoverySearch: { provider: 'openai', model: 'gpt-6-luna' },
  verification: { provider: 'claude', model: 'claude-haiku-5-5' },
  learning: { provider: 'claude', model: 'claude-sonnet-5-5' },
};

const suggested = {
  claude: {
    extraction: 'claude-haiku-5-5',
    writing: 'claude-sonnet-5-5',
    discoveryPlan: 'claude-sonnet-5-5',
    discoverySearch: 'claude-sonnet-5-5',
    verification: 'claude-sonnet-5-5',
    learning: 'claude-sonnet-5-5',
  },
  openai: {
    extraction: 'gpt-6-luna',
    writing: 'gpt-6.1-terra',
    discoveryPlan: 'gpt-6.3-astra',
    discoverySearch: 'gpt-6.2-sol',
    verification: 'gpt-6.2-sol',
    learning: 'gpt-6.1-terra',
  },
} as const;

describe('searchModelChoices', () => {
  it('keeps the per-task settings by default', () => {
    expect(searchModelChoices('settings', values, suggested)).toEqual({
      discoveryPlan: values.discoveryPlan,
      discoverySearch: values.discoverySearch,
      verification: values.verification,
    });
  });

  it('forces one provider, keeping the configured model when it is from that provider', () => {
    expect(searchModelChoices('openai', values, suggested)).toEqual({
      discoveryPlan: { provider: 'openai', model: 'gpt-6.3-astra' },
      discoverySearch: { provider: 'openai', model: 'gpt-6-luna' },
      verification: { provider: 'openai', model: 'gpt-6.2-sol' },
    });
    expect(searchModelChoices('claude', values, suggested)).toEqual({
      discoveryPlan: { provider: 'claude', model: 'claude-opus-5-5' },
      discoverySearch: { provider: 'claude', model: 'claude-sonnet-5-5' },
      verification: { provider: 'claude', model: 'claude-haiku-5-5' },
    });
  });
});

describe('otherProvider', () => {
  it('swaps Claude and OpenAI', () => {
    expect(otherProvider('claude')).toBe('openai');
    expect(otherProvider('openai')).toBe('claude');
  });
});
