<script setup lang="ts">
/** Ajouter ou modifier une entrée : les champs du module, dans leur ordre */
import { computed, onMounted, reactive } from 'vue';

import { FormDialog } from '../../../sdk/components';
import { api, capitalize, isAdmin, loadAccountOptions, tr } from '../../../sdk/ui';

import { activeFields, fieldsOf, type CustomModule } from '../shared/definition';
import type { Entry, EntryValue } from '../shared/entries';
import FieldInput from './FieldInput.vue';
import { changesOf, typedOf, type Typed } from './form';
import { API } from './modules';

const props = defineProps<{
  module: CustomModule;
  /** Absente : une nouvelle */
  entry?: Entry | null;
  /** Déjà remplis sur une nouvelle : le client d'où l'on vient */
  start?: Record<string, EntryValue>;
}>();
/** `entry` null : elle est enregistrée, mais ce compte ne la voit plus */
const emit = defineEmits<{ saved: [entry: Entry | null]; close: [] }>();

const fields = computed(() => activeFields(props.module));
const typed = reactive<Record<string, Typed>>(
  Object.fromEntries(
    fields.value.map((field) => [
      field.id,
      typedOf(field, (props.entry?.values ?? props.start)?.[field.id]),
    ]),
  ),
);
onMounted(() => {
  if (isAdmin.value && fieldsOf(props.module, 'person').length)
    void loadAccountOptions().catch(() => undefined);
});

const ready = computed(() => typeof typed.title === 'string' && !!typed.title.trim());

async function save(): Promise<void> {
  const values = changesOf(fields.value, typed, props.entry ?? null);
  const path = `${API}/${props.module.id}/entries`;
  if (!props.entry) emit('saved', await api.post<Entry>(path, { values }));
  else if (!Object.keys(values).length) emit('close');
  else emit('saved', await api.patch<Entry | null>(`${path}/${props.entry.id}`, { values }));
}
</script>

<template>
  <FormDialog
    :title="entry ? String(entry.values.title) : capitalize(module.singular)"
    :submit-label="entry ? tr('Enregistrer') : tr('Ajouter')"
    :submit="save"
    :disabled="!ready"
    :wide="fields.length > 4"
    @close="emit('close')"
  >
    <div class="fields" :class="{ single: fields.length <= 4 }">
      <FieldInput
        v-for="field in fields"
        :key="field.id"
        v-model="typed[field.id]!"
        :field="field"
        :class="{ whole: field.id === 'title' }"
      />
    </div>
  </FormDialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
}

.single {
  grid-template-columns: minmax(0, 1fr);
}

.whole {
  grid-column: 1 / -1;
}

@media (max-width: 600px) {
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
