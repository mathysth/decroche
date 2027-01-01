<script setup lang="ts">
/** The score from which a found place is retained */
import { InputCell } from '../../../../sdk/components';
import { tr, wholeNumber, type BudgetSlotProps } from '../../../../sdk/ui';

defineProps<BudgetSlotProps>();
</script>

<template>
  <InputCell
    :label="tr('Minimum score for a place')"
    :hint="tr('The AI scores each place it finds out of 100. Below this, it still needs checking.')"
    :value="String(values.qualificationThreshold)"
    :save="(text) => save({ qualificationThreshold: wholeNumber(text, 0, 100) })"
  />
</template>
