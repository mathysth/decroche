<script setup lang="ts">
/** Petit repère devant ce qui a été vérifié : coche, croix ou question. La forme parle autant que la couleur. */
import { Icon } from '../../../../sdk/components';
import { TONE_ICONS, type Tone } from './checks';

withDefaults(
  defineProps<{
    tone: Tone;
    /** Lu à la place du dessin : « Oui », « Pas sûr » */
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
