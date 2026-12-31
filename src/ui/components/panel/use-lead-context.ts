/**
 * Un client ouvert : sa fiche chargée, l'action en cours, la relecture pendant une lecture de site ou le travail
 * d'un module. Donné à tout ce qui s'affiche dans sa conversation (voir context.ts).
 */
import { computed, onMounted, onUnmounted, provide, ref, watch, type Ref } from 'vue';

import type { LeadDetail } from '../../../shared/types';
import { api, ApiError, errorMessage } from '../../api';
import { toast } from '../../feedback';
import { details, leads, upsertLead } from '../../leads';
import { isModuleWorking } from '../../modules/registry';
import { refreshSummary } from '../../summary';
import { LEAD_CONTEXT, type LeadContext } from './context';

export function useLeadContext(
  id: Ref<number>,
  close: () => void,
): LeadContext & { loadError: Ref<string | null>; gone: Ref<boolean> } {
  /** Déjà lue il y a peu : elle s'affiche tout de suite, puis se remet à jour */
  const lead = ref<LeadDetail | null>(details.get(id.value) ?? null);
  const loadError = ref<string | null>(null);
  /** Supprimé, ou suivi par quelqu'un d'autre */
  const gone = ref(false);
  const busy = ref<string | null>(null);

  async function load(): Promise<void> {
    const wanted = id.value;
    try {
      const detail = await api.get<LeadDetail>(`/leads/${wanted}`);
      // Réponse d'un client quitté entre-temps : ignorée
      if (wanted !== id.value) return;
      lead.value = detail;
      loadError.value = null;
      gone.value = false;
      upsertLead(detail, { read: true });
    } catch (error) {
      if (wanted !== id.value) return;
      loadError.value = errorMessage(error);
      gone.value = error instanceof ApiError && error.status === 404;
    }
  }

  async function act(
    name: string,
    action: () => Promise<LeadDetail | void>,
    success?: string,
  ): Promise<boolean> {
    busy.value = name;
    try {
      const result = await action();
      if (result) {
        if (result.id === id.value) lead.value = result;
        upsertLead(result);
      }
      if (success) toast(success);
      void refreshSummary();
      return true;
    } catch (error) {
      toast(errorMessage(error), 'danger');
      return false;
    } finally {
      busy.value = null;
    }
  }

  const context: LeadContext = { id, lead, busy, act, reload: load, close };
  provide(LEAD_CONTEXT, context);

  watch(id, () => {
    lead.value = details.get(id.value) ?? null;
    loadError.value = null;
    gone.value = false;
    void load();
  });

  // Changé ailleurs avec sa fiche complète (liste, « Annuler ») : affiché aussitôt
  watch(
    () => details.get(id.value),
    (detail) => {
      if (detail) lead.value = detail;
    },
  );
  // Changé par le serveur ou par quelqu'un d'autre : la liste le voit d'abord, on relit la fiche
  watch(
    () => leads.value.find((item) => item.id === id.value)?.updatedAt,
    (updatedAt) => {
      if (updatedAt && lead.value && !busy.value && updatedAt !== lead.value.updatedAt) void load();
    },
  );

  const working = computed(
    () =>
      lead.value?.jobState === 'queued' ||
      lead.value?.jobState === 'running' ||
      (!!lead.value && isModuleWorking(lead.value)),
  );
  let timer: number | undefined;
  onMounted(() => {
    void load();
    timer = window.setInterval(() => {
      if (working.value && !document.hidden) void load();
    }, 1500);
  });
  onUnmounted(() => window.clearInterval(timer));

  return { ...context, loadError, gone };
}
