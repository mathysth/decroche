<script setup lang="ts">
/** Une icône parmi celles proposées. Flèches pour se déplacer, Tab pour sortir. */
import { computed, ref } from 'vue';

import Icon, { type IconName } from '../../components/Icon.vue';
import { ICON_CHOICES } from './icons';

const props = defineProps<{ label: string }>();
const model = defineModel<IconName>({ required: true });

const root = ref<HTMLElement | null>(null);
/** Celle d'un module peut ne pas être dans la liste : elle vient devant */
const first = model.value;
const choices = computed(() =>
  ICON_CHOICES.some(({ name }) => name === first)
    ? ICON_CHOICES
    : [{ name: first, label: props.label }, ...ICON_CHOICES],
);

function onKey(event: KeyboardEvent): void {
  const buttons = [...root.value!.querySelectorAll<HTMLElement>('button')];
  // Une rangée plus bas : autant de boutons que sur la première ligne
  const row = buttons.filter((button) => button.offsetTop === buttons[0]!.offsetTop).length;
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -row, ArrowDown: row }[event.key];
  if (!by) return;
  event.preventDefault();
  const at = choices.value.findIndex(({ name }) => name === model.value) + by;
  const next = choices.value[at];
  if (!next) return;
  model.value = next.name;
  buttons[at]!.focus();
}
</script>

<template>
  <div class="field">
    <span class="label">{{ label }}</span>
    <div ref="root" class="icons" role="radiogroup" :aria-label="label" @keydown="onKey">
      <button
        v-for="choice in choices"
        :key="choice.name"
        type="button"
        role="radio"
        :aria-checked="choice.name === model"
        :tabindex="choice.name === model ? 0 : -1"
        :aria-label="choice.label"
        :title="choice.label"
        @click="model = choice.name"
      >
        <Icon :name="choice.name" :size="20" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(42px, 1fr));
  gap: 4px;
}

button {
  display: grid;
  place-items: center;
  height: 42px;
  padding: 0;
  border: 0;
  border-radius: 11px;
  background: none;
  color: var(--text-2);
  cursor: pointer;
  transition: background-color var(--t-fast) var(--ease);
}

button:hover {
  background: var(--btn-bg);
}

button[aria-checked='true'] {
  background: var(--primary);
  color: var(--on-primary);
}

@media (max-width: 860px) {
  button {
    height: 44px;
  }
}
</style>
