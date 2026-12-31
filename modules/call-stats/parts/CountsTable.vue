<script setup>
/** Les nombres d'appels et ce qu'ils ont donné, une ligne par personne ou par jour */
import { computed } from 'vue';
import { core, percent, t } from 'decroche';

import { nameOf } from '../calls.js';
import { OUTCOMES } from '../stats.js';

const props = defineProps({
  /** Ce que nomme la première colonne */
  heading: String,
  /** { key, label, counts, byPerson?, total?, to? : la page qui détaille la ligne } */
  rows: Array,
  /** Une colonne par personne */
  people: { type: Array, default: () => [] },
  /** Part des appels qui ont intéressé */
  rate: Boolean,
});
const LABELS = {
  interesse: t('Intéressé'),
  rappeler: t('À rappeler'),
  pas_de_reponse: t('Pas de réponse'),
  pas_interesse: t('Pas intéressé'),
  autre: t('Autre'),
};
/** Une colonne vide n'apprend rien */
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
          <th class="right">{{ t('Appels') }}</th>
          <th v-for="person in people" :key="person.key" class="right">{{ nameOf(person) }}</th>
          <th class="right">{{ t('Clients') }}</th>
          <th v-for="key in outcomes" :key="key" class="right">{{ LABELS[key] }}</th>
          <th v-if="rate" class="right">{{ t('Part d’intéressés') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key" :class="{ total: row.total }">
          <td class="cell-main">
            <button
              v-if="row.to"
              type="button"
              class="link"
              :title="t('Voir qui a été appelé')"
              @click="core.ui.go({ to: row.to })"
            >
              {{ row.label }}
            </button>
            <template v-else>{{ row.label }}</template>
          </td>
          <td class="right num" :data-label="t('Appels')">{{ row.counts.total }}</td>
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
          <td v-if="rate" class="right num" :data-label="t('Part d’intéressés')">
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
