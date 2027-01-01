<script setup>
/**
 * “Have we called enough, and is it working?”: one sentence, the calls per day, then per person. An administrator
 * sees the whole team, a salesperson their own calls.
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
    interested: counts.byOutcome.interested,
    others: counts.total - counts.byOutcome.interested,
  })),
);

const people = computed(() => byPerson(shown.value));
/** A column or a row per person only makes sense with several people */
const team = computed(() => (people.value.length > 1 ? people.value : []));
const personRows = computed(() => [
  ...people.value.map((person) => ({
    ...person,
    label: nameOf(person),
    to: `person/${person.key}${queryOf(period.value)}`,
  })),
  ...(team.value.length
    ? [{ key: 'total', label: t('Everyone'), counts: totals.value, total: true }]
    : []),
]);
const dayRows = computed(() =>
  days.value
    .filter(({ counts }) => counts.total)
    .map((row) => ({ ...row, key: row.day, label: date(row.day, 'weekdayShort') })),
);
</script>

<template>
  <Page :title="totals.total ? headline(period, totals) : t('Past calls')" :text="text">
    <Segmented v-model="period" :options="PERIOD_OPTIONS" :label="t('Period')" />

    <p v-if="error" class="notice danger" role="alert">
      <span class="grow">{{ error }}</span>
      <button type="button" class="link" @click="reload">{{ t('Try again') }}</button>
    </p>
    <Spinner v-else-if="!calls" />
    <Empty
      v-else-if="!totals.total"
      :title="period === 'today' ? t('No calls today') : t('No calls in this period')"
      :text="t('Say how each call went in the client’s conversation, and it counts here.')"
    >
      <button type="button" class="btn primary" @click="core.ui.go({ to: '/clients' })">
        {{ t('See who to call') }}
      </button>
    </Empty>
    <div v-else>
      <Chart
        v-if="bars.length > 1"
        :rows="bars"
        x="day"
        :series="[
          { key: 'interested', label: t('Interested') },
          { key: 'others', label: t('Other calls') },
        ]"
        stacked
        :height="250"
      />
      <h2 class="section-title">{{ team.length ? t('By person') : t('How they went') }}</h2>
      <CountsTable :heading="t('Who')" :rows="personRows" rate />
      <Fold v-if="dayRows.length > 1" :title="t('Day by day')">
        <CountsTable :heading="t('Day')" :rows="dayRows" :people="team" />
      </Fold>
      <p class="muted small note">
        {{ t('A call you undid doesn’t count. Days follow Paris time.') }}
      </p>
    </div>
  </Page>
</template>

<style scoped>
.note {
  margin-top: var(--s6);
}
</style>
