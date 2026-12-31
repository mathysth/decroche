<script setup>
/** Quelle vente couvre le contrat : une de celles du client, ou une autre à noter */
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
  { value: NEW, label: t('Autre chose : noter une vente') },
];
async function next() {
  if (chosen.value === NEW) emit('other');
  else emit('pick', chosen.value);
}
</script>

<template>
  <Dialog
    :title="t('Que couvre le contrat ?')"
    :hint="client.name"
    :submit-label="t('Continuer')"
    :submit="next"
    @close="emit('close')"
  >
    <Field :label="t('Une vente')" group>
      <Select v-model="chosen" :options="options" :aria-label="t('Une vente')" />
    </Field>
  </Dialog>
</template>
