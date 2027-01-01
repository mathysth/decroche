<script setup>
/** The PDF the client signed: read it, add it, replace it */
import { ref } from 'vue';
import { core, t } from 'decroche';

const props = defineProps({ contract: { type: Object, required: true } });
const emit = defineEmits(['changed']);
const input = ref(null);
const busy = ref(false);

async function run(work) {
  busy.value = true;
  try {
    await work();
  } catch (failure) {
    core.ui.toast({ text: failure.message, tone: 'danger' });
  } finally {
    busy.value = false;
  }
}
const add = (event) =>
  run(async () => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    // A PDF is recognised by its first characters, not by its name
    if ((await file.slice(0, 5).text()) !== '%PDF-') throw new Error(t('Choose a PDF file.'));
    const { saleId } = props.contract;
    const { id } = await core.files.upload({ file, name: `contract-${saleId}-signed.pdf` });
    await core.server.run({ name: 'signed', input: { saleId, fileId: id } });
    core.ui.toast({ text: t('Signed PDF added') });
    emit('changed');
  });
const view = () =>
  run(async () => {
    const files = await core.files.list();
    const file = files.find(({ id }) => id === props.contract.signedFileId);
    if (!file) throw new Error(t('This file is gone. Add it again.'));
    await core.ui.viewFile({ id: file.id, name: file.name, size: file.size });
  });
</script>

<template>
  <button v-if="contract.signedAt" type="button" class="btn sm" :disabled="busy" @click="view">
    {{ t('View the signed PDF') }}
  </button>
  <button type="button" class="btn sm" :disabled="busy" @click="input.click()">
    {{ contract.signedAt ? t('Replace the signed PDF') : t('Add the signed PDF') }}
  </button>
  <input ref="input" type="file" accept="application/pdf" hidden @change="add" />
</template>
