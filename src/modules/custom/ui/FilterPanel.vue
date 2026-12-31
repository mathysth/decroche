<script setup lang="ts">
/** Réduire la liste : on touche des réponses, ou on donne un début et une fin. La liste suit tout de suite. */
import { ref } from 'vue';

import { PickClientDialog, RemovableChip, UiField, UiSelect } from '../../../sdk/components';
import {
  accountOptions,
  eurosInput,
  isAdmin,
  leadName,
  leads,
  parseAmount,
  parseEuros,
  tr,
} from '../../../sdk/ui';

import type { CustomField } from '../shared/definition';
import { ME, NONE, type Filter } from '../shared/entries';
import { colorOf } from './modules';

const props = defineProps<{ fields: readonly CustomField[]; filters: readonly Filter[] }>();
const emit = defineEmits<{ change: [filters: Filter[]] }>();

const of = (field: CustomField) => props.filters.find((filter) => filter.field.id === field.id);
const valuesOf = (field: CustomField): string[] => {
  const filter = of(field);
  return filter?.kind === 'among' ? filter.values : [];
};
const others = (field: CustomField) => props.filters.filter((one) => one.field.id !== field.id);
function among(field: CustomField, values: string[]): void {
  emit('change', [
    ...others(field),
    ...(values.length ? [{ field, kind: 'among' as const, values }] : []),
  ]);
}
const toggle = (field: CustomField, value: string) =>
  among(
    field,
    valuesOf(field).includes(value)
      ? valuesOf(field).filter((one) => one !== value)
      : [...valuesOf(field), value],
  );

const choicesOf = (field: CustomField) =>
  field.type === 'boolean'
    ? [
        { value: 'yes', label: tr('Oui'), dot: undefined },
        { value: 'no', label: tr('Non'), dot: undefined },
      ]
    : [
        ...(field.choices ?? [])
          .filter(({ removed, id }) => !removed || valuesOf(field).includes(id))
          .map((choice) => ({ value: choice.id, label: choice.label, dot: colorOf(choice) })),
        ...(field.required ? [] : [{ value: NONE, label: tr('Non rempli'), dot: undefined }]),
      ];

const people = () => [
  { value: '', label: tr('Tout le monde') },
  { value: ME, label: tr('Moi') },
  ...(isAdmin.value
    ? accountOptions.value.map(({ id, name }) => ({ value: String(id), label: name }))
    : []),
  { value: NONE, label: tr('Personne') },
];

/** Montants en centimes dans l'adresse, en euros dans le champ */
type Side = 'from' | 'to';
function boundOf(field: CustomField, side: Side): string {
  const filter = of(field);
  const value = filter?.kind === 'between' ? filter[side] : '';
  return value && field.type === 'amount' ? eurosInput(Number(value)) : value;
}
function bound(field: CustomField, side: Side, event: Event): void {
  const { value } = event.target as HTMLInputElement;
  const read =
    field.type === 'date'
      ? value
      : field.type === 'amount'
        ? parseEuros(value)
        : parseAmount(value);
  const now = of(field);
  const next = {
    from: now?.kind === 'between' ? now.from : '',
    to: now?.kind === 'between' ? now.to : '',
    [side]: String(read ?? ''),
  };
  emit('change', [
    ...others(field),
    ...(next.from || next.to ? [{ field, kind: 'between' as const, ...next }] : []),
  ]);
}

const picking = ref<CustomField | null>(null);
const clientName = (id: string | undefined) => {
  const lead = leads.value.find((one) => String(one.id) === id);
  return lead ? leadName(lead) : tr('Un client');
};
</script>

<template>
  <div class="filters card">
    <div
      v-for="field in fields"
      :key="field.id"
      class="field"
      role="group"
      :aria-label="field.label"
    >
      <template v-if="field.type === 'choice' || field.type === 'boolean'">
        <span class="label">{{ field.label }}</span>
        <div class="chips">
          <button
            v-for="choice in choicesOf(field)"
            :key="choice.value"
            type="button"
            class="chip sm"
            :aria-pressed="valuesOf(field).includes(choice.value)"
            @click="toggle(field, choice.value)"
          >
            <span v-if="choice.dot" class="status-dot" :style="{ background: choice.dot }"></span
            >{{ choice.label }}
          </button>
        </div>
      </template>
      <UiField v-else-if="field.type === 'person'" :label="field.label" group>
        <UiSelect
          :model-value="valuesOf(field)[0] ?? ''"
          :options="people()"
          :aria-label="field.label"
          @update:model-value="among(field, $event ? [$event] : [])"
        />
      </UiField>
      <template v-else-if="field.type === 'client'">
        <span class="label">{{ field.label }}</span>
        <div>
          <RemovableChip
            v-if="valuesOf(field)[0]"
            :name="clientName(valuesOf(field)[0])"
            @remove="among(field, [])"
            >{{ clientName(valuesOf(field)[0]) }}</RemovableChip
          >
          <button v-else type="button" class="btn" @click="picking = field">
            {{ tr('Choisir un client') }}
          </button>
        </div>
      </template>
      <template v-else>
        <span class="label">{{ field.label }}</span>
        <div class="between">
          <input
            v-for="side in ['from', 'to'] as const"
            :key="side"
            :type="field.type === 'date' ? 'date' : 'text'"
            :inputmode="field.type === 'date' ? undefined : 'decimal'"
            :value="boundOf(field, side)"
            :placeholder="side === 'from' ? tr('De') : tr('À')"
            :aria-label="
              side === 'from'
                ? tr('{name}, à partir de', { name: field.label })
                : tr('{name}, jusqu’à', { name: field.label })
            "
            @change="bound(field, side, $event)"
          />
        </div>
      </template>
    </div>
    <PickClientDialog
      v-if="picking"
      @pick="
        among(picking, [String($event.id)]);
        picking = null;
      "
      @close="picking = null"
    />
  </div>
</template>

<style scoped>
.filters {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(290px, 100%), 1fr));
  gap: var(--s4) var(--s6);
  margin-top: var(--s3);
}

.between {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s2);
}
</style>
