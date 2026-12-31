<script setup lang="ts">
/** Ce qu'on règle une fois, puis qu'on oublie : le taux du dollar, et les limites des modules */
import { parseAmount } from '../../../shared/money';
import type { AppSettings } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { computed } from 'vue';

import Fold from '../../components/Fold.vue';
import { slotComponents } from '../../modules/registry';
import InputCell from '../shared/InputCell.vue';

const props = defineProps<{
  values: AppSettings;
  save: (fields: Partial<AppSettings>) => Promise<void>;
}>();

const extras = computed(() => slotComponents('budget-more'));

async function saveRate(text: string): Promise<void> {
  const usdToEur = parseAmount(text);
  if (usdToEur === null || usdToEur < 0.1 || usdToEur > 10)
    throw new Error(tr('Écris un taux, par exemple 0,92.'));
  await props.save({ usdToEur });
}
</script>

<template>
  <Fold v-if="extras.length || values.displayCurrency === 'EUR'" :title="tr('Plus de réglages')">
    <div class="cells">
      <InputCell
        v-if="values.displayCurrency === 'EUR'"
        :label="tr('Un dollar vaut')"
        unit="€"
        inputmode="decimal"
        :value="String(values.usdToEur).replace('.', ',')"
        :save="saveRate"
      />
      <component
        :is="view"
        v-for="{ id, view } in extras"
        :key="id"
        :values="values"
        :save="save"
      />
    </div>
  </Fold>
</template>
