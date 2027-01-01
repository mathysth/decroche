import { describe, expect, it } from 'vitest';

import { byMonth } from './spending';

const row = (month: string, provider: 'claude' | 'openai', costUsd: number) => ({
  month,
  provider,
  costUsd,
  calls: 1,
  webSearches: 0,
});

describe('byMonth', () => {
  it('groups the providers of a month, latest first', () => {
    const months = byMonth([
      row('2026-11', 'claude', 5),
      row('2026-12', 'claude', 8),
      row('2026-12', 'openai', 2),
    ]);

    expect(months.map(({ month, costUsd, share }) => [month, costUsd, share])).toEqual([
      ['2026-12', 10, 1],
      ['2026-11', 5, 0.5],
    ]);
    expect(months[0]!.providers).toHaveLength(2);
  });

  it('keeps an empty bar when nothing cost anything', () => {
    expect(byMonth([row('2026-12', 'claude', 0)])[0]!.share).toBe(0);
    expect(byMonth([])).toEqual([]);
  });
});
