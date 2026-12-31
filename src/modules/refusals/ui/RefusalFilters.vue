<script setup lang="ts">
/** Quels refus on regarde. Tout le reste de la page en dépend. */
import { computed } from 'vue';

import { UiSegmented, UiSelect } from '../../../sdk/components';
import { allKindsLabel, kindPlural, leadKinds, tr } from '../../../sdk/ui';

import { REFUSAL_PERIOD_LABELS, REFUSAL_PERIODS, type RefusalFilters } from '../shared/refusals';
import type { Reason } from './reasons';

const props = defineProps<{
  filters: RefusalFilters;
  cities: readonly string[];
  /** Pour ne regarder qu'une raison */
  reasons?: readonly Reason[];
}>();
const emit = defineEmits<{ change: [filters: RefusalFilters] }>();
const change = (patch: Partial<RefusalFilters>) => emit('change', { ...props.filters, ...patch });

const PERIODS = REFUSAL_PERIODS.map((value) => ({ value, label: REFUSAL_PERIOD_LABELS[value] }));
/** Vide : pas de filtre */
const KINDS = computed(() => [
  { value: '', label: allKindsLabel() },
  ...leadKinds().map(({ id }) => ({ value: id, label: kindPlural(id) })),
]);
const cityOptions = computed(() => [
  { value: '', label: tr('Toutes les villes') },
  ...props.cities.map((city) => ({ value: city, label: city })),
]);
const reasonOptions = computed(() => [
  { value: 0, label: tr('Toutes les raisons') },
  ...(props.reasons ?? []).map(({ theme, label, count }) => ({ value: theme.id, label, count })),
]);
</script>

<template>
  <div class="row filters" role="group" :aria-label="tr('Filtres')">
    <UiSegmented
      :model-value="filters.period"
      :options="PERIODS"
      :label="tr('Période')"
      @update:model-value="change({ period: $event })"
    />
    <UiSelect
      v-if="KINDS.length > 2 || filters.activity"
      :model-value="filters.activity ?? ''"
      :options="KINDS"
      variant="pill"
      :aria-label="tr('Type de client')"
      @change="change({ activity: $event || null })"
    />
    <UiSelect
      v-if="cities.length > 1 || filters.city"
      :model-value="filters.city ?? ''"
      :options="cityOptions"
      variant="pill"
      :aria-label="tr('Ville')"
      @change="change({ city: $event || null })"
    />
    <UiSelect
      v-if="reasons"
      :model-value="filters.themeId ?? 0"
      :options="reasonOptions"
      variant="pill"
      :aria-label="tr('Raison du refus')"
      @change="change({ themeId: $event || null })"
    />
  </div>
</template>

<style scoped>
.filters {
  margin-bottom: var(--s6);
}
</style>
