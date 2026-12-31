<script setup lang="ts">
/** Les nombres d'appels et ce qu'ils ont donné, une ligne par personne ou par jour. Se lit sans la couleur. */
import { computed } from 'vue';

import { CALL_OUTCOME_LABELS, tr, trServer } from '../../../sdk/ui';

import type { CallCounts, CallStatsPerson } from '../shared/stats';
import { OUTCOMES } from './calls';

export interface CountsRow {
  key: string;
  label: string;
  counts: CallCounts;
  /** Appels de chaque personne */
  byPerson?: Record<string, number>;
  total?: boolean;
  /** Page qui détaille la ligne */
  to?: string;
}

const props = defineProps<{
  /** Ce que nomme la première colonne */
  heading: string;
  rows: readonly CountsRow[];
  /** Une colonne par personne */
  people?: readonly CallStatsPerson[];
  /** Part des appels qui ont intéressé */
  rate?: boolean;
}>();

/** Une colonne vide n'apprend rien */
const outcomes = computed(() =>
  OUTCOMES.filter((key) => props.rows.some(({ counts }) => counts.byOutcome[key])),
);
const rateOf = ({ total, byOutcome }: CallCounts) =>
  tr('{share} %', { share: Math.round((byOutcome.interesse / total) * 100) });
</script>

<template>
  <div class="tbl-wrap">
    <table class="tbl sticky-first stack-sm">
      <thead>
        <tr>
          <th>{{ heading }}</th>
          <th class="right">{{ tr('Appels') }}</th>
          <th v-for="person in people" :key="person.key" class="right">
            {{ trServer(person.name) }}
          </th>
          <th class="right">{{ tr('Clients') }}</th>
          <th v-for="key in outcomes" :key="key" class="right">{{ CALL_OUTCOME_LABELS[key] }}</th>
          <th v-if="rate" class="right">{{ tr('Part d’intéressés') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" :class="{ total: row.total }">
          <td class="cell-main">
            <RouterLink
              v-if="row.to"
              :to="row.to"
              class="link"
              :title="tr('Voir qui a été appelé')"
              >{{ row.label }}</RouterLink
            >
            <template v-else>{{ row.label }}</template>
          </td>
          <td class="right num" :data-label="tr('Appels')">{{ row.counts.total }}</td>
          <td
            v-for="person in people"
            :key="person.key"
            class="right num"
            :data-label="trServer(person.name)"
          >
            {{ row.byPerson?.[person.key] ?? 0 }}
          </td>
          <td class="right num" :data-label="tr('Clients')">{{ row.counts.leads }}</td>
          <td
            v-for="key in outcomes"
            :key="key"
            class="right num"
            :data-label="CALL_OUTCOME_LABELS[key]"
          >
            {{ row.counts.byOutcome[key] }}
          </td>
          <td v-if="rate" class="right num" :data-label="tr('Part d’intéressés')">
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

@media (max-width: 860px) {
  .cell-main .link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}

.total td {
  font-weight: 600;
}
</style>
