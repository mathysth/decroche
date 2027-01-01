<script setup lang="ts">
/** When? Four dates said as on the phone, or a precise date. Never a weekend by default. */
import { computed, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import { todayAt } from './dates-in-text';
import { slots } from './words';

const props = defineProps<{
  /** Value of a `datetime-local` field */
  modelValue: string;
  label: string;
  /** Also offers today (an e-mail to send during the day) */
  today?: boolean;
  /** The typed date only counts once confirmed: the gesture is saved right away */
  confirm?: boolean;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const choices = computed(() => [
  ...(props.today ? [{ label: tr('Aujourd’hui'), at: todayAt(18) }] : []),
  ...slots(),
]);
const typed = ref(props.modelValue);
watch(
  () => props.modelValue,
  (value) => (typed.value = value),
);
function onInput(value: string): void {
  typed.value = value;
  if (!props.confirm) emit('update:modelValue', value);
}
function validate(): void {
  if (typed.value) emit('update:modelValue', typed.value);
}
</script>

<template>
  <div class="chips when" role="group" :aria-label="label">
    <button
      v-for="slot in choices"
      :key="slot.label"
      type="button"
      class="chip sm"
      :aria-pressed="!confirm && modelValue === slot.at"
      @click="emit('update:modelValue', slot.at)"
    >
      {{ slot.label }}
    </button>
    <input
      type="datetime-local"
      :value="typed"
      :aria-label="tr('Autre date')"
      @input="onInput(($event.target as HTMLInputElement).value)"
      @keydown.enter.prevent="confirm && validate()"
    />
    <button
      v-if="confirm && typed && typed !== modelValue"
      type="button"
      class="btn primary sm"
      @click="validate"
    >
      {{ tr('Choisir') }}
    </button>
  </div>
</template>

<style scoped>
.when {
  align-items: center;
}

input {
  width: 196px;
  height: 33px;
  padding: 0 12px;
  border-radius: 17px;
  font-size: var(--fs-14);
}

@media (max-width: 860px) {
  .chip {
    min-height: 40px;
  }

  input {
    flex: 1 1 180px;
    width: auto;
    height: 40px;
  }
}
</style>
