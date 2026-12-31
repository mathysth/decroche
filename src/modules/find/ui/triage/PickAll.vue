<script setup lang="ts">
/** « Tout sélectionner » : en tête du tableau, et à côté de la recherche sur téléphone, où le tableau n'a pas de tête */
import { UiCheckbox } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';
import type { Table } from './table';

const props = defineProps<{ table: Table; label?: string }>();
const { picked, pickable, allPicked, pickAll } = props.table;
</script>

<template>
  <UiCheckbox
    :model-value="allPicked"
    :indeterminate="picked.size > 0 && !allPicked"
    :disabled="!pickable.length"
    :label="label"
    :aria-label="tr('Tout sélectionner')"
    @update:model-value="pickAll"
  />
</template>
