<script setup>
/** Un prix vu ailleurs que chez un client : sur un devis, dans une publicité… */
import { computed, reactive } from 'vue';
import { cents, core, t } from 'decroche';

import { readPrice } from '../competitors.js';
import { UNIT_OPTIONS } from '../texts.js';

const props = defineProps({ competitor: Object });
const emit = defineEmits(['saved', 'close']);

const form = reactive({ amount: '', unit: 'per_month', plan: '', note: '' });
/** Null : rien d'écrit, ou impossible */
const price = computed(() =>
  readPrice(cents(form.amount), { ...form, competitorId: props.competitor.id }),
);
async function submit() {
  const note = form.note.trim() || null;
  await core.data.create({ collection: 'prices', data: { ...price.value, note } });
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="t('Un prix de {name}', { name: competitor.name })"
    :hint="t('Si c’est un client qui te le dit, note-le plutôt dans ses infos.')"
    :submit-label="t('Noter le prix')"
    :disabled="!price"
    :submit="submit"
    @close="emit('close')"
  >
    <div class="fields">
      <Field :label="t('Montant')">
        <input
          v-model="form.amount"
          inputmode="decimal"
          autocomplete="off"
          placeholder="49"
          :aria-invalid="!!form.amount.trim() && !price"
        />
      </Field>
      <Field :label="t('Unité')" group>
        <Select v-model="form.unit" :options="UNIT_OPTIONS" :aria-label="t('Unité')" />
      </Field>
    </div>
    <Field :label="t('Formule (facultatif)')">
      <input v-model="form.plan" maxlength="120" autocomplete="off" />
    </Field>
    <Field :label="t('Vu où ? (facultatif)')">
      <input v-model="form.note" maxlength="2000" autocomplete="off" />
    </Field>
  </Dialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>
