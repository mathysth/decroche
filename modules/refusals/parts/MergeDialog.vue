<script setup>
/** Two reasons that are really one: the refusals of the first move to the second */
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
    :title="t('Merge {reason}', { reason: quoted(reason.name) })"
    :hint="
      reason.solutionText
        ? t('Its refusals move to the other reason, then it goes away with your reply.')
        : t('Its refusals move to the other reason, then it goes away.')
    "
    :submit-label="t('Merge')"
    danger
    :disabled="into === null"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('With')" group>
      <Select
        v-model="into"
        :options="options"
        :placeholder="t('Choose a reason')"
        :aria-label="t('With')"
      />
    </Field>
  </Dialog>
</template>
