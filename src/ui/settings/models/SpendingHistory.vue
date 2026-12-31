<script setup lang="ts">
/** Mois par mois : une barre pour comparer, et ce que chaque fournisseur a fait pour ce prix */
import { computed } from 'vue';

import type { ProviderUsageMonth } from '../../../shared/types';
import { tr, withColon } from '../../../shared/i18n';
import LevelMeter from '../../components/LevelMeter.vue';
import { capitalize, formatMoney, plural } from '../../format';
import { providerName } from '../../providers';
import Fold from '../../components/Fold.vue';
import { byMonth, monthName } from './spending';

const props = defineProps<{ usage: ProviderUsageMonth[] }>();
const months = computed(() => byMonth(props.usage));

function detail({ provider, costUsd, calls, webSearches }: ProviderUsageMonth): string {
  const facts = tr('{cost}, {calls}', {
    cost: formatMoney(costUsd),
    calls: plural(calls, 'appel'),
  });
  const searches = webSearches ? `, ${plural(webSearches, 'recherche web', 'recherches web')}` : '';
  return `${withColon(providerName(provider))} ${facts}${searches}`;
}
</script>

<template>
  <Fold :title="tr('Mois par mois')">
    <p class="muted">{{ tr('Estimé d’après les prix publics des fournisseurs.') }}</p>
    <ul class="cells">
      <li v-for="month in months" :key="month.month" class="cell">
        <div class="label">
          {{ capitalize(monthName(month.month, { withYear: true })) }}
          <small v-for="row in month.providers" :key="row.provider">{{ detail(row) }}</small>
        </div>
        <span class="num">{{ formatMoney(month.costUsd) }}</span>
        <LevelMeter
          class="meter"
          :value="month.share"
          :label="tr('Par rapport au mois le plus cher')"
        />
      </li>
    </ul>
  </Fold>
</template>

<style scoped>
.muted {
  margin-bottom: var(--s3);
}

.cell {
  flex-wrap: wrap;
  padding-block: var(--s4);
}

.cell .meter {
  width: 100%;
}
</style>
