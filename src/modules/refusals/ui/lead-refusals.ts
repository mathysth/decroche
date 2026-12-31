/**
 * Raisons de refus d'un prospect, chargées à part de la fiche : la reformulation tourne en arrière-plan, on
 * recharge toutes les deux secondes tant qu'une raison attend l'IA.
 */
import { computed, effectScope, type EffectScope, onScopeDispose, ref, watch, type Ref } from 'vue';

import { api, errorMessage, toast, tr, type LeadContext, useLead } from '../../../sdk/ui';

import type { LeadRefusalsResponse, RefusalReason, RefusalTheme } from '../shared/refusals';

const POLL_MS = 2_000;

function loadLeadRefusals(leadId: Ref<number>, changeKey: Ref<unknown>) {
  const data = ref<LeadRefusalsResponse | null>(null);
  const busy = ref<number | 'add' | null>(null);
  let timer: number | undefined;
  /** Gestes faits : une relecture demandée avant l'un d'eux ramènerait l'ancien texte */
  let updates = 0;

  const waiting = computed(
    () =>
      (data.value?.comments ?? []).some((note) => note.processing) ||
      (data.value?.reasons ?? []).some(
        (reason) => reason.aiState === 'pending' || reason.aiState === 'running',
      ),
  );

  let left = false;
  function schedule(): void {
    window.clearTimeout(timer);
    if (!left && waiting.value) timer = window.setTimeout(() => void load(), POLL_MS);
  }

  async function load(): Promise<void> {
    const id = leadId.value;
    const before = updates;
    try {
      const response = await api.get<LeadRefusalsResponse>(`/leads/${id}/modules/refusals`);
      if (id === leadId.value && before === updates) data.value = response;
    } catch {
      // Serveur arrêté : la fiche affiche déjà son erreur
    }
    schedule();
  }

  async function run(
    key: number | 'add',
    action: () => Promise<LeadRefusalsResponse>,
    success?: string,
  ): Promise<boolean> {
    const id = leadId.value;
    busy.value = key;
    try {
      const response = await action();
      updates += 1;
      // On a pu passer au client suivant entre-temps
      if (id === leadId.value) data.value = response;
      if (success) toast(success);
      schedule();
      return true;
    } catch (error) {
      toast(errorMessage(error), 'danger');
      return false;
    } finally {
      busy.value = null;
    }
  }

  watch([leadId, changeKey], () => void load(), { immediate: true });
  onScopeDispose(() => {
    left = true;
    window.clearTimeout(timer);
  });

  const themesById = computed(
    () => new Map((data.value?.themes ?? []).map((theme) => [theme.id, theme] as const)),
  );

  return {
    data,
    busy,
    themesById,
    reload: load,
    add: (note: string) =>
      run(
        'add',
        () => api.post<LeadRefusalsResponse>(`/leads/${leadId.value}/modules/refusals`, { note }),
        tr('Raison du refus enregistrée'),
      ),
    save: (
      reason: RefusalReason,
      fields: { summary?: string | null; quote?: string | null; themeIds?: number[] },
    ) =>
      run(
        reason.id,
        () => api.patch<LeadRefusalsResponse>(`/modules/refusals/reasons/${reason.id}`, fields),
        tr('Raison modifiée'),
      ),
    retry: (reason: RefusalReason) =>
      run(reason.id, () =>
        api.post<LeadRefusalsResponse>(`/modules/refusals/reasons/${reason.id}/retry`),
      ),
    remove: (reason: RefusalReason) =>
      run(
        reason.id,
        () => api.delete<LeadRefusalsResponse>(`/modules/refusals/reasons/${reason.id}`),
        tr('Raison supprimée'),
      ),
  };
}

export type LeadRefusals = ReturnType<typeof loadLeadRefusals>;

/** Une seule lecture par client, partagée par toutes les lignes de sa conversation */
const shared = new WeakMap<
  LeadContext,
  { uses: number; scope: EffectScope; refusals: LeadRefusals }
>();
export function useLeadRefusals(): LeadRefusals {
  const ctx = useLead();
  let own = shared.get(ctx);
  if (!own) {
    const scope = effectScope(true);
    const changes = computed(() => {
      const { calls = [], events = [], status } = ctx.lead.value ?? {};
      return `${calls.length}/${events.length}/${status}`;
    });
    own = { uses: 0, scope, refusals: scope.run(() => loadLeadRefusals(ctx.id, changes))! };
    shared.set(ctx, own);
  }
  const mine = own;
  mine.uses += 1;
  onScopeDispose(() => {
    mine.uses -= 1;
    if (mine.uses) return;
    mine.scope.stop();
    shared.delete(ctx);
  });
  return mine.refusals;
}
/** Le refus appris par cette ligne de la conversation */
export const isAbout =
  (key: string) =>
  ({ callId, eventId }: RefusalReason): boolean =>
    key === `call-${callId}` || key === `event-${eventId}`;

/** Thèmes à proposer dans l'éditeur : actifs, puis ceux proposés par l'IA */
export function selectableThemes(themes: readonly RefusalTheme[]): RefusalTheme[] {
  return [...themes].sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1));
}
