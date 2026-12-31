<script setup lang="ts">
/** Jauge : une barre d'Encre sur Brume. Elle passe en Brique quand un budget est presque épuisé (`mode="budget"`). */
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 0 à 1 */
    value: number;
    mode?: 'budget' | 'neutral';
    label?: string;
  }>(),
  { mode: 'neutral', label: undefined },
);

const ratio = computed(() => Math.min(1, Math.max(0, props.value)));
</script>

<template>
  <span
    class="meter"
    role="meter"
    :aria-valuenow="Math.round(ratio * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-label="label"
  >
    <span
      :class="{ late: mode === 'budget' && ratio > 0.9 }"
      :style="{ width: `${ratio * 100}%` }"
    ></span>
  </span>
</template>

<style scoped>
.meter {
  display: block;
  flex: none;
  width: 64px;
  height: 6px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--line-strong);
}

.meter > span {
  display: block;
  height: 100%;
  border-radius: 3px;
  background: var(--primary);
  transition: width var(--t-slow) var(--ease);
}

.late {
  background: var(--danger) !important;
}
</style>
