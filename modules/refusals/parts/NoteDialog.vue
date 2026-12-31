<script setup>
/** Écrire ce qu'un client a dit, quand on ne l'a pas noté pendant l'appel : l'IA le range aussitôt */
import { ref } from 'vue';
import { t } from 'decroche';

import { addRefusal } from '../data.js';
import { LIMITS } from '../refusals.js';
import { startReading } from '../store.js';

const props = defineProps({ client: Object });
const emit = defineEmits(['saved', 'close']);

const note = ref('');
async function submit() {
  await startReading(await addRefusal({ clientId: props.client.id, note: note.value.trim() }));
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="t('Pourquoi {name} a dit non ?', { name: client.name })"
    :submit-label="t('Garder')"
    :disabled="!note.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Ce qu’il t’a dit')" :hint="t('Avec ses mots si possible.')">
      <textarea v-model="note" :maxlength="LIMITS.note" rows="4" required></textarea>
    </Field>
  </Dialog>
</template>
