<script setup lang="ts" generic="T extends string | number">
/**
 * Choix unique parmi quelques options décrites : `role="radiogroup"`, flèches pour changer, Tab pour sortir.
 * `variant="cards"` : chaque option en carte (titre + explication), pour les choix qui méritent une phrase.
 */
import { computed, ref } from 'vue';

const props = defineProps<{
  modelValue: T;
  options: { value: T; label: string; hint?: string; disabled?: boolean }[];
  label?: string;
  variant?: 'list' | 'cards';
  disabled?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: T] }>();

const root = ref<HTMLElement | null>(null);

/** Celui que Tab atteint : le choix en cours, ou le premier possible tant que rien n'est choisi */
const reached = computed(
  () =>
    (
      props.options.find(({ value }) => value === props.modelValue) ??
      props.options.find(({ disabled }) => !disabled)
    )?.value,
);

function pick(value: T): void {
  if (!props.disabled) emit('update:modelValue', value);
}

function onKey(event: KeyboardEvent): void {
  const delta = ['ArrowDown', 'ArrowRight'].includes(event.key)
    ? 1
    : ['ArrowUp', 'ArrowLeft'].includes(event.key)
      ? -1
      : 0;
  if (!delta) return;
  event.preventDefault();
  const enabled = props.options.filter((option) => !option.disabled);
  const index = enabled.findIndex((option) => option.value === props.modelValue);
  const next = enabled[(index + delta + enabled.length) % enabled.length];
  if (!next) return;
  pick(next.value);
  const at = props.options.indexOf(next);
  root.value?.querySelectorAll<HTMLElement>('[role="radio"]')[at]?.focus();
}
</script>

<template>
  <div
    ref="root"
    class="ui-radios"
    :class="variant ?? 'list'"
    role="radiogroup"
    :aria-label="label"
    @keydown="onKey"
  >
    <button
      v-for="option in options"
      :key="String(option.value)"
      type="button"
      role="radio"
      class="option"
      :class="{ on: option.value === modelValue }"
      :aria-checked="option.value === modelValue"
      :tabindex="option.value === reached ? 0 : -1"
      :disabled="disabled || option.disabled"
      @click="pick(option.value)"
    >
      <span class="dot" aria-hidden="true"></span>
      <span class="text">
        <span class="label">{{ option.label }}</span>
        <span v-if="option.hint" class="hint">{{ option.hint }}</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.ui-radios {
  display: flex;
  flex-direction: column;
  gap: var(--s1);
}

.ui-radios.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--s2);
}

.option {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 7px 0;
  border: 0;
  background: none;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.cards .option {
  padding: 14px 16px;
  border-radius: 16px;
  background: var(--field-bg);
  transition: box-shadow var(--t-fast) var(--ease);
}

.cards .option.on {
  box-shadow: inset 0 0 0 2px var(--text);
}

.option:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.option:focus-visible {
  border-radius: 16px;
}

.dot {
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  background: var(--surface);
  box-shadow: inset 0 0 0 1.5px var(--line-control);
}

.option.on .dot {
  box-shadow: inset 0 0 0 6px var(--primary);
}

.text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.4;
}

.label {
  font-weight: 550;
}

.hint {
  color: var(--muted);
  font-size: var(--fs-14);
}
</style>
