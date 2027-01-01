<script setup>
/** A price seen somewhere other than at a client: on a quote, in an advert… */
import { computed, reactive } from 'vue';
import { cents, core, t } from 'decroche';

import { readPrice } from '../competitors.js';
import { UNIT_OPTIONS } from '../texts.js';

const props = defineProps({ competitor: Object });
const emit = defineEmits(['saved', 'close']);

const form = reactive({ amount: '', unit: 'per_month', plan: '', note: '' });
/** Null: nothing written, or not possible */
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
    :title="t('A price from {name}', { name: competitor.name })"
    :hint="t('If a client tells you, put it in their details instead.')"
    :submit-label="t('Record the price')"
    :disabled="!price"
    :submit="submit"
    @close="emit('close')"
  >
    <div class="fields">
      <Field :label="t('Amount')">
        <input
          v-model="form.amount"
          inputmode="decimal"
          autocomplete="off"
          placeholder="49"
          :aria-invalid="!!form.amount.trim() && !price"
        />
      </Field>
      <Field :label="t('Unit')" group>
        <Select v-model="form.unit" :options="UNIT_OPTIONS" :aria-label="t('Unit')" />
      </Field>
    </div>
    <Field :label="t('Plan (optional)')">
      <input v-model="form.plan" maxlength="120" autocomplete="off" />
    </Field>
    <Field :label="t('Seen where? (optional)')">
      <input v-model="form.note" maxlength="2000" autocomplete="off" />
    </Field>
  </Dialog>
</template>

<style scoped>
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
</style>
