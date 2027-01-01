<script setup lang="ts">
/** Fields added to the record by modules: one block per module, without it having to write a screen */
import { trServer } from '../../../shared/i18n';
import {
  recordFieldKey,
  trade,
  type RecordField,
  type RecordFieldValue,
} from '../../../shared/trade';
import UiCheckbox from '../../components/ui/UiCheckbox.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import UiField from '../../components/UiField.vue';
import type { RecordDraft } from './draft';
import UnitInput from './UnitInput.vue';

const draft = defineModel<RecordDraft>({ required: true });

const valueOf = (key: string): RecordFieldValue => draft.value.custom[key] ?? null;
const textOf = (key: string): string => String(valueOf(key) ?? '');
/** Empty: we don't know, and the record goes back to how it was */
function set(key: string, value: RecordFieldValue): void {
  if (value === null || value === '') delete draft.value.custom[key];
  else draft.value.custom[key] = value;
}
function setNumber(key: string, text: string): void {
  const value = Number(text.replace(/\s/g, '').replace(',', '.'));
  set(key, text.trim() && Number.isFinite(value) ? value : null);
}
const choicesOf = ({ choices = [] }: RecordField) => [
  { value: '', label: '—' },
  ...choices.map((choice) => ({ value: choice, label: trServer(choice) })),
];
const inputValue = (event: Event): string =>
  (event.target as HTMLInputElement | HTMLTextAreaElement).value;
</script>

<template>
  <section v-for="{ moduleId, name, fields } in trade().recordFields" :key="moduleId">
    <h2 class="section-title">{{ trServer(name) }}</h2>
    <div class="fields">
      <template v-for="field in fields" :key="field.key">
        <UiCheckbox
          v-if="field.type === 'boolean'"
          :model-value="valueOf(recordFieldKey(moduleId, field)) === true"
          :data-field="`custom.${recordFieldKey(moduleId, field)}`"
          @update:model-value="set(recordFieldKey(moduleId, field), $event)"
        >
          {{ trServer(field.label) }}
        </UiCheckbox>
        <UiField
          v-else
          :label="trServer(field.label)"
          :group="field.type === 'choice'"
          :data-field="`custom.${recordFieldKey(moduleId, field)}`"
        >
          <UiSelect
            v-if="field.type === 'choice'"
            :model-value="textOf(recordFieldKey(moduleId, field))"
            :options="choicesOf(field)"
            :aria-label="trServer(field.label)"
            @change="set(recordFieldKey(moduleId, field), String($event))"
          />
          <textarea
            v-else-if="field.type === 'long-text'"
            :value="textOf(recordFieldKey(moduleId, field))"
            rows="3"
            maxlength="2000"
            @change="set(recordFieldKey(moduleId, field), inputValue($event).trim())"
          />
          <UnitInput
            v-else-if="field.type === 'number'"
            :model-value="textOf(recordFieldKey(moduleId, field))"
            :unit="field.unit ? trServer(field.unit) : ''"
            :invalid="false"
            @change="setNumber(recordFieldKey(moduleId, field), inputValue($event))"
          />
          <input
            v-else
            :value="textOf(recordFieldKey(moduleId, field))"
            maxlength="300"
            autocomplete="off"
            @change="set(recordFieldKey(moduleId, field), inputValue($event).trim())"
          />
        </UiField>
      </template>
    </div>
  </section>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr));
  gap: var(--s5) var(--s4);
}
</style>
