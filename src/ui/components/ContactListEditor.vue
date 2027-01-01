<script setup lang="ts">
/**
 * Their numbers or emails, one per line. Several can be pasted at once: “05 36 49 57 71, 06 39 98 25 73” gives two
 * lines. French numbers are shown in pairs.
 */
import { computed, nextTick, ref, useId } from 'vue';

import { tr } from '../../shared/i18n';
import { formatPhone, phoneList, splitList, splitPhones } from '../../shared/phones';
import { moduleHint } from '../modules/registry';
import Icon from './Icon.vue';

/** Server limit */
const MAX = 5;

const props = defineProps<{
  kind: 'phone' | 'email';
  label: string;
  modelValue: string[];
  /** Country of the record: a national number is read in that country */
  country?: string | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [values: string[]] }>();

const id = useId();
const root = ref<HTMLElement | null>(null);
const isPhone = computed(() => props.kind === 'phone');
/** A module can say what the first one is used for */
const hint = computed(() => moduleHint(isPhone.value ? 'phones' : 'emails'));

/** “0536495771” → “05 36 49 57 71”, “Contact@Studio.fr” → “contact@studio.fr” */
const clean = (value: string): string =>
  isPhone.value
    ? formatPhone(value, props.country).slice(0, 30)
    : value.trim().toLowerCase().slice(0, 254);
const split = (text: string): string[] =>
  (isPhone.value ? splitPhones(text) : splitList(text)).map(clean);
/** Older record: several values could share one line */
const rows = computed(() =>
  isPhone.value ? phoneList(props.modelValue) : props.modelValue.flatMap(splitList),
);

/** “+33 5 36 49 57 71” and “05 36 49 57 71” are the same number */
const keyOf = (value: string): string =>
  isPhone.value ? value.replace(/\D/g, '').replace(/^(?:00)?33/, '0') : value;

/** What we add, and what exceeds the limit: nothing disappears, and a freed slot gets filled */
const typed = ref('');
const adding = ref(false);
function keep(values: string[]): void {
  const all = [...values, ...split(typed.value)];
  const keys = all.map(keyOf);
  const unique = all.filter((_, i) => keys.indexOf(keys[i]!) === i);
  emit('update:modelValue', unique.slice(0, MAX));
  typed.value = unique.slice(MAX).join(', ');
}

function edit(index: number, text: string): void {
  keep([...rows.value.slice(0, index), ...split(text), ...rows.value.slice(index + 1)]);
}
function add(): void {
  if (typed.value.trim()) keep(rows.value);
}
function onLeave(): void {
  add();
  adding.value = false;
}
async function startAdding(): Promise<void> {
  adding.value = true;
  await nextTick();
  root.value?.querySelector<HTMLElement>('.add')?.focus();
}
const putFirst = (index: number): void =>
  keep([rows.value[index]!, ...rows.value.filter((_, i) => i !== index)]);
async function remove(index: number): Promise<void> {
  keep(rows.value.filter((_, i) => i !== index));
  await nextTick();
  // The cross left with its line: the next one takes its place, or the control to add one
  const next = root.value?.querySelectorAll<HTMLElement>('.remove, .more')[index];
  next?.focus();
}
</script>

<template>
  <div ref="root" class="field" role="group" :aria-labelledby="`${id}-label`">
    <span :id="`${id}-label`" class="label">{{ label }}</span>
    <ul v-if="rows.length" class="list-plain">
      <li v-for="(value, index) in rows" :key="index">
        <input
          class="num"
          :value="isPhone ? formatPhone(value, country) : value"
          :inputmode="isPhone ? 'tel' : 'email'"
          autocomplete="off"
          :aria-label="
            isPhone
              ? tr('Numéro {index}', { index: index + 1 })
              : tr('E-mail {index}', { index: index + 1 })
          "
          @change="edit(index, ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="index"
          type="button"
          class="btn ghost icon"
          :aria-label="tr('Mettre {value} en premier', { value })"
          :title="tr('Mettre en premier')"
          @click="putFirst(index)"
        >
          <Icon name="arrowUp" :size="17" />
        </button>
        <button
          type="button"
          class="btn ghost icon remove"
          :aria-label="tr('Retirer {value}', { value })"
          :title="tr('Retirer')"
          @click="remove(index)"
        >
          <Icon name="x" :size="17" />
        </button>
      </li>
    </ul>
    <input
      v-if="adding || typed || !rows.length"
      v-model="typed"
      class="add"
      :inputmode="isPhone ? 'tel' : 'email'"
      autocomplete="off"
      :aria-label="isPhone ? tr('Ajouter un numéro') : tr('Ajouter un e-mail')"
      :placeholder="
        isPhone ? tr('Un numéro, ou plusieurs d’un coup') : tr('Un e-mail, ou plusieurs d’un coup')
      "
      @focus="adding = true"
      @keydown.enter.prevent="add"
      @blur="onLeave"
    />
    <button v-else-if="rows.length < MAX" type="button" class="btn sm more" @click="startAdding">
      <Icon name="plus" :size="16" />{{
        isPhone ? tr('Ajouter un numéro') : tr('Ajouter un e-mail')
      }}
    </button>
    <span v-if="rows.length >= MAX" class="hint">{{
      tr('{max} au plus : enlèves-en un pour en ajouter.', { max: MAX })
    }}</span>
    <span v-else-if="rows.length > 1 && hint" class="hint">{{ hint }}</span>
  </div>
</template>

<style scoped>
ul {
  display: grid;
  gap: 6px;
}

li {
  display: flex;
  gap: 2px;
}

li input {
  flex: 1;
}

/* The first one has no arrow: the fields stay aligned */
li:first-child:not(:only-child) input {
  margin-right: calc(var(--control-h) + 2px);
}

.btn {
  flex: none;
}

.more {
  align-self: flex-start;
}
</style>
