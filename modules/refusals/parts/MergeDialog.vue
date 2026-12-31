<script setup>
/** Deux raisons qui n'en font qu'une : les refus de la première passent dans la seconde */
import { ref } from 'vue';
import { core, t } from 'decroche';

import { quoted } from '../store.js';

const props = defineProps({ reason: Object, voices: Array });
const emit = defineEmits(['merged', 'close']);

const into = ref(null);
const options = props.voices
  .filter(({ reason }) => reason.id !== props.reason.id)
  .map(({ reason, rows }) => ({ value: reason.id, label: reason.name, count: rows.length }));

async function submit() {
  await core.server.run({ name: 'merge', input: { from: props.reason.id, into: into.value } });
  emit('merged', into.value);
}
</script>

<template>
  <Dialog
    :title="t('Fusionner {reason}', { reason: quoted(reason.name) })"
    :hint="
      reason.solutionText
        ? t('Ses refus passent dans l’autre raison, puis elle disparaît avec ta réponse.')
        : t('Ses refus passent dans l’autre raison, puis elle disparaît.')
    "
    :submit-label="t('Fusionner')"
    danger
    :disabled="into === null"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Avec')" group>
      <Select
        v-model="into"
        :options="options"
        :placeholder="t('Choisis une raison')"
        :aria-label="t('Avec')"
      />
    </Field>
  </Dialog>
</template>
