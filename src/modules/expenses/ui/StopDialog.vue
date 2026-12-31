<script setup lang="ts">
/** Arrêter une dépense : elle quitte les mois à venir et reste dans ceux qui sont passés */
import { ref } from 'vue';

import { FormDialog, UiField } from '../../../sdk/components';
import { api, localDay, tr } from '../../../sdk/ui';

import type { Expense } from '../shared/expenses';

const props = defineProps<{ expense: Expense }>();
const emit = defineEmits<{ saved: [expense: Expense]; close: [] }>();
const day = ref(localDay());

async function save(): Promise<void> {
  const { id, ...fields } = props.expense;
  emit(
    'saved',
    await api.put<Expense>(`/modules/expenses/${id}`, { ...fields, endsOn: day.value }),
  );
}
</script>

<template>
  <FormDialog
    :title="tr('Arrêter {name} ?', { name: expense.name })"
    :hint="tr('Elle reste comptée dans les mois passés. Après cette date, plus rien n’est compté.')"
    :submit-label="tr('Arrêter')"
    :submit="save"
    :disabled="!day || day < expense.startsOn"
    @close="emit('close')"
  >
    <UiField :label="tr('Dernier jour')">
      <input v-model="day" type="date" :min="expense.startsOn" required />
    </UiField>
  </FormDialog>
</template>
