/** Fiche d'un concurrent à l'écran : chaque geste renvoie la fiche à jour, relue toute seule tant que l'IA lit son site */
import { onMounted, onUnmounted, ref, watch } from 'vue';

import { api, confirmAction, errorMessage, toast, tr } from '../../../sdk/ui';

import { COMPETITOR_AI_FIELDS, type CompetitorDetail } from '../shared/competitors';
import { loadCompetitors } from './competitors';

const POLL_MS = 2500;

export function useCompetitor(id: number) {
  const competitor = ref<CompetitorDetail | null>(null);
  const error = ref('');
  const busy = ref(false);

  /** Fiches reçues après un geste : une relecture demandée avant l'un d'eux ramènerait l'ancien texte */
  let updates = 0;
  function update(detail: CompetitorDetail): void {
    updates += 1;
    competitor.value = detail;
    void loadCompetitors().catch(() => undefined);
  }

  async function load(): Promise<void> {
    error.value = '';
    try {
      competitor.value = await api.get<CompetitorDetail>(`/modules/competitors/${id}`);
    } catch (e) {
      error.value = errorMessage(e);
    }
  }
  onMounted(load);

  async function run(action: () => Promise<CompetitorDetail>, done?: string): Promise<boolean> {
    busy.value = true;
    try {
      update(await action());
      if (done) toast(done);
      return true;
    } catch (e) {
      toast(errorMessage(e), 'danger');
      return false;
    } finally {
      busy.value = false;
    }
  }

  /* ---- Lecture de son site ----------------------------------------------------------------------------------------- */
  /** Seuls les prix ont été demandés d'ici : l'attente et la fin ne se disent pas pareil */
  const pricesOnly = ref(false);

  /** L'IA réécrit toute la fiche, sauf les notes */
  async function read(): Promise<void> {
    if (
      COMPETITOR_AI_FIELDS.some((field) => competitor.value?.[field]?.trim()) &&
      !(await confirmAction({
        title: tr('Relire son site ?'),
        message: tr(
          'Sa fiche sera réécrite, même ce que tu as corrigé. Tes notes ne changent pas.',
        ),
        confirmLabel: tr('Relire son site'),
      }))
    )
      return;
    pricesOnly.value = false;
    await run(() => api.post<CompetitorDetail>(`/modules/competitors/${id}/analyze`, {}));
  }
  async function readPrices(): Promise<void> {
    pricesOnly.value = true;
    await run(() => api.post<CompetitorDetail>(`/modules/competitors/${id}/prices/read`, {}));
  }
  const readAgain = () => (pricesOnly.value ? readPrices() : read());

  function announce({ analysis, prices }: CompetitorDetail): void {
    // Un échec s'affiche sur la page
    if (analysis.error) return;
    const count = prices.filter((price) => price.sourceUrl).length;
    if (!pricesOnly.value) toast(tr('C’est lu, sa fiche est à jour'));
    else if (count > 1) toast(tr('{count} prix trouvés sur son site', { count }));
    else if (count) toast(tr('Un prix trouvé sur son site'));
    else toast(tr('Son site n’affiche aucun prix'), 'info');
  }

  let timer = 0;
  let left = false;
  async function poll(): Promise<void> {
    const before = updates;
    try {
      const detail = await api.get<CompetitorDetail>(`/modules/competitors/${id}`);
      if (left) return;
      if (busy.value || updates !== before) return schedule();
      if (detail.analysis.running) competitor.value = detail;
      else {
        update(detail);
        announce(detail);
      }
    } catch {
      // Coupure passagère : on réessaie au prochain tour
    }
    schedule();
  }
  function schedule(): void {
    window.clearTimeout(timer);
    if (!left && competitor.value?.analysis.running)
      timer = window.setTimeout(() => void poll(), POLL_MS);
  }
  watch(() => competitor.value?.analysis.running, schedule);
  onUnmounted(() => {
    left = true;
    window.clearTimeout(timer);
  });

  return { competitor, error, busy, pricesOnly, load, update, run, read, readPrices, readAgain };
}
