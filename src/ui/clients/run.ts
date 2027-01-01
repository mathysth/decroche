/**
 * Call runs: the current list, frozen at the start, one client after another in their conversation. You log, move to
 * the next. You can go back, undo, and resume later in the day.
 */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import type { LeadSummary } from '../../shared/types';
import { toast } from '../feedback';
import { kept } from '../kept';
import { callWith, isToNote, OUTCOMES, type Outcome } from './call';

export interface RunStep {
  id: number;
  outcome: Outcome | 'skipped' | null;
  /** What's needed to undo the logged call */
  undoId?: number;
}
export interface Run {
  title: string;
  startedAt: number;
  steps: RunStep[];
  /** Where we are; equal to the number of clients when all is done */
  at: number;
  /** Last logged call */
  endedAt: number;
}
/** Kept until the evening: tomorrow, it's no longer the same list */
export const run = kept<Run | null>('run', (value) => {
  const saved = value as Run | null;
  if (!Array.isArray(saved?.steps) || typeof saved.at !== 'number') return null;
  const today = new Date().toDateString();
  return new Date(saved.startedAt).toDateString() === today ? saved : null;
});
export const runStep = computed<RunStep | null>(() => run.value?.steps[run.value.at] ?? null);
export const runDone = computed(() => !!run.value && run.value.at >= run.value.steps.length);
/** Their call is open: a form started, or it's their turn in the run */
export const isOnCall = (id: number): boolean => !!callWith(id) || runStep.value?.id === id;

/**
 * Those who can be called: a number, and never “Do not contact”. Those who said no or already signed are only there if
 * chosen (`chosen`), or if the list contains only them.
 */
export function callable(list: readonly LeadSummary[], chosen = false): LeadSummary[] {
  const reachable = list.filter((lead) => lead.phone && lead.role !== 'ne_plus_contacter');
  const open = reachable.filter(({ role }) => !['pas_interesse', 'converti'].includes(role));
  return !chosen && open.length ? open : reachable;
}

/** First client to call, or null if there is no one to call in the list */
export function startRun(
  list: readonly LeadSummary[],
  title: string,
  chosen = false,
): number | null {
  const ids = callable(list, chosen).map((lead) => lead.id);
  const aside = list.length - ids.length;
  if (!ids.length) {
    toast(aside ? tr('Personne à appeler ici.') : tr('Personne à appeler pour l’instant.'), 'info');
    return null;
  }
  if (aside)
    toast(
      tr(
        '{count} {count:client laissé|clients laissés} de côté : pas de numéro, ou à ne pas rappeler',
        { count: aside },
      ),
      'info',
    );
  const now = Date.now();
  run.value = {
    title,
    startedAt: now,
    steps: ids.map((id) => ({ id, outcome: null })),
    at: 0,
    endedAt: now,
  };
  return ids[0]!;
}

/** Logs what happened with this client and gives the next; null: that was the last */
export function advance(outcome: Outcome | 'skipped', undoId?: number): number | null {
  if (!run.value) return null;
  const steps = run.value.steps.map((step, index) =>
    index === run.value!.at ? { ...step, outcome, undoId } : step,
  );
  // The first one still waiting: after a detour (someone called back), we resume where we were
  const waiting = steps.findIndex((step) => !step.outcome);
  const at = waiting < 0 ? steps.length : waiting;
  const endedAt = outcome === 'skipped' ? run.value.endedAt : Date.now();
  run.value = { ...run.value, steps, at, endedAt };
  return steps[at]?.id ?? null;
}
/** Go back to the previous client */
export function back(): number | null {
  if (!run.value || run.value.at === 0) return null;
  run.value = { ...run.value, at: run.value.at - 1 };
  return runStep.value?.id ?? null;
}
/** The call logged with this client is undone: they are to be called again */
export function forgetOutcome(id: number): void {
  if (!run.value) return;
  run.value = {
    ...run.value,
    steps: run.value.steps.map((step) => (step.id === id ? { id, outcome: null } : step)),
  };
}
/** Another client of the run is opened (they call back, or were picked): it's their turn, then back to where we were */
export function jumpTo(id: number): void {
  const at = run.value?.steps.findIndex((step) => step.id === id) ?? -1;
  if (run.value && at >= 0) run.value = { ...run.value, at };
}
/** Moved to the next client without calling this one. A started call, though, waits to be logged. */
export function skip(id: number): void {
  const form = callWith(id);
  if (!run.value || (form && isToNote(form))) return;
  run.value = {
    ...run.value,
    steps: run.value.steps.map((step) =>
      step.id === id && !step.outcome ? { ...step, outcome: 'skipped' } : step,
    ),
  };
}
export function stopRun(): void {
  run.value = null;
}
/** Stop before the end. True: calls were made, show what they produced. */
export function finishRun(): boolean {
  if (run.value && runCalls.value) run.value = { ...run.value, at: run.value.steps.length };
  else run.value = null;
  return !!run.value;
}

/** What remains of an hour of calls: who said what, and those skipped */
export const tally = computed(() => {
  const steps = run.value?.steps ?? [];
  const ids = (outcome: RunStep['outcome']) =>
    steps.filter((step) => step.outcome === outcome).map((step) => step.id);
  return [
    ...OUTCOMES.map(({ key, label }) => ({ key, label, ids: ids(key) })),
    { key: 'skipped' as const, label: tr('Passés'), ids: ids('skipped') },
  ].filter((item) => item.ids.length);
});
export const runCalls = computed(
  () => run.value?.steps.filter((step) => step.outcome && step.outcome !== 'skipped').length ?? 0,
);
