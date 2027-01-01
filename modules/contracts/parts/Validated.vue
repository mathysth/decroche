<script setup>
/** A final contract: the frozen document, the client's agreement, the signed PDF, and what is left to pay */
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
  core.ui.toast({ text: t('Acceptance recorded') });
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
        {{ t('Print or save as PDF') }}
      </button>
      <button v-if="contract.acceptedOn" type="button" class="btn primary" @click="pay">
        {{ t('Record a payment') }}
      </button>
      <button v-else type="button" class="btn primary" @click="accepting = true">
        {{ t('Record acceptance') }}
      </button>
    </template>

    <div class="row">
      <SignedPdf :contract="contract" @changed="emit('changed')" />
    </div>
    <Schedule :contract="contract" :sale="contract.acceptedOn ? sale : null" />
    <ContractDocument ref="paper" :contract="contract" />

    <Dialog
      v-if="accepting"
      :title="t('Did the client accept?')"
      :hint="
        t(
          'The sale takes the contract’s amounts and payment schedule. If it was still proposed, it becomes sold.',
        )
      "
      :submit-label="t('Record acceptance')"
      :submit="accept"
      :disabled="!acceptedOn"
      @close="accepting = false"
    >
      <Field :label="t('Accepted on')">
        <input v-model="acceptedOn" type="date" :max="today()" />
      </Field>
    </Dialog>
  </Page>
</template>
