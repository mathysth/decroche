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
      `Budget IA du mois atteint, Claude et OpenAI compris (${formatMoney(summary.spentUsd, display)} dépensés sur ${formatMoney(summary.budgetUsd, display)}). ` +
        'Augmente-le dans Réglages, « Modèles et budget », ou attends le mois prochain.',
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

/** Refuse un nouvel appel à un modèle (Claude ou OpenAI) quand le budget du mois est atteint */
export function assertBudgetAvailable(): void {
  const summary = budgetSummary();
  if (summary.exhausted) throw new BudgetExceededError(summary);
}

export function recordUsage(input: {
  leadId: number | null;
  /** Recherche de prospects concernée */
  searchId?: number | null;
  purpose: string;
  model: string;
  usage: TokenUsage;
  /** Fournisseur de l'appel (Claude par défaut) */
  provider?: AiProvider;
}): number {
  const provider = input.provider ?? 'claude';
  const usd = costUsd(input.model, input.usage, provider);
  // cost_eur reste rempli (ancien affichage, exports) ; la référence est cost_usd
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

/** Coût IA d'un prospect (Claude et OpenAI), en dollars */
export function leadCostUsd(leadId: number): number {
  const row = db()
    .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS cost FROM claude_usage WHERE lead_id = ?')
    .get(leadId) as { cost: number };
  return row.cost;
}

/** Dépenses par mois civil en dollars, du plus ancien au plus récent (12 derniers mois au plus) */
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

/** Dépenses par mois civil et par fournisseur, du plus ancien au plus récent */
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

/** Coût d'une recherche de prospects par fournisseur */
export function searchCostByProvider(searchId: number): ProviderCost[] {
  return db()
    .prepare(
      `SELECT provider, COALESCE(SUM(cost_usd), 0) AS costUsd, COUNT(*) AS calls
        FROM claude_usage WHERE search_id = ? GROUP BY provider ORDER BY provider`,
    )
    .all(searchId) as unknown as ProviderCost[];
}
