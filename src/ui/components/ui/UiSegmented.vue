<script setup lang="ts" generic="T extends string">
/**
 * Contrôle segmenté en pilule (.seg) : deux à quatre choix exclusifs toujours visibles (Tableau /
 * Colonnes, une durée). `role="radiogroup"`, flèches gauche et droite.
 */
import { computed, ref } from 'vue';

import Icon, { type IconName } from '../Icon.vue';

const props = defineProps<{
  modelValue: T;
  options: { value: T; label: string; icon?: IconName; count?: number | null }[];
  label: string;
  size?: 'sm' | 'md';
  /** Les icônes seules ; le libellé se lit au survol et à voix haute */
  iconOnly?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();
const root = ref<HTMLElement | null>(null);

/** Celui que Tab atteint : le choix en cours, ou le premier tant que rien n'est choisi */
const reached = computed(() =>
  Math.max(
    0,
    props.options.findIndex(({ value }) => value === props.modelValue),
  ),
);

function onKey(event: KeyboardEvent): void {
  const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!delta) return;
  event.preventDefault();
  const index = props.options.findIndex((option) => option.value === props.modelValue);
  const nextIndex = (index + delta + props.options.length) % props.options.length;
  const next = props.options[nextIndex];
  if (!next) return;
  emit('update:modelValue', next.value);
  root.value?.querySelectorAll<HTMLElement>('[role="radio"]')[nextIndex]?.focus();
}
</script>

<template>
  <div
    ref="root"
    class="segmented"
    :class="size"
    role="radiogroup"
    :aria-label="label"
    @keydown="onKey"
  >
    <button
      v-for="(option, index) in options"
      :key="option.value"
      type="button"
      role="radio"
      :aria-checked="option.value === modelValue"
      :tabindex="index === reached ? 0 : -1"
      :class="{ active: option.value === modelValue }"
      :aria-label="iconOnly ? option.label : undefined"
      :title="iconOnly ? option.label : undefined"
      @click="emit('update:modelValue', option.value)"
    >
      <Icon v-if="option.icon" :name="option.icon" :size="iconOnly ? 17 : 14" /><template
        v-if="!iconOnly"
        >{{ option.label }}</template
      ><span v-if="option.count !== undefined && option.count !== null" class="count num">{{
        option.count
      }}</span>
    </button>
  </div>
</template>

<style scoped>
@media (min-width: 861px) {
  .segmented.sm button {
    height: 28px;
    padding: 0 12px;
  }
}
</style>
