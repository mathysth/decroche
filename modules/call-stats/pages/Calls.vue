<script setup>
/**
 * « Est-ce qu'on a assez appelé, et est-ce que ça marche ? » : une phrase, les appels par jour, puis par personne.
 * L'administrateur voit toute l'équipe, un commercial ses appels.
 */
import { computed } from 'vue';
import { core, date, t } from 'decroche';

import {
  beforeText,
  clientsText,
  headline,
  nameOf,
  parisToday,
  PERIOD_OPTIONS,
  queryOf,
  useCalls,
  usePeriod,
} from '../calls.js';
import CountsTable from '../parts/CountsTable.vue';
import { byDay, byPerson, chartDays, count, startOf, within } from '../stats.js';

const { calls, error, reload } = useCalls();
const period = usePeriod();

const shown = computed(() => within(calls.value ?? [], period.value, parisToday.value));
const totals = computed(() => count(shown.value));
const text = computed(() =>
  totals.value.total
    ? [
        `${clientsText(totals.value.clients)}.`,
        beforeText(calls.value, period.value, parisToday.value),
      ]
        .filter(Boolean)
        .join(' ')
    : undefined,
);
const days = computed(() =>
  byDay(shown.value, startOf(calls.value ?? [], period.value, parisToday.value), parisToday.value),
);
const bars = computed(() =>
  chartDays(days.value).map(({ day, counts }) => ({
    day: date(day, days.value.length <= 7 ? 'weekdayShort' : 'dayMonth'),
    interested: counts.byOutcome.interesse,
    others: counts.total - counts.byOutcome.interesse,
  })),
);

const people = computed(() => byPerson(shown.value));
/** Une colonne ou une ligne par personne n'a de sens qu'à plusieurs */
const team = computed(() => (people.value.length > 1 ? people.value : []));
const personRows = computed(() => [
  ...people.value.map((person) => ({
    ...person,
    label: nameOf(person),
    to: `person/${person.key}${queryOf(period.value)}`,
  })),
  ...(team.value.length
    ? [{ key: 'total', label: t('Tout le monde'), counts: totals.value, total: true }]
    : []),
]);
const dayRows = computed(() =>
  days.value
    .filter(({ counts }) => counts.total)
    .map((row) => ({ ...row, key: row.day, label: date(row.day, 'weekdayShort') })),
);
</script>

<template>
  <Page :title="totals.total ? headline(period, totals) : t('Appels passés')" :text="text">
    <Segmented v-model="period" :options="PERIOD_OPTIONS" :label="t('Période')" />

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Réessayer') }}</button>
    </p>
    <Spinner v-else-if="!calls" />
    <Empty
      v-else-if="!totals.total"
      :title="
        period === 'today' ? t('Aucun appel aujourd’hui') : t('Aucun appel sur cette période')
      "
      :text="
        t('Dis comment s’est passé chaque appel dans la conversation du client : il se compte ici.')
      "
    >
      <button type="button" class="btn primary" @click="core.ui.go({ to: '/clients' })">
        {{ t('Voir qui appeler') }}
      </button>
    </Empty>
    <div v-else>
      <Chart
        v-if="bars.length > 1"
        :rows="bars"
        x="day"
        :series="[
          { key: 'interested', label: t('Intéressé') },
          { key: 'others', label: t('Les autres appels') },
        ]"
        stacked
        :height="250"
      />
      <h2 class="section-title">{{ team.length ? t('Par personne') : t('Ce que ça a donné') }}</h2>
      <CountsTable :heading="t('Qui')" :rows="personRows" rate />
      <Fold v-if="dayRows.length > 1" :title="t('Jour par jour')">
        <CountsTable :heading="t('Jour')" :rows="dayRows" :people="team" />
      </Fold>
      <p class="muted small note">
        {{ t('Un appel annulé ne compte pas. Les jours sont ceux de Paris.') }}
      </p>
    </div>
  </Page>
</template>

<style scoped>
.note {
  margin-top: var(--s6);
}
</style>
