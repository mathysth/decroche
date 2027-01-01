/**
 * GET /api/modules/find/benchmark: read only, Claude or OpenAI on lead search. The figures are computed by
 * buildBenchmark (benchmark-logic.ts).
 */
import { asc, isNotNull, max, min, sql } from 'drizzle-orm';

import { claudeUsage, total } from '../../../../sdk/database.js';
import { db } from '../../../../sdk/server.js';
import type { DiscoveryBenchmarkResponse } from '../../shared/types.js';
import { listItems } from '../db/searches.js';
import { discoverySearches } from '../schema.js';
import { buildBenchmark, isBenchmarkFinished, type BenchmarkSearch } from './benchmark-logic.js';

const PLAN_PURPOSE = 'search: plan';

export function discoveryBenchmark(): DiscoveryBenchmarkResponse {
  const rows = db().select().from(discoverySearches).orderBy(asc(discoverySearches.id)).all();
  const { purpose, cost_usd, created_at, search_id } = claudeUsage;
  // The calls after the plan
  const calledAt = sql<string>`CASE WHEN ${purpose} <> ${PLAN_PURPOSE} THEN ${created_at} END`;
  const usage = new Map(
    db()
      .select({
        search_id,
        plan_cost: total(sql`CASE WHEN ${purpose} = ${PLAN_PURPOSE} THEN ${cost_usd} ELSE 0 END`),
        first_call: min(calledAt),
        last_call: max(calledAt),
      })
      .from(claudeUsage)
      .where(isNotNull(search_id))
      .groupBy(search_id)
      .all()
      .map((row) => [row.search_id, row]),
  );
  // Candidates read only for the counted searches and those of replayed pairs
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
