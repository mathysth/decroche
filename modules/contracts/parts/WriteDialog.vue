<script setup>
/** The AI suggests a clause; ask for as many changes as you like before using it */
import { ref } from 'vue';
import { core, t } from 'decroche';

import { CLAUSE_MAX, writingRequest } from '../contracts.js';
import { CLAUSE_LABELS } from '../texts.js';

const props = defineProps({
  clause: { type: String, required: true },
  current: { type: String, required: true },
  sold: { type: String, required: true },
  clientId: { type: Number, default: null },
  /** Puts the text in the contract; false if the person keeps the old one */
  use: { type: Function, required: true },
});
const emit = defineEmits(['close']);
const instructions = ref('');
const proposal = ref('');

async function write() {
  const { text } = await core.ai.write({
    ...writingRequest({
      clause: props.clause,
      instructions: instructions.value,
      current: proposal.value || props.current,
      sold: props.sold,
    }),
    ...(props.clientId && { clientId: props.clientId }),
  });
  if (!text.trim() || text.trim().length > CLAUSE_MAX)
    throw new Error(t('The suggestion is empty or too long. Clarify or shorten your request.'));
  proposal.value = text.trim();
  instructions.value = '';
}
/** An instruction is written: the AI reworks the text; otherwise we keep it */
async function submit() {
  if (instructions.value.trim()) await write();
  else if (await props.use(proposal.value)) emit('close');
}
</script>

<template>
  <Dialog
    :title="CLAUSE_LABELS[clause]"
    :submit-label="
      !proposal ? t('Write') : instructions.trim() ? t('Rework the text') : t('Use this text')
    "
    :submit="submit"
    :disabled="!proposal && !instructions.trim()"
    @close="emit('close')"
  >
    <RichText v-if="proposal" :value="proposal" class="proposal" />
    <Field
      :label="proposal ? t('What should change?') : t('What should this clause say?')"
      :hint="proposal ? undefined : t('Always read it over: AI is not a lawyer.')"
    >
      <textarea v-model="instructions" rows="3" maxlength="4000"></textarea>
    </Field>
  </Dialog>
</template>

<style scoped>
.proposal {
  max-height: 45vh;
  padding: var(--s3);
  overflow-y: auto;
  border-radius: var(--r);
  background: var(--sunken);
}
</style>
