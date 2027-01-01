<script setup lang="ts">
/** The score from which a found place is retained */
import { InputCell } from '../../../../sdk/components';
import { tr, wholeNumber, type BudgetSlotProps } from '../../../../sdk/ui';

defineProps<BudgetSlotProps>();
</script>

<template>
  <InputCell
    :label="tr('Note minimum d’un lieu')"
    :hint="tr('L’IA note chaque lieu trouvé sur 100. En dessous, il reste à vérifier.')"
    :value="String(values.qualificationThreshold)"
    :save="(text) => save({ qualificationThreshold: wholeNumber(text, 0, 100) })"
  />
</template>
