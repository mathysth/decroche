<script setup>
/** Ajouter une raison, la renommer, ou garder sous un autre nom celle que l'IA propose */
import { reactive } from 'vue';
import { t } from 'decroche';

import { addReason, change } from '../data.js';
import { comparable, LIMITS, oneLine } from '../refusals.js';
import { quoted } from '../store.js';

const props = defineProps({ reason: Object, reasons: Array });
const emit = defineEmits(['saved', 'close']);

const proposed = props.reason?.status === 'proposed';
/** Les textes gardés, jamais leur traduction : l'IA les lit en français */
const form = reactive({
  label: props.reason?.label ?? '',
  description: props.reason?.description ?? '',
});
const [title, submitLabel, done] = !props.reason
  ? [t('Ajouter une raison'), t('Ajouter'), t('Raison ajoutée')]
  : proposed
    ? [t('Garder cette raison'), t('Garder'), t('Gardée')]
    : [t('Modifier cette raison'), t('Enregistrer'), t('Enregistré')];

async function submit() {
  const label = oneLine(form.label, LIMITS.label);
  const twin = props.reasons.find(
    ({ id, ...other }) =>
      id !== props.reason?.id &&
      [other.label, other.name].some((name) => comparable(name) === comparable(label)),
  );
  if (twin)
    throw new Error(
      t('Tu as déjà une raison {reason} : fusionne-les plutôt.', { reason: quoted(twin.name) }),
    );
  const data = { label, description: oneLine(form.description), status: 'active' };
  await (props.reason ? change('reasons', props.reason.id, data) : addReason(data));
  emit('saved', done);
}
</script>

<template>
  <Dialog
    :title="title"
    :submit-label="submitLabel"
    :disabled="!form.label.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Son nom')">
      <input v-model="form.label" :maxlength="LIMITS.label" autocomplete="off" required />
    </Field>
    <Field
      :label="t('Quand la choisir (facultatif)')"
      :hint="t('Je m’en sers pour ranger les prochains refus.')"
    >
      <textarea v-model="form.description" :maxlength="LIMITS.line" rows="3"></textarea>
    </Field>
  </Dialog>
</template>
