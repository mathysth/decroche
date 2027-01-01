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
        {{ tr('Spent in {month}', { month: monthName(budget.month) }) }}
        <small v-if="budget.exhausted" class="over">{{
          tr('The budget is used up: the AI stops until next month. Raise it to carry on.')
        }}</small>
        <small v-else>{{
          tr('{amount} left', { amount: formatMoney(budget.remainingUsd) })
        }}</small>
      </div>
      <strong class="num">{{ formatMoney(budget.spentUsd) }}</strong>
      <LevelMeter
        class="meter"
        mode="budget"
        :value="used"
        :label="tr('Share of the month’s budget already spent')"
      />
    </div>
    <InputCell
      :label="tr('Monthly budget')"
      :hint="tr('Once it’s spent, the AI stops until the next month.')"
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
        {{ tr('Currency') }}
        <small>{{ tr('The AI is paid for in dollars.') }}</small>
      </div>
      <UiSegmented
        :model-value="values.displayCurrency"
        :options="CURRENCIES"
        :label="tr('Currency')"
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
