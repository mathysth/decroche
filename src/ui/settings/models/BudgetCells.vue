<script setup lang="ts">
/**
 * Where the month's spending stands, then what limits it. Everything is stored in dollars; you type in the displayed
 * currency.
 */
import { computed } from 'vue';

import type { DisplayCurrency } from '../../../shared/money';
import type { AppSettings, AppSummary, SettingsResponse } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import LevelMeter from '../../components/LevelMeter.vue';
import UiSegmented from '../../components/ui/UiSegmented.vue';
import { formatMoney } from '../../format';
import { currencySymbol } from '../../money';
import { slotComponents } from '../../modules/registry';
import { amountText, usdOf } from '../shared/amounts';
import InputCell from '../shared/InputCell.vue';
import { monthName } from './spending';

const props = defineProps<{
  settings: SettingsResponse;
  budget: AppSummary['budget'];
  save: (fields: Partial<AppSettings>) => Promise<void>;
}>();
const emit = defineEmits<{ currency: [currency: DisplayCurrency] }>();

const CURRENCIES: { value: DisplayCurrency; label: string }[] = [
  { value: 'USD', label: tr('Dollar') },
  { value: 'EUR', label: tr('Euro') },
];

const values = computed(() => props.settings.values);
const used = computed(() => {
  const { spentUsd, budgetUsd } = props.budget;
  return budgetUsd > 0 ? spentUsd / budgetUsd : Number(spentUsd > 0);
});
</script>

<template>
  <div class="cells">
    <div class="cell spent">
      <div class="label">
        {{ tr('Dépensé en {month}', { month: monthName(budget.month) }) }}
        <small v-if="budget.exhausted" class="over">{{
          tr(
            'Le budget est atteint : l’IA s’arrête jusqu’au mois prochain. Augmente-le pour continuer.',
          )
        }}</small>
        <small v-else>{{
          tr('Il reste {amount}', { amount: formatMoney(budget.remainingUsd) })
        }}</small>
      </div>
      <strong class="num">{{ formatMoney(budget.spentUsd) }}</strong>
      <LevelMeter
        class="meter"
        mode="budget"
        :value="used"
        :label="tr('Part du budget du mois déjà dépensée')"
      />
    </div>
    <InputCell
      :label="tr('Budget du mois')"
      :hint="tr('Une fois dépensé, l’IA s’arrête jusqu’au mois suivant.')"
      :unit="currencySymbol"
      inputmode="decimal"
      :value="amountText(values.monthlyBudgetUsd)"
      :save="(text) => save({ monthlyBudgetUsd: usdOf(text, 0, 100_000) })"
    />
    <component
      :is="view"
      v-for="{ id, view } in slotComponents('budget-cells')"
      :key="id"
      :values="values"
      :save="save"
    />
    <div class="cell">
      <div class="label">
        {{ tr('Monnaie') }}
        <small>{{ tr('L’IA se paie en dollars.') }}</small>
      </div>
      <UiSegmented
        :model-value="values.displayCurrency"
        :options="CURRENCIES"
        :label="tr('Monnaie')"
        @update:model-value="emit('currency', $event)"
      />
    </div>
  </div>
</template>

<style scoped>
.spent {
  flex-wrap: wrap;
  padding-block: var(--s4) var(--s5);
}

.spent strong {
  font-size: var(--fs-20);
}

.spent .meter {
  width: 100%;
}

.label .over {
  color: var(--danger);
}
</style>
