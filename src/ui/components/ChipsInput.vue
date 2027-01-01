<script setup lang="ts">
/**
 * List of short values edited as chips: Enter or comma adds what was typed, × removes a value, Backspace on an empty
 * field removes the last one. Replaces the “one value per line” text areas.
 */
import { computed, nextTick, ref } from 'vue';

import { tr } from '../../shared/i18n';
import Icon from './Icon.vue';

const model = defineModel<string[]>({ required: true });
const props = defineProps<{ label: string; placeholder?: string; max?: number }>();

const box = ref<HTMLElement | null>(null);
const draft = ref('');
const full = computed(() => !!props.max && model.value.length >= props.max);

function add(): void {
  const typed = draft.value.split(',').flatMap((value) => value.trim() || []);
  const fresh = [...new Set(typed)].filter((value) => !model.value.includes(value));
  const room = props.max ? props.max - model.value.length : fresh.length;
  // Whatever exceeds the limit stays in the field: nothing disappears without being seen
  draft.value = fresh.slice(room).join(', ');
  if (fresh.length && room > 0) model.value = [...model.value, ...fresh.slice(0, room)];
}

async function remove(index: number): Promise<void> {
  model.value = model.value.filter((_, i) => i !== index);
  // The cross disappeared with its value: focus moves to the next one, or to the field if none is left
  await nextTick();
  const crosses = box.value?.querySelectorAll<HTMLElement>('.remove') ?? [];
  (crosses[Math.min(index, crosses.length - 1)] ?? box.value?.querySelector('input'))?.focus();
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter' || event.key === ',') {
    event.preventDefault();
    add();
    // Key held down to erase the typed text: we stop at the first value
  } else if (event.key === 'Backspace' && !event.repeat && !draft.value && model.value.length) {
    model.value = model.value.slice(0, -1);
  }
}
</script>

<template>
  <div ref="box" class="chips-input">
    <ul v-if="model.length" class="values" :aria-label="label">
      <li v-for="(value, index) in model" :key="value" class="value">
        <span>{{ value }}</span>
        <button
          type="button"
          class="remove"
          :aria-label="tr('Retirer {value}', { value })"
          @click="remove(index)"
        >
          <Icon name="x" :size="14" />
        </button>
      </li>
    </ul>
    <input
      v-if="!full || draft"
      v-model="draft"
      class="draft"
      :aria-label="label"
      :placeholder="placeholder ?? tr('Écris puis appuie sur Entrée')"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      @keydown="onKeydown"
      @blur="add"
    />
    <p v-if="full" class="full">
      {{ tr('{max} au plus : enlèves-en un pour en ajouter.', { max: max! }) }}
    </p>
  </div>
</template>

<style scoped>
.chips-input {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  min-height: var(--control-h);
  padding: 5px;
  border-radius: var(--r);
  background: var(--field-bg);
}

.chips-input:has(input:focus) {
  outline: 2px solid var(--text);
  outline-offset: -2px;
}

.values {
  display: contents;
  margin: 0;
  padding: 0;
  list-style: none;
}

.value {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
  min-height: 30px;
  padding: 0 3px 0 11px;
  border-radius: var(--r-sm);
  background: var(--raised);
  font-size: var(--fs-14);
  overflow-wrap: anywhere;
}

.remove {
  position: relative;
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--text-2);
  cursor: pointer;
}

.remove:hover {
  color: var(--text);
}

/* Boosted selector: wins over the global field style */
.chips-input input.draft:not([type='checkbox']):not([type='radio']):not([type='file']) {
  flex: 1;
  min-width: 140px;
  height: 30px;
  padding: 0 9px;
  background: none;
  outline: none;
}

.full {
  padding: 0 9px;
  color: var(--muted);
  font-size: var(--fs-14);
}

/* 44 px for touch, without making the chips bigger */
@media (max-width: 860px) {
  .value {
    min-height: 34px;
  }

  .chips-input input.draft:not([type='checkbox']):not([type='radio']):not([type='file']) {
    height: 34px;
  }

  .remove::after {
    position: absolute;
    inset: -10px;
    content: '';
  }
}
</style>
