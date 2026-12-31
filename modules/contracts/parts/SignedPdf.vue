<script setup>
/** Le PDF que le client a signé : le lire, l'ajouter, le remplacer */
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
    // Un PDF se reconnaît à ses premiers signes, pas à son nom
    if ((await file.slice(0, 5).text()) !== '%PDF-') throw new Error(t('Choisis un fichier PDF.'));
    const { saleId } = props.contract;
    const { id } = await core.files.upload({ file, name: `contrat-${saleId}-signe.pdf` });
    await core.server.run({ name: 'signed', input: { saleId, fileId: id } });
    core.ui.toast({ text: t('PDF signé ajouté') });
    emit('changed');
  });
const view = () =>
  run(async () => {
    const files = await core.files.list();
    const file = files.find(({ id }) => id === props.contract.signedFileId);
    if (!file) throw new Error(t('Ce fichier n’est plus là. Ajoute-le à nouveau.'));
    await core.ui.viewFile({ id: file.id, name: file.name, size: file.size });
  });
</script>

<template>
  <button v-if="contract.signedAt" type="button" class="btn sm" :disabled="busy" @click="view">
    {{ t('Voir le PDF signé') }}
  </button>
  <button type="button" class="btn sm" :disabled="busy" @click="input.click()">
    {{ contract.signedAt ? t('Remplacer le PDF signé') : t('Ajouter le PDF signé') }}
  </button>
  <input ref="input" type="file" accept="application/pdf" hidden @change="add" />
</template>
