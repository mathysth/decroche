/**
 * An open client: their loaded record, the running action, the reload while a site is being read or a module is
 * working. Provided to everything shown in their conversation (see context.ts).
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
  /** Already read a moment ago: it shows right away, then updates */
  const lead = ref<LeadDetail | null>(details.get(id.value) ?? null);
  const loadError = ref<string | null>(null);
  /** Deleted, or followed by someone else */
  const gone = ref(false);
  const busy = ref<string | null>(null);

  async function load(): Promise<void> {
    const wanted = id.value;
    try {
      const detail = await api.get<LeadDetail>(`/leads/${wanted}`);
      // Response for a client left in the meantime: ignored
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

  // Changed elsewhere along with its full record (list, “Undo”): shown at once
  watch(
    () => details.get(id.value),
    (detail) => {
      if (detail) lead.value = detail;
    },
  );
  // Changed by the server or by someone else: the list sees it first, we reload the record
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
