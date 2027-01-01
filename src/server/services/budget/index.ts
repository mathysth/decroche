import { asc, count, desc, eq, gte, inArray, sql } from 'drizzle-orm';

import { formatMoney } from '../../../shared/money.js';
import type {
  AiProvider,
  BudgetSummary,
  ProviderCost,
  ProviderUsageMonth,
  UsageMonth,
} from '../../../shared/types.js';
import { total } from '../../db/functions.js';
import { db, nowIso } from '../../db/index.js';
import { claudeUsage } from '../../db/schema/index.js';
import { searchSpent } from '../../modules/registry.js';
import { currentSettings } from '../settings/index.js';
import { budgetState, costEur, costUsd, monthKey, monthStart, type TokenUsage } from './pricing.js';

export class BudgetExceededError extends Error {
  constructor(summary: BudgetSummary) {
    const display = currentSettings();
    super(
      `This month’s AI budget is used up, Claude and OpenAI included (${formatMoney(summary.spentUsd, display)} spent out of ${formatMoney(summary.budgetUsd, display)}). ` +
        'Raise it in Settings, “Models and budget”, or wait until next month.',
    );
    this.name = 'BudgetExceededError';
  }
}

/** “2026-12” */
const month = sql<string>`substr(${claudeUsage.created_at}, 1, 7)`;
const SPENT = {
  costUsd: total(claudeUsage.cost_usd),
  calls: count(),
};

export function budgetSummary(now = new Date()): BudgetSummary {
  const row = db()
    .select(SPENT)
    .from(claudeUsage)
    .where(gte(claudeUsage.created_at, monthStart(now)))
    .get()!;
  const state = budgetState(row.costUsd, currentSettings().monthlyBudgetUsd);
  return { month: monthKey(now), calls: row.calls, ...state };
}

/** Refuses a new call to a model (Claude or OpenAI) when the month's budget is reached */
export function assertBudgetAvailable(): void {
  const summary = budgetSummary();
  if (summary.exhausted) throw new BudgetExceededError(summary);
}

export function recordUsage(input: {
  leadId: number | null;
  /** Lead search concerned */
  searchId?: number | null;
  purpose: string;
  model: string;
  usage: TokenUsage;
  /** Provider of the call (Claude by default) */
  provider?: AiProvider;
}): number {
  const provider = input.provider ?? 'claude';
  const usd = costUsd(input.model, input.usage, provider);
  // cost_eur is still filled in (old display, exports); the reference is cost_usd
  const eur = costEur(input.model, input.usage, currentSettings().usdToEur, provider);
  const searchId = input.searchId ?? null;
  const webSearches = input.usage.webSearchRequests ?? 0;
  db()
    .insert(claudeUsage)
    .values({
      lead_id: input.leadId,
      search_id: searchId,
      purpose: input.purpose,
      model: input.model,
      input_tokens: input.usage.inputTokens,
      output_tokens: input.usage.outputTokens,
      cache_write_tokens: input.usage.cacheWriteTokens,
      cache_read_tokens: input.usage.cacheReadTokens,
      web_search_requests: webSearches,
      cost_usd: usd,
      cost_eur: eur,
      created_at: nowIso(),
      provider,
    })
    .run();
  if (searchId !== null) searchSpent({ searchId, usd, eur, webSearches });
  return usd;
}

/** AI cost of a lead (Claude and OpenAI), in dollars */
export function leadCostUsd(leadId: number): number {
  return db()
    .select({ cost: SPENT.costUsd })
    .from(claudeUsage)
    .where(eq(claudeUsage.lead_id, leadId))
    .get()!.cost;
}

/** Spending per calendar month in dollars, from oldest to newest (last 12 months at most) */
export function monthlyUsage(limit = 12): UsageMonth[] {
  return db()
    .select({ month, ...SPENT, webSearches: total(claudeUsage.web_search_requests) })
    .from(claudeUsage)
    .groupBy(month)
    .orderBy(desc(month))
    .limit(limit)
    .all()
    .reverse();
}

/** Spending per calendar month and per provider, from oldest to newest */
export function monthlyUsageByProvider(limitMonths = 12): ProviderUsageMonth[] {
  const lastMonths = db()
    .selectDistinct({ month })
    .from(claudeUsage)
    .orderBy(desc(month))
    .limit(limitMonths);
  return db()
    .select({
      month,
      provider: claudeUsage.provider,
      ...SPENT,
      webSearches: total(claudeUsage.web_search_requests),
    })
    .from(claudeUsage)
    .where(inArray(month, lastMonths))
    .groupBy(month, claudeUsage.provider)
    .orderBy(asc(month), asc(claudeUsage.provider))
    .all();
}

/** Cost of a lead search per provider */
export function searchCostByProvider(searchId: number): ProviderCost[] {
  return db()
    .select({ provider: claudeUsage.provider, ...SPENT })
    .from(claudeUsage)
    .where(eq(claudeUsage.search_id, searchId))
    .groupBy(claudeUsage.provider)
    .orderBy(asc(claudeUsage.provider))
    .all();
}
