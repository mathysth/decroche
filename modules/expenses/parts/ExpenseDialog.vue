<script setup>
import { computed, reactive } from 'vue';
import { cents, core, t } from 'decroche';

import { clean, FREQUENCIES } from '../expenses.js';
import { FREQUENCY_LABELS } from '../texts.js';

const props = defineProps({ expense: Object, firstDay: String });
const emit = defineEmits(['saved', 'close']);

const previous = props.expense;
const options = FREQUENCIES.map((value) => ({ value, label: FREQUENCY_LABELS[value] }));
const form = reactive({
  name: previous?.name ?? '',
  amount: previous ? String(previous.amountCents / 100).replace('.', ',') : '',
  frequency: previous?.frequency ?? 'monthly',
  startsOn: previous?.startsOn ?? props.firstDay,
  endsOn: previous?.endsOn ?? '',
  included: previous?.included ?? true,
});
/** Null while something is missing */
const ready = computed(() => {
  try {
    return clean({ ...form, amountCents: cents(form.amount) });
  } catch {
    return null;
  }
});

async function save() {
  const place = { collection: 'expenses', data: ready.value };
  if (previous) await core.data.update({ ...place, id: previous.id });
  else await core.data.create(place);
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="expense ? t('Edit expense') : t('Add an expense')"
    :submit-label="t('Save')"
    :submit="save"
    :disabled="!ready"
    @close="emit('close')"
  >
    <Field :label="t('Expense name')">
      <input v-model="form.name" maxlength="160" required />
    </Field>
    <div class="fields">
      <Field :label="t('Amount (€)')">
        <input v-model="form.amount" inputmode="decimal" maxlength="20" required />
      </Field>
      <Field :label="t('Frequency')" group>
        <Select v-model="form.frequency" :options="options" :aria-label="t('Frequency')" />
      </Field>
    </div>
    <div class="fields">
      <Field :label="form.frequency === 'once' ? t('Expense date') : t('First payment date')">
        <input v-model="form.startsOn" type="date" required />
      </Field>
      <Field v-if="form.frequency !== 'once'" :label="t('Expense end date (optional)')">
        <input v-model="form.endsOn" type="date" :min="form.startsOn || undefined" />
      </Field>
    </div>
    <Checkbox v-model="form.included" :label="t('Include in totals')" />
  </Dialog>
</template>
