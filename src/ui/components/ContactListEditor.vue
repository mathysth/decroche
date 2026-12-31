<script setup lang="ts">
/**
 * Ses numéros ou ses e-mails, un par ligne . On peut en coller plusieurs
 * d'un coup : « 05 36 49 57 71, 06 39 98 25 73 » donne deux lignes. Les numéros français s'affichent par paires.
 */
import { computed, nextTick, ref, useId } from 'vue';

import { tr } from '../../shared/i18n';
import { formatPhone, phoneList, splitList, splitPhones } from '../../shared/phones';
import { moduleHint } from '../modules/registry';
import Icon from './Icon.vue';

/** Limite du serveur */
const MAX = 5;

const props = defineProps<{
  kind: 'phone' | 'email';
  label: string;
  modelValue: string[];
  /** Pays de la fiche : un numéro national se lit dans ce pays */
  country?: string | null;
}>();
const emit = defineEmits<{ 'update:modelValue': [values: string[]] }>();

const id = useId();
const root = ref<HTMLElement | null>(null);
const isPhone = computed(() => props.kind === 'phone');
/** Un module peut dire à quoi sert le premier */
const hint = computed(() => moduleHint(isPhone.value ? 'phones' : 'emails'));

/** « 0536495771 » → « 05 36 49 57 71 », « Contact@Studio.fr » → « contact@studio.fr » */
const clean = (value: string): string =>
  isPhone.value
    ? formatPhone(value, props.country).slice(0, 30)
    : value.trim().toLowerCase().slice(0, 254);
const split = (text: string): string[] =>
  (isPhone.value ? splitPhones(text) : splitList(text)).map(clean);
/** Fiche d'avant : plusieurs valeurs pouvaient partager une ligne */
const rows = computed(() =>
  isPhone.value ? phoneList(props.modelValue) : props.modelValue.flatMap(splitList),
);

/** « +33 5 36 49 57 71 » et « 05 36 49 57 71 » sont le même numéro */
const keyOf = (value: string): string =>
  isPhone.value ? value.replace(/\D/g, '').replace(/^(?:00)?33/, '0') : value;

/** Ce qu'on ajoute, et ce qui dépasse la limite : rien ne disparaît, et une place libérée se remplit */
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
  // La croix est partie avec sa ligne : la suivante prend sa place, ou de quoi en ajouter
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

/* Le premier n'a pas de flèche : les champs restent alignés */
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
