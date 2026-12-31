<script setup>
/** L'IA propose une clause ; on la fait reprendre autant qu'on veut avant de s'en servir */
import { ref } from 'vue';
import { core, t } from 'decroche';

import { CLAUSE_MAX, writingRequest } from '../contracts.js';
import { CLAUSE_LABELS } from '../texts.js';

const props = defineProps({
  clause: { type: String, required: true },
  current: { type: String, required: true },
  sold: { type: String, required: true },
  clientId: { type: Number, default: null },
  /** Met le texte dans le contrat ; faux si la personne garde l'ancien */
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
    throw new Error(t('La proposition est vide ou trop longue. Précise ou raccourcis ta demande.'));
  proposal.value = text.trim();
  instructions.value = '';
}
/** Une consigne écrite : l'IA reprend le texte ; sinon on le garde */
async function submit() {
  if (instructions.value.trim()) await write();
  else if (await props.use(proposal.value)) emit('close');
}
</script>

<template>
  <Dialog
    :title="CLAUSE_LABELS[clause]"
    :submit-label="
      !proposal
        ? t('Écrire')
        : instructions.trim()
          ? t('Reprendre le texte')
          : t('Utiliser ce texte')
    "
    :submit="submit"
    :disabled="!proposal && !instructions.trim()"
    @close="emit('close')"
  >
    <RichText v-if="proposal" :value="proposal" class="proposal" />
    <Field
      :label="proposal ? t('Que faut-il changer ?') : t('Que doit dire cette clause ?')"
      :hint="proposal ? undefined : t('Relis toujours : l’IA n’est pas juriste.')"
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
