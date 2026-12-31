/**
 * Appels enchaînés : la liste du moment, figée au départ, un client après l'autre dans sa conversation. On note,
 * on passe au suivant. On peut revenir en arrière, annuler, et reprendre plus tard dans la journée.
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
  /** De quoi annuler l'appel noté */
  undoId?: number;
}
export interface Run {
  title: string;
  startedAt: number;
  steps: RunStep[];
  /** Où on en est ; égal au nombre de clients quand tout est fait */
  at: number;
  /** Dernier appel noté */
  endedAt: number;
}
/** Gardée jusqu'au soir : demain, ce n'est plus la même liste */
export const run = kept<Run | null>('run', (value) => {
  const saved = value as Run | null;
  if (!Array.isArray(saved?.steps) || typeof saved.at !== 'number') return null;
  const today = new Date().toDateString();
  return new Date(saved.startedAt).toDateString() === today ? saved : null;
});
export const runStep = computed<RunStep | null>(() => run.value?.steps[run.value.at] ?? null);
export const runDone = computed(() => !!run.value && run.value.at >= run.value.steps.length);
/** Son appel est ouvert : un formulaire commencé, ou c'est son tour dans la série */
export const isOnCall = (id: number): boolean => !!callWith(id) || runStep.value?.id === id;

/**
 * Ceux qu'on peut appeler : un numéro, et jamais « Ne plus contacter ». Ceux qui ont dit non ou déjà signé n'y sont que si on
 * les a choisis (`chosen`), ou si la liste ne contient qu'eux.
 */
export function callable(list: readonly LeadSummary[], chosen = false): LeadSummary[] {
  const reachable = list.filter((lead) => lead.phone && lead.role !== 'ne_plus_contacter');
  const open = reachable.filter(({ role }) => role !== 'pas_interesse' && role !== 'compte_repris');
  return !chosen && open.length ? open : reachable;
}

/** Premier client à appeler, ou null s'il n'y a personne à appeler dans la liste */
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

/** Note ce qui s'est passé avec ce client et donne le suivant ; null : c'était le dernier */
export function advance(outcome: Outcome | 'skipped', undoId?: number): number | null {
  if (!run.value) return null;
  const steps = run.value.steps.map((step, index) =>
    index === run.value!.at ? { ...step, outcome, undoId } : step,
  );
  // Le premier qui attend encore : après un détour (quelqu'un a rappelé), on reprend là où on en était
  const waiting = steps.findIndex((step) => !step.outcome);
  const at = waiting < 0 ? steps.length : waiting;
  const endedAt = outcome === 'skipped' ? run.value.endedAt : Date.now();
  run.value = { ...run.value, steps, at, endedAt };
  return steps[at]?.id ?? null;
}
/** Revenir au client d'avant */
export function back(): number | null {
  if (!run.value || run.value.at === 0) return null;
  run.value = { ...run.value, at: run.value.at - 1 };
  return runStep.value?.id ?? null;
}
/** L'appel noté avec ce client est annulé : il redevient à appeler */
export function forgetOutcome(id: number): void {
  if (!run.value) return;
  run.value = {
    ...run.value,
    steps: run.value.steps.map((step) => (step.id === id ? { id, outcome: null } : step)),
  };
}
/** On ouvre un autre client de la série (il rappelle, on l'a choisi) : c'est son tour, puis on revient où on en était */
export function jumpTo(id: number): void {
  const at = run.value?.steps.findIndex((step) => step.id === id) ?? -1;
  if (run.value && at >= 0) run.value = { ...run.value, at };
}
/** On est passé au client d'après sans l'appeler. Un appel commencé, lui, attend d'être noté. */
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
/** On s'arrête avant la fin. Vrai : des appels sont faits, on montre ce qu'ils ont donné. */
export function finishRun(): boolean {
  if (run.value && runCalls.value) run.value = { ...run.value, at: run.value.steps.length };
  else run.value = null;
  return !!run.value;
}

/** Ce qui reste d'une heure d'appels : qui a dit quoi, et ceux qu'on a passés */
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
