<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{ columns?: number; min?: number; gap?: number }>(), {
  columns: 3,
  min: 260,
  gap: 20,
});
/** Autant de colonnes que la place en permet, jamais plus que demandé */
const template = computed(() => {
  const share = `(100% - ${(props.columns - 1) * props.gap}px) / ${props.columns}`;
  return `repeat(auto-fill, minmax(min(100%, max(${props.min}px, ${share})), 1fr))`;
});
</script>

<template>
  <div class="kit-grid" :style="{ gridTemplateColumns: template, gap: `${gap}px` }"><slot /></div>
</template>

<style scoped>
.kit-grid {
  display: grid;
}

.kit-grid > :slotted(*) {
  min-width: 0;
}

.kit-grid > :slotted(.wide) {
  grid-column: span 2;
}

.kit-grid > :slotted(.full) {
  grid-column: 1 / -1;
}

@media (max-width: 760px) {
  .kit-grid > :slotted(.wide) {
    grid-column: 1 / -1;
  }
}
</style>
