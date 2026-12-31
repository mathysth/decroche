<script setup lang="ts">
/** Le champ à remplir selon son type */
import { computed, ref } from 'vue';

import {
  Icon,
  PickClientDialog,
  RemovableChip,
  UiCheckbox,
  UiField,
  UiSelect,
} from '../../../sdk/components';
import { accountOptions, isAdmin, leadName, me, tr } from '../../../sdk/ui';

import { isKept, LIMITS, type CustomField } from '../shared/definition';
import type { Linked } from '../shared/entries';
import type { Typed } from './form';
import { colorOf } from './modules';

const props = defineProps<{ field: CustomField }>();
const model = defineModel<Typed>({ required: true });
const text = computed({
  get: () => (typeof model.value === 'string' ? model.value : ''),
  set: (value) => (model.value = value),
});
const linked = computed(() => (typeof model.value === 'object' ? model.value : null));

const label = computed(() =>
  props.field.type === 'amount' ? `${props.field.label} (€)` : props.field.label,
);
const MODES = { link: 'url', email: 'email', phone: 'tel', number: 'decimal', amount: 'decimal' };
const mode = computed(() => MODES[props.field.type as keyof typeof MODES] ?? 'text');

/* ---- Un choix ---- */
/** Un choix retiré ne se propose plus, sauf à celle qui l'a déjà */
const start = model.value;
const choices = computed(() =>
  (props.field.choices ?? []).filter((choice) => isKept(choice) || choice.id === start),
);
const options = computed(() => [
  ...(props.field.required ? [] : [{ value: '', label: tr('Aucun') }]),
  ...choices.value.map(({ id, label: name }) => ({ value: id, label: name })),
]);
const dot = (id: string | undefined) => {
  const choice = choices.value.find((one) => one.id === id);
  return choice && colorOf(choice);
};

/* ---- Quelqu'un ---- */
/** Un commercial ne voit pas la liste de l'équipe : il se choisit, ou laisse qui y est */
const people = computed<Linked[]>(() => {
  const known = isAdmin.value
    ? accountOptions.value.filter(({ active }) => active)
    : me.value
      ? [me.value]
      : [];
  const all: Linked[] = known.map(({ id, name }) => ({ id, name }));
  return linked.value && !all.some(({ id }) => id === linked.value!.id)
    ? [linked.value, ...all]
    : all;
});
const peopleOptions = computed(() => [
  ...(props.field.required ? [] : [{ value: 0, label: tr('Personne') }]),
  ...people.value.map(({ id, name }) => ({ value: id, label: name })),
]);
const choosePerson = (id: number) =>
  (model.value = people.value.find((person) => person.id === id) ?? null);

const picking = ref(false);
</script>

<template>
  <UiCheckbox
    v-if="field.type === 'boolean'"
    :model-value="model === true"
    :label="field.label"
    :hint="field.help"
    @update:model-value="model = $event"
  />
  <UiField
    v-else
    :label="label"
    :hint="field.help"
    :wide="field.type === 'long_text'"
    :group="['choice', 'client', 'person'].includes(field.type)"
  >
    <textarea
      v-if="field.type === 'long_text'"
      v-model="text"
      rows="4"
      :maxlength="LIMITS.longText"
    ></textarea>
    <input v-else-if="field.type === 'date'" v-model="text" type="date" max="9999-12-31" />
    <UiSelect
      v-else-if="field.type === 'choice'"
      v-model="text"
      :options="options"
      :aria-label="field.label"
    >
      <template #value="{ option }">
        <span class="pick" :class="{ muted: !option?.value }">
          <span
            v-if="dot(option?.value)"
            class="status-dot"
            :style="{ background: dot(option?.value) }"
          ></span>
          {{ option?.label ?? tr('Choisir…') }}
        </span>
      </template>
      <template #option="{ option }">
        <span class="pick">
          <span
            v-if="dot(option.value)"
            class="status-dot"
            :style="{ background: dot(option.value) }"
          ></span>
          <span class="ellipsis">{{ option.label }}</span>
        </span>
      </template>
    </UiSelect>
    <UiSelect
      v-else-if="field.type === 'person'"
      :model-value="linked?.id ?? (field.required ? null : 0)"
      :options="peopleOptions"
      :aria-label="field.label"
      @update:model-value="choosePerson"
    />
    <div v-else-if="field.type === 'client'">
      <RemovableChip v-if="linked" :name="linked.name" @remove="model = null">
        <span class="ellipsis">{{ linked.name }}</span>
      </RemovableChip>
      <button v-else type="button" class="btn" @click="picking = true">
        <Icon name="plus" :size="17" />{{ tr('Choisir un client') }}
      </button>
      <PickClientDialog
        v-if="picking"
        @pick="
          model = { id: $event.id, name: leadName($event) };
          picking = false;
        "
        @close="picking = false"
      />
    </div>
    <input
      v-else
      v-model="text"
      :inputmode="mode as 'text'"
      :maxlength="field.type === 'link' ? LIMITS.link : LIMITS.text"
      autocomplete="off"
    />
  </UiField>
</template>

<style scoped>
.pick {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
</style>
