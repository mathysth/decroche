<script setup lang="ts">
/** Quand ? Quatre dates dites comme au téléphone, ou une date précise. Jamais un week-end par défaut. */
import { computed, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import { todayAt } from './dates-in-text';
import { slots } from './words';

const props = defineProps<{
  /** Valeur d'un champ `datetime-local` */
  modelValue: string;
  label: string;
  /** Propose aussi aujourd'hui (un e-mail à envoyer dans la journée) */
  today?: boolean;
  /** La date tapée ne compte qu'une fois validée : le geste s'enregistre aussitôt */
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
