/**
 * GET /api/modules/find/benchmark : lecture seule, Claude ou OpenAI sur la recherche de prospects. Les chiffres
 * sont calculés par buildBenchmark (benchmark-logic.ts).
 */
import { db } from '../../../../sdk/server.js';
import type { DiscoveryBenchmarkResponse } from '../../shared/types.js';
import { listItems, type SearchRow } from '../db/searches.js';
import { buildBenchmark, isBenchmarkFinished, type BenchmarkSearch } from './benchmark-logic.js';

const PLAN_PURPOSE = 'recherche : plan';

interface UsageRow {
  search_id: number;
  plan_cost: number;
  first_call: string | null;
  last_call: string | null;
}

export function discoveryBenchmark(): DiscoveryBenchmarkResponse {
  const rows = db()
    .prepare('SELECT * FROM discovery_searches ORDER BY id ASC')
    .all() as unknown as SearchRow[];
  const usage = new Map(
    (
      db()
        .prepare(
          `SELECT search_id,
            COALESCE(SUM(CASE WHEN purpose = ? THEN cost_usd ELSE 0 END), 0) AS plan_cost,
            MIN(CASE WHEN purpose <> ? THEN created_at END) AS first_call,
            MAX(CASE WHEN purpose <> ? THEN created_at END) AS last_call
          FROM claude_usage WHERE search_id IS NOT NULL GROUP BY search_id`,
        )
        .all(PLAN_PURPOSE, PLAN_PURPOSE, PLAN_PURPOSE) as unknown as UsageRow[]
    ).map((row) => [row.search_id, row]),
  );
  // Candidats lus seulement pour les recherches comptées et celles des paires rejouées
  const paired = new Set(
    rows.flatMap((row) => (row.replay_of === null ? [] : [row.id, row.replay_of])),
  );
  const searches: BenchmarkSearch[] = rows.map((row) => {
    const spent = usage.get(row.id);
    const items =
      isBenchmarkFinished(row.status) || paired.has(row.id)
        ? listItems(row.id).map((item) => ({
            status: item.status,
            qualification: item.qualification?.status ?? null,
          }))
        : [];
    return {
      id: row.id,
      prompt: row.prompt,
      status: row.status,
      provider: row.provider,
      model: row.model,
      verifyProvider: row.verify_provider,
      verifyModel: row.verify_model,
      replayOf: row.replay_of,
      costUsd: row.cost_usd,
      planCostUsd: spent?.plan_cost ?? 0,
      items,
      firstCallAt: spent?.first_call ?? null,
      lastCallAt: spent?.last_call ?? null,
    };
  });
  return buildBenchmark(searches);
}
