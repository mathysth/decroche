<script setup>
/** How many calls and what came of them, one row per person or per day */
import { computed } from 'vue';
import { core, percent, t } from 'decroche';

import { nameOf } from '../calls.js';
import { OUTCOMES } from '../stats.js';

const props = defineProps({
  /** What the first column names */
  heading: String,
  /** { key, label, counts, byPerson?, total?, to?: the page with the detail of the row } */
  rows: Array,
  /** One column per person */
  people: { type: Array, default: () => [] },
  /** Share of calls that ended with interest */
  rate: Boolean,
});
const LABELS = {
  interesse: t('Interested'),
  rappeler: t('To call back'),
  pas_de_reponse: t('No answer'),
  pas_interesse: t('Not interested'),
  autre: t('Other'),
};
/** An empty column teaches nothing */
const outcomes = computed(() =>
  OUTCOMES.filter((key) => props.rows.some(({ counts }) => counts.byOutcome[key])),
);
const rateOf = ({ total, byOutcome }) => percent(Math.round((byOutcome.interesse / total) * 100));
</script>

<template>
  <div class="tbl-wrap">
    <table class="tbl sticky-first stack-sm">
      <thead>
        <tr>
          <th>{{ heading }}</th>
          <th class="right">{{ t('Calls') }}</th>
          <th v-for="person in people" :key="person.key" class="right">{{ nameOf(person) }}</th>
          <th class="right">{{ t('Clients') }}</th>
          <th v-for="key in outcomes" :key="key" class="right">{{ LABELS[key] }}</th>
          <th v-if="rate" class="right">{{ t('Share interested') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" :class="{ total: row.total }">
          <td class="cell-main">
            <button
              v-if="row.to"
              type="button"
              class="link"
              :title="t('See who was called')"
              @click="core.ui.go({ to: row.to })"
            >
              {{ row.label }}
            </button>
            <template v-else>{{ row.label }}</template>
          </td>
          <td class="right num" :data-label="t('Calls')">{{ row.counts.total }}</td>
          <td
            v-for="person in people"
            :key="person.key"
            class="right num"
            :data-label="nameOf(person)"
          >
            {{ row.byPerson?.[person.key] ?? 0 }}
          </td>
          <td class="right num" :data-label="t('Clients')">{{ row.counts.clients }}</td>
          <td v-for="key in outcomes" :key="key" class="right num" :data-label="LABELS[key]">
            {{ row.counts.byOutcome[key] }}
          </td>
          <td v-if="rate" class="right num" :data-label="t('Share interested')">
            {{ rateOf(row.counts) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.cell-main {
  font-weight: 550;
}

.total td {
  font-weight: 600;
}

@media (max-width: 860px) {
  .cell-main .link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}
</style>
