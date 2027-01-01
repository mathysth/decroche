<script setup>
/** Which sale the contract covers: one of the client's, or another one to note */
import { ref } from 'vue';
import { t } from 'decroche';

import { amountsText } from '../texts.js';

const props = defineProps({
  client: { type: Object, required: true },
  sales: { type: Array, required: true },
});
const emit = defineEmits(['pick', 'other', 'close']);
const NEW = 0;
const chosen = ref(props.sales[0].id);
const options = [
  ...props.sales.map(({ id, lines }) => ({
    value: id,
    label: lines.map(({ label }) => label).join(', '),
    hint: amountsText(lines),
  })),
  { value: NEW, label: t('Something else: record a sale') },
];
async function next() {
  if (chosen.value === NEW) emit('other');
  else emit('pick', chosen.value);
}
</script>

<template>
  <Dialog
    :title="t('What does the contract cover?')"
    :hint="client.name"
    :submit-label="t('Continue')"
    :submit="next"
    @close="emit('close')"
  >
    <Field :label="t('A sale')" group>
      <Select v-model="chosen" :options="options" :aria-label="t('A sale')" />
    </Field>
  </Dialog>
</template>
