import { describe, expect, it } from 'vitest';

import { buildBenchmark, type BenchmarkSearch } from './benchmark-logic.js';

const search = (overrides: Partial<BenchmarkSearch> & { id: number }): BenchmarkSearch => ({
  prompt: 'Studios de répétition à Lyon',
  status: 'done',
  provider: 'claude',
  model: 'claude-sonnet-5-5',
  verifyProvider: 'claude',
  verifyModel: 'claude-haiku-5-5',
  replayOf: null,
  costUsd: 2,
  planCostUsd: 0.2,
  items: [],
  firstCallAt: null,
  lastCallAt: null,
  ...overrides,
});

describe('buildBenchmark', () => {
  it('groups finished searches by provider and discovery model', () => {
    const result = buildBenchmark([
      search({
        id: 1,
        items: [
          { status: 'pending', qualification: 'qualifie' },
          { status: 'accepted', qualification: 'qualifie' },
          { status: 'rejected', qualification: 'non_qualifie' },
          { status: 'pending', qualification: 'a_verifier' },
          { status: 'pending', qualification: null },
          { status: 'duplicate', qualification: null },
          { status: 'blocked', qualification: null },
        ],
        firstCallAt: '2026-12-19T10:00:00.000Z',
        lastCallAt: '2026-12-19T10:10:00.000Z',
      }),
      search({
        id: 2,
        costUsd: 4,
        verifyModel: 'claude-sonnet-5-5',
        items: [{ status: 'pending', qualification: 'qualifie' }],
        firstCallAt: '2026-12-19T11:00:00.000Z',
        lastCallAt: '2026-12-19T11:20:00.000Z',
      }),
      search({ id: 3, provider: 'openai', model: 'gpt-6.2-sol', status: 'stopped_budget' }),
      search({ id: 4, status: 'running', costUsd: 9 }),
      search({ id: 5, status: 'draft' }),
      search({ id: 6, status: 'error' }),
    ]);

    expect(result.counted).toBe(3);
    expect(result.running).toBe(1);
    expect(result.other).toBe(2);
    expect(result.groups).toHaveLength(2);
    const claude = result.groups.find((group) => group.provider === 'claude');
    expect(claude).toMatchObject({
      model: 'claude-sonnet-5-5',
      searches: 2,
      candidates: 6,
      qualified: 3,
      toConfirm: 1,
      notQualified: 1,
      unverified: 1,
      costUsd: 6,
      costPerQualifiedUsd: 2,
      avgDurationMs: 15 * 60_000,
    });
    expect(claude?.verifyModels).toHaveLength(2);
    const openai = result.groups.find((group) => group.provider === 'openai');
    expect(openai).toMatchObject({ searches: 1, qualified: 0, costPerQualifiedUsd: null });
    expect(openai?.avgDurationMs).toBeNull();
  });

  it('pairs a replay with its original, costs without the plan', () => {
    const result = buildBenchmark([
      search({
        id: 10,
        costUsd: 3.2,
        planCostUsd: 0.2,
        items: [
          { status: 'pending', qualification: 'qualifie' },
          { status: 'pending', qualification: 'qualifie' },
        ],
      }),
      search({
        id: 11,
        provider: 'openai',
        model: 'gpt-6.2-sol',
        verifyProvider: 'openai',
        verifyModel: 'gpt-6.2-sol',
        replayOf: 10,
        status: 'running',
        costUsd: 1,
        planCostUsd: 0,
        items: [{ status: 'pending', qualification: 'qualifie' }],
      }),
      // Recherche d'origine supprimée : pas de paire
      search({ id: 12, replayOf: 99 }),
    ]);

    expect(result.pairs).toHaveLength(1);
    const [pair] = result.pairs;
    expect(pair?.original).toMatchObject({
      searchId: 10,
      qualified: 2,
      costUsd: 3,
      costPerQualifiedUsd: 1.5,
      finished: true,
    });
    expect(pair?.replay).toMatchObject({
      searchId: 11,
      provider: 'openai',
      qualified: 1,
      costUsd: 1,
      finished: false,
    });
    // La recherche rejouée encore en cours n'entre pas dans les groupes
    expect(result.groups.every((group) => group.provider === 'claude')).toBe(true);
  });
});
