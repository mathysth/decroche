import { formatMoney } from '../../../shared/money.js';
import type {
  AiProvider,
  BudgetSummary,
  ProviderCost,
  ProviderUsageMonth,
  UsageMonth,
} from '../../../shared/types.js';
import { db, nowIso } from '../../db/index.js';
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

export function budgetSummary(now = new Date()): BudgetSummary {
  const row = db()
    .prepare(
      'SELECT COALESCE(SUM(cost_usd), 0) AS spent, COUNT(*) AS calls FROM claude_usage WHERE created_at >= ?',
    )
    .get(monthStart(now)) as { spent: number; calls: number };
  const state = budgetState(row.spent, currentSettings().monthlyBudgetUsd);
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
    .prepare(
      `INSERT INTO claude_usage (lead_id, search_id, purpose, model, input_tokens, output_tokens, cache_write_tokens,
        cache_read_tokens, web_search_requests, cost_usd, cost_eur, created_at, provider)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.leadId,
      searchId,
      input.purpose,
      input.model,
      input.usage.inputTokens,
      input.usage.outputTokens,
      input.usage.cacheWriteTokens,
      input.usage.cacheReadTokens,
      webSearches,
      usd,
      eur,
      nowIso(),
      provider,
    );
  if (searchId !== null) searchSpent({ searchId, usd, eur, webSearches });
  return usd;
}

/** AI cost of a lead (Claude and OpenAI), in dollars */
export function leadCostUsd(leadId: number): number {
  const row = db()
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS cost FROM claude_usage WHERE lead_id = ?')
    .get(leadId) as { cost: number };
  return row.cost;
}

/** Spending per calendar month in dollars, from oldest to newest (last 12 months at most) */
export function monthlyUsage(limit = 12): UsageMonth[] {
  const rows = db()
    .prepare(
      `SELECT substr(created_at, 1, 7) AS month, COALESCE(SUM(cost_usd), 0) AS costUsd, COUNT(*) AS calls,
        COALESCE(SUM(web_search_requests), 0) AS webSearches
        FROM claude_usage GROUP BY month ORDER BY month DESC LIMIT ?`,
    )
    .all(limit) as unknown as UsageMonth[];
  return rows.reverse();
}

/** Spending per calendar month and per provider, from oldest to newest */
export function monthlyUsageByProvider(limitMonths = 12): ProviderUsageMonth[] {
  const rows = db()
    .prepare(
      `SELECT substr(created_at, 1, 7) AS month, provider, COALESCE(SUM(cost_usd), 0) AS costUsd,
        COUNT(*) AS calls, COALESCE(SUM(web_search_requests), 0) AS webSearches
        FROM claude_usage WHERE substr(created_at, 1, 7) IN (
          SELECT DISTINCT substr(created_at, 1, 7) FROM claude_usage ORDER BY 1 DESC LIMIT ?
        )
        GROUP BY month, provider ORDER BY month, provider`,
    )
    .all(limitMonths) as unknown as ProviderUsageMonth[];
  return rows;
}

/** Cost of a lead search per provider */
export function searchCostByProvider(searchId: number): ProviderCost[] {
  return db()
    .prepare(
      `SELECT provider, COALESCE(SUM(cost_usd), 0) AS costUsd, COUNT(*) AS calls
        FROM claude_usage WHERE search_id = ? GROUP BY provider ORDER BY provider`,
    )
    .all(searchId) as unknown as ProviderCost[];
}
