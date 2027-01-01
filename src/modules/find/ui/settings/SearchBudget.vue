<script setup lang="ts">
/** What a search can cost, unless decided otherwise for it */
import { InputCell } from '../../../../sdk/components';
import { amountText, currencySymbol, tr, usdOf, type BudgetSlotProps } from '../../../../sdk/ui';

defineProps<BudgetSlotProps>();
</script>

<template>
  <InputCell
    :label="tr('Budget d’une recherche')"
    :hint="tr('Tu peux en choisir un autre pour chaque recherche.')"
    :unit="currencySymbol"
    inputmode="decimal"
    :value="amountText(values.discoveryMaxUsdPerSearch)"
    :save="(text) => save({ discoveryMaxUsdPerSearch: usdOf(text, 0.1, 1_000) })"
  />
</template>
