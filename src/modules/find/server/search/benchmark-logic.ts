/**
 * Comparaison Claude / OpenAI sur la recherche de prospects : agrégation pure, testée dans
 * benchmark-logic.spec.ts. Seules les recherches terminées ou arrêtées comptent dans les groupes ; les paires rejouées
 * sont toutes listées, chaque côté dit s'il est terminé.
 */
import type { AiProvider, ModelChoice } from '../../../../sdk/server.js';
import type {
  DiscoveryBenchmarkGroup,
  DiscoveryBenchmarkPair,
  DiscoveryBenchmarkResponse,
  DiscoveryBenchmarkSide,
  DiscoveryItemStatus,
  DiscoveryQualification,
  DiscoverySearchStatus,
} from '../../shared/types.js';

export interface BenchmarkSearch {
  id: number;
  prompt: string;
  status: DiscoverySearchStatus;
  provider: AiProvider;
  model: string;
  verifyProvider: AiProvider;
  verifyModel: string;
  replayOf: number | null;
  /** Dépense totale, plan compris */
  costUsd: number;
  /** Dépense du plan (appels « recherche : plan ») */
  planCostUsd: number;
  items: { status: DiscoveryItemStatus; qualification: DiscoveryQualification | null }[];
  /** Premier et dernier appel au modèle après le plan */
  firstCallAt: string | null;
  lastCallAt: string | null;
}

const FINISHED: readonly DiscoverySearchStatus[] = ['done', 'stopped', 'stopped_budget'];
const RUNNING: readonly DiscoverySearchStatus[] = ['queued', 'running'];

export const isBenchmarkFinished = (status: DiscoverySearchStatus): boolean =>
  FINISHED.includes(status);

/** Candidats nouveaux : les doublons de prospects existants et les contacts bloqués ne sont pas vérifiés */
function tally(search: BenchmarkSearch) {
  const fresh = search.items.filter(
    (item) => item.status !== 'duplicate' && item.status !== 'blocked',
  );
  const count = (status: DiscoveryQualification) =>
    fresh.filter((item) => item.qualification === status).length;
  const qualified = count('qualifie');
  const toConfirm = count('a_verifier');
  const notQualified = count('non_qualifie');
  return {
    candidates: fresh.length,
    qualified,
    toConfirm,
    notQualified,
    unverified: fresh.length - qualified - toConfirm - notQualified,
  };
}

function durationMs(search: BenchmarkSearch): number | null {
  if (!search.firstCallAt || !search.lastCallAt) return null;
  const ms = Date.parse(search.lastCallAt) - Date.parse(search.firstCallAt);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

const perQualified = (costUsd: number, qualified: number): number | null =>
  qualified > 0 ? costUsd / qualified : null;

function side(search: BenchmarkSearch): DiscoveryBenchmarkSide {
  const { candidates, qualified } = tally(search);
  const costUsd = Math.max(0, search.costUsd - search.planCostUsd);
  return {
    searchId: search.id,
    provider: search.provider,
    model: search.model,
    verifyProvider: search.verifyProvider,
    verifyModel: search.verifyModel,
    status: search.status,
    finished: isBenchmarkFinished(search.status),
    candidates,
    qualified,
    costUsd,
    costPerQualifiedUsd: perQualified(costUsd, qualified),
  };
}

export function buildBenchmark(searches: readonly BenchmarkSearch[]): DiscoveryBenchmarkResponse {
  const finished = searches.filter((search) => isBenchmarkFinished(search.status));
  const groups = new Map<string, DiscoveryBenchmarkGroup & { durations: number[] }>();
  for (const search of finished) {
    const key = `${search.provider}\u0000${search.model}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        provider: search.provider,
        model: search.model,
        verifyModels: [],
        searches: 0,
        candidates: 0,
        qualified: 0,
        toConfirm: 0,
        notQualified: 0,
        unverified: 0,
        costUsd: 0,
        costPerQualifiedUsd: null,
        avgDurationMs: null,
        durations: [],
      };
      groups.set(key, group);
    }
    const counts = tally(search);
    group.searches += 1;
    group.candidates += counts.candidates;
    group.qualified += counts.qualified;
    group.toConfirm += counts.toConfirm;
    group.notQualified += counts.notQualified;
    group.unverified += counts.unverified;
    group.costUsd += search.costUsd;
    const verify: ModelChoice = { provider: search.verifyProvider, model: search.verifyModel };
    if (
      !group.verifyModels.some(
        (choice) => choice.provider === verify.provider && choice.model === verify.model,
      )
    )
      group.verifyModels.push(verify);
    const ms = durationMs(search);
    if (ms !== null) group.durations.push(ms);
  }

  const byId = new Map(searches.map((search) => [search.id, search]));
  const pairs: DiscoveryBenchmarkPair[] = searches
    .filter((search) => search.replayOf !== null && byId.has(search.replayOf))
    .sort((a, b) => b.id - a.id)
    .map((replay) => {
      const original = byId.get(replay.replayOf as number) as BenchmarkSearch;
      return { prompt: original.prompt, original: side(original), replay: side(replay) };
    });

  const running = searches.filter((search) => RUNNING.includes(search.status)).length;
  return {
    groups: [...groups.values()]
      .map(({ durations, ...group }) => ({
        ...group,
        costPerQualifiedUsd: perQualified(group.costUsd, group.qualified),
        avgDurationMs: durations.length
          ? Math.round(durations.reduce((sum, ms) => sum + ms, 0) / durations.length)
          : null,
      }))
      .sort((a, b) => a.provider.localeCompare(b.provider) || b.searches - a.searches),
    pairs,
    counted: finished.length,
    running,
    other: searches.length - finished.length - running,
  };
}
