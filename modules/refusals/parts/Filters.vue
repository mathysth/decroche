<script setup>
/** Which refusals we look at. Everything else on the page depends on it. */
import { computed } from 'vue';
import { t } from 'decroche';

const props = defineProps({
  filters: Object,
  cities: Array,
  kinds: Array,
  /** To look at a single reason */
  reasons: Array,
});
const emit = defineEmits(['change']);
const change = (patch) => emit('change', { ...props.filters, ...patch });

const PERIODS = [
  { value: '30d', label: t('30 days') },
  { value: '90d', label: t('90 days') },
  { value: 'all', label: t('All time') },
];
/** Empty: no filter */
const kindOptions = computed(() => [
  { value: '', label: t('All clients') },
  ...props.kinds.map(({ key, label }) => ({ value: key, label })),
]);
const cityOptions = computed(() => [
  { value: '', label: t('All cities') },
  ...props.cities.map((city) => ({ value: city, label: city })),
]);
const reasonOptions = computed(() => [
  { value: 0, label: t('All reasons') },
  ...props.reasons.map(({ id, name }) => ({ value: id, label: name })),
]);
</script>

<template>
  <div class="row" role="group" :aria-label="t('Filters')">
    <Segmented
      :model-value="filters.period"
      :options="PERIODS"
      :label="t('Period')"
      @update:model-value="change({ period: $event })"
    />
    <Select
      v-if="kinds.length > 1 || filters.activity"
      :model-value="filters.activity ?? ''"
      :options="kindOptions"
      variant="pill"
      :aria-label="t('Type of client')"
      @update:model-value="change({ activity: $event || null })"
    />
    <Select
      v-if="cities.length > 1 || filters.city"
      :model-value="filters.city ?? ''"
      :options="cityOptions"
      variant="pill"
      :aria-label="t('City')"
      @update:model-value="change({ city: $event || null })"
    />
    <Select
      v-if="reasons"
      :model-value="filters.reasonId ?? 0"
      :options="reasonOptions"
      variant="pill"
      :aria-label="t('Reason for the refusal')"
      @update:model-value="change({ reasonId: $event || null })"
    />
  </div>
</template>
