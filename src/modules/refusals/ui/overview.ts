/** Les refus qui passent les filtres, relus à chaque changement de filtre et tant que l'IA en range */
import { computed, onUnmounted, ref, watch } from 'vue';

import { api, errorMessage, toast } from '../../../sdk/ui';

import type {
  RecontactCandidate,
  RecontactMessage,
  RefusalFilters,
  RefusalsOverview,
} from '../shared/refusals';

const POLL_MS = 3000;

/* ---- Ce que l'IA écrit --------------------------------------------------------------------------------------------------- */
/* Chaque texte coûte. Ce qui est en route se sait donc même après avoir quitté la page : revenir ne le redemande pas. */
export const writingSynthesis = ref(false);
/** Client à qui un e-mail s'écrit */
export const writingTo = ref<number | null>(null);

export async function writeSynthesis(filters: RefusalFilters): Promise<void> {
  writingSynthesis.value = true;
  try {
    await api.post('/modules/refusals/synthesis', filters);
  } finally {
    writingSynthesis.value = false;
  }
}

/** Écrit l'e-mail, ou le réécrit : le nouveau remplace l'ancien */
export async function writeTo({
  leadId,
  reasonId,
  themeId,
}: RecontactCandidate): Promise<RecontactMessage> {
  writingTo.value = leadId;
  try {
    return await api.post<RecontactMessage>('/modules/refusals/recontact/write', {
      reasonId,
      themeId,
    });
  } finally {
    writingTo.value = null;
  }
}

/* ---- La page -------------------------------------------------------------------------------------------------------------- */
function addressOf({ period, activity, city, themeId }: RefusalFilters): string {
  const params = new URLSearchParams({ period });
  if (activity) params.set('activity', activity);
  if (city) params.set('city', city);
  if (themeId) params.set('themeId', String(themeId));
  return `/modules/refusals?${params.toString()}`;
}

export function useRefusals(filters: () => RefusalFilters) {
  const overview = ref<RefusalsOverview | null>(null);
  const error = ref('');
  const busy = ref(false);

  /** Refus que l'IA n'a pas fini de ranger */
  const queued = computed(() => {
    const { pending, running } = overview.value?.queue ?? { pending: 0, running: 0 };
    return pending + running;
  });

  /** Numéro de la dernière lecture : une plus ancienne qui arrive après est ignorée */
  let latest = 0;
  let timer = 0;
  let left = false;
  const address = computed(() => addressOf(filters()));
  async function load(): Promise<void> {
    window.clearTimeout(timer);
    // Un geste peut finir après le départ : plus rien à relire
    if (left) return;
    const current = ++latest;
    const tooLate = () => left || current !== latest;
    try {
      const fresh = await api.get<RefusalsOverview>(address.value);
      if (tooLate()) return;
      overview.value = fresh;
      error.value = '';
    } catch (e) {
      if (tooLate()) return;
      error.value = errorMessage(e);
    }
    if (queued.value) timer = window.setTimeout(() => void load(), POLL_MS);
  }
  watch(address, load, { immediate: true });
  // L'IA a fini d'écrire, même si on l'a demandé avant de quitter la page
  watch([writingSynthesis, writingTo], ([synthesis, leadId]) => {
    if (!synthesis && leadId === null) void load();
  });
  onUnmounted(() => {
    left = true;
    window.clearTimeout(timer);
  });

  /** Fait le geste, relit la page et le dit */
  async function run(action: () => Promise<unknown>, done?: string): Promise<boolean> {
    busy.value = true;
    try {
      await action();
      await load();
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorMessage(e), 'danger');
      return false;
    } finally {
      busy.value = false;
    }
  }

  return { overview, error, busy, queued, load, run };
}
