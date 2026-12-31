<script setup lang="ts">
/** Ce qui compte pour toi : une phrase par ligne, à corriger sur place. Entrée ouvre la ligne suivante. */
import { nextTick, ref } from 'vue';

import { Icon } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import { MAX_CRITERIA } from './plan';

defineProps<{ disabled: boolean }>();
const model = defineModel<string[]>({ required: true });
const list = ref<HTMLElement | null>(null);

async function focusLine(index: number): Promise<void> {
  await nextTick();
  list.value?.querySelectorAll('textarea')[index]?.focus();
}
function set(index: number, text: string): void {
  // Une seule phrase par critère : un retour à la ligne collé devient une espace
  model.value = model.value.map((line, i) => (i === index ? text.replace(/\s*\n\s*/g, ' ') : line));
}
function addAfter(index: number): void {
  if (model.value.length >= MAX_CRITERIA) return;
  model.value = model.value.toSpliced(index + 1, 0, '');
  void focusLine(index + 1);
}
function remove(index: number): void {
  model.value = model.value.toSpliced(index, 1);
}
/** Effacer une ligne vide ramène à la fin de la précédente */
function onBackspace(event: KeyboardEvent, index: number): void {
  if (model.value[index] || model.value.length === 1) return;
  event.preventDefault();
  remove(index);
  void focusLine(Math.max(0, index - 1));
}
</script>

<template>
  <ul ref="list" class="list-plain">
    <li v-for="(line, index) in model" :key="index">
      <textarea
        :value="line"
        rows="1"
        maxlength="200"
        :disabled="disabled"
        :aria-label="tr('Critère {number}', { number: index + 1 })"
        :placeholder="tr('Par exemple : a un parc ou un jardin')"
        @input="set(index, ($event.target as HTMLTextAreaElement).value)"
        @keydown.enter.exact.prevent="addAfter(index)"
        @keydown.backspace="onBackspace($event, index)"
      ></textarea>
      <button
        v-if="!disabled && model.length > 1"
        type="button"
        class="btn ghost icon sm"
        :aria-label="tr('Retirer le critère {number}', { number: index + 1 })"
        :title="tr('Retirer')"
        @click="remove(index)"
      >
        <Icon name="x" :size="16" />
      </button>
    </li>
  </ul>
  <button
    v-if="!disabled && model.length < MAX_CRITERIA"
    type="button"
    class="btn ghost sm add"
    @click="addAfter(model.length - 1)"
  >
    <Icon name="plus" :size="16" />{{ tr('Ajouter un critère') }}
  </button>
</template>

<style scoped>
.list-plain {
  display: grid;
  gap: 6px;
}

li {
  display: flex;
  align-items: center;
  gap: 4px;
}

textarea {
  min-height: var(--control-h);
  padding: 9px 14px;
  line-height: 1.45;
  resize: none;
  field-sizing: content;
}

/* Le champ ne grandit pas tout seul partout : deux lignes et une poignée */
@supports not (field-sizing: content) {
  textarea {
    min-height: 62px;
    resize: vertical;
  }
}

.add {
  margin: 6px 0 0 -10px;
}
</style>
