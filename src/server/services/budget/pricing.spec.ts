import { describe, expect, it } from 'vitest';

import { budgetState, costEur, costUsd, monthKey, monthStart } from './pricing.js';

const zero = { inputTokens: 0, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 };

describe('costUsd', () => {
  it('compte chaque type de jeton à son prix', () => {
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

  it('applique le tarif long contexte de Haiku au-delà de 100 000 jetons d’entrée', () => {
    expect(costUsd('claude-haiku-5-5', { ...zero, inputTokens: 200_000 })).toBeCloseTo(0.1, 10);
  });

  it('ajoute les recherches web à 10 $ les 1 000', () => {
    expect(costUsd('claude-sonnet-5-5', { ...zero, webSearchRequests: 3 })).toBeCloseTo(0.03, 10);
    expect(
      costUsd('claude-opus-5-5', { ...zero, inputTokens: 1_000_000, webSearchRequests: 1000 }),
    ).toBeCloseTo(14, 10);
  });

  it('compte un modèle inconnu au prix le plus élevé', () => {
    expect(costUsd('claude-inconnu', { ...zero, inputTokens: 1_000_000 })).toBeCloseTo(4, 10);
  });
});

it('costEur convertit avec le taux donné', () => {
  expect(costEur('claude-sonnet-5-5', { ...zero, outputTokens: 1_000_000 }, 0.9)).toBeCloseTo(
    9,
    10,
  );
});

it('le mois du budget commence le 1er à minuit UTC', () => {
  const date = new Date('2026-12-19T15:00:00Z');
  expect(monthStart(date)).toBe('2026-12-01T00:00:00.000Z');
  expect(monthKey(date)).toBe('2026-12');
});

describe('budgetState', () => {
  it('signale un budget atteint ou dépassé', () => {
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

describe('prix OpenAI', () => {
  it('compte chaque type de jeton au prix du modèle OpenAI', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, inputTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.2,
      10,
    );
    expect(costUsd('gpt-6.2-sol', { ...zero, outputTokens: 1_000_000 }, 'openai')).toBeCloseTo(
      10,
      10,
    );
    expect(costUsd('gpt-6-luna', { ...zero, cacheReadTokens: 1_000_000 }, 'openai')).toBeCloseTo(
      0.01,
      10,
    );
    expect(costUsd('gpt-6-luna', { ...zero, cacheWriteTokens: 1_000_000 }, 'openai')).toBeCloseTo(
      0.125,
      10,
    );
  });

  it('ajoute les recherches web à 10 $ les 1 000', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, webSearchRequests: 4 }, 'openai')).toBeCloseTo(
      0.04,
      10,
    );
  });

  it('applique le tarif long contexte au-delà de 272 000 jetons d’entrée (entrée × 2, sortie × 1,5)', () => {
    expect(
      costUsd('gpt-6.2-sol', { ...zero, inputTokens: 300_000, outputTokens: 100_000 }, 'openai'),
    ).toBeCloseTo(300_000 * 4e-6 + 100_000 * 15e-6, 10);
  });

  it('compte un modèle OpenAI inconnu au prix le plus élevé d’OpenAI', () => {
    expect(costUsd('gpt-inconnu', { ...zero, inputTokens: 100_000 }, 'openai')).toBeCloseTo(
      0.8,
      10,
    );
  });

  it('reste sur Claude sans fournisseur', () => {
    expect(costUsd('gpt-6.2-sol', { ...zero, inputTokens: 1_000_000 })).toBeCloseTo(4, 10);
  });
});
