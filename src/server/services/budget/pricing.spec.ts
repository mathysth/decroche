import { describe, expect, it } from 'vitest';

import { budgetState, costEur, costUsd, monthKey, monthStart } from './pricing.js';

const zero = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };

describe('costUsd', () => {
  it('counts each type of token at its price', () => {
    expect(costUsd('claude-sonnet-5-5', { ...zero, inputTokens: 1_000_000 })).toBeCloseTo(2, 10);
    expect(costUsd('claude-sonnet-5-5', { ...zero, outputTokens: 1_000_000 })).toBeCloseTo(10, 10);
    expect(
      costUsd('claude-haiku-5-5', {
        inputTokens: 1000,
        outputTokens: 2000,
        cacheWriteTokens: 500,
        cacheReadTokens: 10_000,
      }),
    ).toBeCloseTo(0.0012625, 10);
  });

  it('applies Haiku’s long context rate above 100,000 input tokens', () => {
    expect(costUsd('claude-haiku-5-5', { ...zero, inputTokens: 200_000 })).toBeCloseTo(0.1, 10);
  });

  it('adds web searches at $10 per 1,000', () => {
    expect(costUsd('claude-sonnet-5-5', { ...zero, webSearchRequests: 3 })).toBeCloseTo(0.03, 10);
    expect(
      costUsd('claude-opus-5-5', { ...zero, inputTokens: 1_000_000, webSearchRequests: 1000 }),
    ).toBeCloseTo(14, 10);
  });

  it('counts an unknown model at the highest price', () => {
    expect(costUsd('claude-inconnu', { ...zero, inputTokens: 1_000_000 })).toBeCloseTo(4, 10);
  });
});

it('costEur converts with the given rate', () => {
  expect(costEur('claude-sonnet-5-5', { ...zero, outputTokens: 1_000_000 }, 0.9)).toBeCloseTo(
    9,
    10,
  );
});

it('the budget month starts on the 1st at midnight UTC', () => {
  const date = new Date('2026-12-19T15:00:00Z');
  expect(monthStart(date)).toBe('2026-12-01T00:00:00.000Z');
  expect(monthKey(date)).toBe('2026-12');
});

describe('budgetState', () => {
  it('reports a budget reached or exceeded', () => {
    expect(budgetState(50, 50)).toEqual({
      spentUsd: 50,
      budgetUsd: 50,
      remainingUsd: 0,
      exhausted: true,
    });
    expect(budgetState(60, 50).remainingUsd).toBe(0);
    expect(budgetState(12.5, 50)).toEqual({
      spentUsd: 12.5,
      budgetUsd: 50,
      remainingUsd: 37.5,
      exhausted: false,
    });
  });
});

describe('OpenAI prices', () => {
  it('counts each type of token at the OpenAI model’s price', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, inputTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.2,
      10,
    );
    expect(costUsd('gpt-6.2-sol', { ...zero, outputTokens: 1_000_000 }, 'openai')).toBeCloseTo(
      10,
      10,
    );
    expect(costUsd('gpt-6-luna', { ...zero, cacheReadTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.001,
      10,
    );
    expect(costUsd('gpt-6-luna', { ...zero, cacheWriteTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.0125,
      10,
    );
  });

  it('adds web searches at $10 per 1,000', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, webSearchRequests: 4 }, 'openai')).toBeCloseTo(
      0.04,
      10,
    );
  });

  it('applies the long context rate above 272,000 input tokens (input × 2, output × 1.5)', () => {
    expect(
      costUsd('gpt-6.2-sol', { ...zero, inputTokens: 300_000, outputTokens: 100_000 }, 'openai'),
    ).toBeCloseTo(300_000 * 4e-6 + 100_000 * 15e-6, 10);
  });

  it('counts an unknown OpenAI model at OpenAI’s highest price', () => {
    expect(costUsd('gpt-inconnu', { ...zero, inputTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.8,
      10,
    );
  });

  it('stays on Claude without a provider', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, inputTokens: 1_000_000 })).toBeCloseTo(4, 10);
  });
});
