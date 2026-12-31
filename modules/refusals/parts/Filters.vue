<script setup>
/** Quels refus on regarde. Tout le reste de la page en dépend. */
import { computed } from 'vue';
import { t } from 'decroche';

const props = defineProps({
  filters: Object,
  cities: Array,
  kinds: Array,
  /** Pour ne regarder qu'une raison */
  reasons: Array,
});
const emit = defineEmits(['change']);
const change = (patch) => emit('change', { ...props.filters, ...patch });

const PERIODS = [
  { value: '30d', label: t('30 jours') },
  { value: '90d', label: t('90 jours') },
  { value: 'all', label: t('Tout') },
];
/** Vide : pas de filtre */
const kindOptions = computed(() => [
  { value: '', label: t('Tous les clients') },
  ...props.kinds.map(({ key, label }) => ({ value: key, label })),
]);
const cityOptions = computed(() => [
  { value: '', label: t('Toutes les villes') },
  ...props.cities.map((city) => ({ value: city, label: city })),
]);
const reasonOptions = computed(() => [
  { value: 0, label: t('Toutes les raisons') },
  ...props.reasons.map(({ id, name }) => ({ value: id, label: name })),
]);
</script>

<template>
  <div class="row" role="group" :aria-label="t('Filtres')">
    <Segmented
      :model-value="filters.period"
      :options="PERIODS"
      :label="t('Période')"
      @update:model-value="change({ period: $event })"
    />
    <Select
      v-if="kinds.length > 1 || filters.activity"
      :model-value="filters.activity ?? ''"
      :options="kindOptions"
      variant="pill"
      :aria-label="t('Type de client')"
      @update:model-value="change({ activity: $event || null })"
    />
    <Select
      v-if="cities.length > 1 || filters.city"
      :model-value="filters.city ?? ''"
      :options="cityOptions"
      variant="pill"
      :aria-label="t('Ville')"
      @update:model-value="change({ city: $event || null })"
    />
    <Select
      v-if="reasons"
      :model-value="filters.reasonId ?? 0"
      :options="reasonOptions"
      variant="pill"
      :aria-label="t('Raison du refus')"
      @update:model-value="change({ reasonId: $event || null })"
    />
  </div>
</template>
