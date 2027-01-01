<script setup lang="ts">
/**
 * Small mark in front of what has been verified: tick, cross or question mark. The shape speaks as much as the color.
 */
import { Icon } from '../../../../sdk/components';
import { TONE_ICONS, type Tone } from './checks';

withDefaults(
  defineProps<{
    tone: Tone;
    /** Read out instead of the drawing: “Yes”, “Not sure” */
    label?: string;
    size?: number;
  }>(),
  { size: 17, label: undefined },
);
</script>

<template>
  <span class="tone" :class="tone" :title="label"
    ><Icon :name="TONE_ICONS[tone]" :size="size" /><span v-if="label" class="sr-only">{{
      label
    }}</span></span
  >
</template>

<style scoped>
.tone {
  display: inline-flex;
  flex: none;
  color: var(--muted);
}

.ok {
  color: var(--ok);
}

.warn {
  color: var(--warn);
}

.danger {
  color: var(--danger);
}
</style>
