<script setup>
/** Write what a client said when it was not noted during the call: the AI sorts it right away */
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
    :title="t('Why did {name} say no?', { name: client.name })"
    :submit-label="t('Keep')"
    :disabled="!note.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('What they told you')" :hint="t('In their own words if possible.')">
      <textarea v-model="note" :maxlength="LIMITS.note" rows="4" required></textarea>
    </Field>
  </Dialog>
</template>
