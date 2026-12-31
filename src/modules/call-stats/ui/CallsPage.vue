<script setup lang="ts">
/**
 * « Est-ce qu'on a assez appelé, et est-ce que ça marche ? » : une phrase, les appels par jour, puis par
 * personne. L'administrateur voit toute l'équipe, un commercial ses appels.
 */
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { EmptyState, Fold, SectionPage, UiSegmented } from '../../../sdk/components';
import { api, errorMessage, formatDay, plural, tr, trServer } from '../../../sdk/ui';

import {
  STATS_PERIOD_LABELS,
  STATS_PERIODS,
  type CallStats,
  type CallStatsDay,
} from '../shared/stats';
import { beforeText, chartDays, headline } from './calls';
import CallsChart from './CallsChart.vue';
import CountsTable, { type CountsRow } from './CountsTable.vue';

const route = useRoute();
const router = useRouter();

const PERIODS = STATS_PERIODS.map((value) => ({ value, label: STATS_PERIOD_LABELS[value] }));
const period = computed(() => STATS_PERIODS.find((known) => known === route.query.period) ?? '7d');

const stats = ref<CallStats | null>(null);
const error = ref('');
/** Numéro de la dernière lecture : si on change deux fois de période, la plus lente ne l'emporte pas */
let latest = 0;
const loading = ref(false);
async function load(): Promise<void> {
  const current = ++latest;
  loading.value = true;
  error.value = '';
  try {
    const fresh = await api.get<CallStats>(`/modules/call-stats?period=${period.value}`);
    if (current === latest) stats.value = fresh;
  } catch (e) {
    if (current === latest) error.value = errorMessage(e);
  } finally {
    if (current === latest) loading.value = false;
  }
}
watch(period, load, { immediate: true });

/** Tous les jours, pour comparer à la période d'avant : sans eux, la phrase s'arrête plus tôt */
const history = ref<CallStatsDay[]>([]);
onMounted(async () => {
  try {
    history.value = (await api.get<CallStats>('/modules/call-stats?period=all')).days;
  } catch {
    // La lecture de la période affiche déjà l'erreur
  }
});

const text = computed(() => {
  if (!stats.value?.totals.total) return undefined;
  const { totals, period: shown } = stats.value;
  const clients = plural(totals.leads, 'client différent', 'clients différents');
  return `${clients}. ${beforeText(history.value, shown)}`;
});

const days = computed(() => chartDays(stats.value?.days ?? []));
const people = computed(() => stats.value?.people ?? []);
/** Une colonne ou une ligne par personne n'a de sens qu'à plusieurs */
const team = computed(() => (people.value.length > 1 ? people.value : []));

const personRows = computed<CountsRow[]>(() => [
  ...people.value.map(({ key, name, counts }) => ({
    key,
    label: trServer(name),
    counts,
    to: `/sales/calls/${key}${period.value === '7d' ? '' : `?period=${period.value}`}`,
  })),
  ...(stats.value && team.value.length
    ? [{ key: 'total', label: tr('Tout le monde'), counts: stats.value.totals, total: true }]
    : []),
]);
const dayRows = computed<CountsRow[]>(() =>
  (stats.value?.days ?? [])
    .filter(({ counts }) => counts.total)
    .map(({ day, counts, byPerson }) => ({ key: day, label: formatDay(day), counts, byPerson })),
);
</script>

<template>
  <SectionPage :title="tr('Appels passés')" :text="text" wide>
    <template v-if="stats?.totals.total" #title
      ><h1>{{ headline(stats) }}</h1></template
    >
    <UiSegmented
      :model-value="period"
      :options="PERIODS"
      :label="tr('Période')"
      class="period"
      @update:model-value="router.replace({ query: $event === '7d' ? {} : { period: $event } })"
    />

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="load">{{ tr('Réessayer') }}</button>
    </p>
    <span v-if="!stats && !error" class="skeleton" aria-busy="true"></span>
    <EmptyState
      v-else-if="stats && !stats.totals.total"
      :title="
        stats.period === 'today'
          ? tr('Aucun appel aujourd’hui')
          : tr('Aucun appel sur cette période')
      "
      :text="
        tr(
          'Dis comment s’est passé chaque appel dans la conversation du client : il se compte ici.',
        )
      "
    >
      <RouterLink to="/clients" class="btn primary">{{ tr('Voir qui appeler') }}</RouterLink>
    </EmptyState>
    <div v-else-if="stats" :class="{ stale: loading }" :aria-busy="loading">
      <CallsChart v-if="days.length > 1" :days="days" :people="team" />

      <h2 class="section-title">
        {{ team.length ? tr('Par personne') : tr('Ce que ça a donné') }}
      </h2>
      <CountsTable :heading="tr('Qui')" :rows="personRows" rate />

      <Fold v-if="days.length > 1" :title="tr('Jour par jour')">
        <CountsTable :heading="tr('Jour')" :rows="dayRows" :people="team" />
      </Fold>
      <p class="muted small note">
        {{ tr('Un appel annulé ne compte pas. Les jours sont ceux de Paris.') }}
      </p>
    </div>
  </SectionPage>
</template>

<style scoped>
.period {
  margin-bottom: var(--s6);
}

.skeleton {
  height: 300px;
  border-radius: var(--r-lg);
}

.stale {
  opacity: 0.6;
  transition: opacity var(--t-fast) var(--ease);
}

.note {
  margin-top: var(--s6);
}
</style>
