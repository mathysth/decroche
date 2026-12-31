<script setup>
/** Un contrat validé : le document figé, l'accord du client, le PDF signé, et ce qui reste à payer */
import { ref } from 'vue';
import { core, t, today } from 'decroche';

import { statusText } from '../texts.js';
import ContractDocument from './Document.vue';
import Schedule from './Schedule.vue';
import SignedPdf from './SignedPdf.vue';

const props = defineProps({
  sale: { type: Object, required: true },
  contract: { type: Object, required: true },
  back: { type: String, required: true },
});
const emit = defineEmits(['changed']);
const paper = ref(null);
const accepting = ref(false);
const acceptedOn = ref(today());

async function accept() {
  await core.server.run({
    name: 'accept',
    input: { saleId: props.sale.id, acceptedOn: acceptedOn.value },
  });
  accepting.value = false;
  core.ui.toast({ text: t('Acceptation enregistrée') });
  emit('changed');
}
async function pay() {
  try {
    if (await core.ui.addPayment({ saleId: props.sale.id })) emit('changed');
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  }
}
</script>

<template>
  <Page :title="contract.title" :back="back">
    <template #text>{{ sale.clientName }}. {{ statusText(contract) }}</template>
    <template #actions>
      <button type="button" class="btn" @click="paper.print()">
        {{ t('Imprimer ou enregistrer en PDF') }}
      </button>
      <button v-if="contract.acceptedOn" type="button" class="btn primary" @click="pay">
        {{ t('Noter un paiement') }}
      </button>
      <button v-else type="button" class="btn primary" @click="accepting = true">
        {{ t('Noter l’acceptation') }}
      </button>
    </template>

    <div class="row">
      <SignedPdf :contract="contract" @changed="emit('changed')" />
    </div>
    <Schedule :contract="contract" :sale="contract.acceptedOn ? sale : null" />
    <ContractDocument ref="paper" :contract="contract" />

    <Dialog
      v-if="accepting"
      :title="t('Le client a accepté ?')"
      :hint="
        t(
          'La vente reprend les montants et l’échéancier du contrat. Si elle était encore proposée, elle devient vendue.',
        )
      "
      :submit-label="t('Noter l’acceptation')"
      :submit="accept"
      :disabled="!acceptedOn"
      @close="accepting = false"
    >
      <Field :label="t('Accepté le')">
        <input v-model="acceptedOn" type="date" :max="today()" />
      </Field>
    </Dialog>
  </Page>
</template>
