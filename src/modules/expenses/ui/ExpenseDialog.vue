<script setup lang="ts">
import { computed, reactive } from 'vue';

import { FormDialog, UiCheckbox, UiField, UiSelect } from '../../../sdk/components';
import { api, BILLING_LABELS, parseEuros, tr } from '../../../sdk/ui';

import { EXPENSE_FREQUENCIES, type Expense, type ExpenseFrequency } from '../shared/expenses';

const props = defineProps<{ expense: Expense | null; initialDay: string }>();
const emit = defineEmits<{ saved: [expense: Expense]; close: [] }>();
const previous = props.expense;
const options = EXPENSE_FREQUENCIES.map((value) => ({ value, label: BILLING_LABELS[value] }));
const form = reactive({
  name: previous?.name ?? '',
  amount: previous ? String(previous.amountCents / 100).replace('.', ',') : '',
  frequency: previous?.frequency ?? ('monthly' as ExpenseFrequency),
  startsOn: previous?.startsOn ?? props.initialDay,
  endsOn: previous?.endsOn ?? '',
  included: previous?.included ?? true,
});
const amountCents = computed(() => parseEuros(form.amount));
const endsOn = computed(() => (form.frequency === 'once' ? null : form.endsOn || null));
const valid = computed(
  () =>
    !!form.name.trim() &&
    (amountCents.value ?? 0) > 0 &&
    !!form.startsOn &&
    (!endsOn.value || endsOn.value >= form.startsOn),
);

async function save(): Promise<void> {
  const request = {
    name: form.name.trim(),
    amountCents: amountCents.value,
    frequency: form.frequency,
    startsOn: form.startsOn,
    endsOn: endsOn.value,
    included: form.included,
  };
  const saved = previous
    ? await api.put<Expense>(`/modules/expenses/${previous.id}`, request)
    : await api.post<Expense>('/modules/expenses', request);
  emit('saved', saved);
}
</script>

<template>
  <FormDialog
    :title="expense ? tr('Modifier la dépense') : tr('Ajouter une dépense')"
    :submit-label="tr('Enregistrer')"
    :submit="save"
    :disabled="!valid"
    @close="emit('close')"
  >
    <UiField :label="tr('Nom de la dépense')">
      <input v-model="form.name" maxlength="160" required />
    </UiField>
    <div class="fields">
      <UiField :label="tr('Montant (€)')">
        <input v-model="form.amount" inputmode="decimal" maxlength="20" required />
      </UiField>
      <UiField :label="tr('Fréquence')" group>
        <UiSelect v-model="form.frequency" :options="options" :aria-label="tr('Fréquence')" />
      </UiField>
    </div>
    <div class="fields">
      <UiField
        :label="form.frequency === 'once' ? tr('Date de la dépense') : tr('Première échéance')"
      >
        <input v-model="form.startsOn" type="date" required />
      </UiField>
      <UiField v-if="form.frequency !== 'once'" :label="tr('Fin de la dépense (facultative)')">
        <input v-model="form.endsOn" type="date" :min="form.startsOn || undefined" />
      </UiField>
    </div>
    <UiCheckbox v-model="form.included" :label="tr('Inclure dans les totaux')" />
  </FormDialog>
</template>
