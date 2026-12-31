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
/** Null tant qu'il manque quelque chose */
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
    :title="expense ? t('Modifier la dépense') : t('Ajouter une dépense')"
    :submit-label="t('Enregistrer')"
    :submit="save"
    :disabled="!ready"
    @close="emit('close')"
  >
    <Field :label="t('Nom de la dépense')">
      <input v-model="form.name" maxlength="160" required />
    </Field>
    <div class="fields">
      <Field :label="t('Montant (€)')">
        <input v-model="form.amount" inputmode="decimal" maxlength="20" required />
      </Field>
      <Field :label="t('Fréquence')" group>
        <Select v-model="form.frequency" :options="options" :aria-label="t('Fréquence')" />
      </Field>
    </div>
    <div class="fields">
      <Field :label="form.frequency === 'once' ? t('Date de la dépense') : t('Première échéance')">
        <input v-model="form.startsOn" type="date" required />
      </Field>
      <Field v-if="form.frequency !== 'once'" :label="t('Fin de la dépense (facultative)')">
        <input v-model="form.endsOn" type="date" :min="form.startsOn || undefined" />
      </Field>
    </div>
    <Checkbox v-model="form.included" :label="t('Inclure dans les totaux')" />
  </Dialog>
</template>
