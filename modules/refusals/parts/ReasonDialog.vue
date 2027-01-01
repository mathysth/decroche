<script setup>
/** Add a reason, rename it, or keep under another name the one the AI suggests */
import { reactive } from 'vue';
import { t } from 'decroche';

import { addReason, change } from '../data.js';
import { comparable, LIMITS, oneLine } from '../refusals.js';
import { quoted } from '../store.js';

const props = defineProps({ reason: Object, reasons: Array });
const emit = defineEmits(['saved', 'close']);

const proposed = props.reason?.status === 'proposed';
/** The texts as they are kept, never their translation: the AI reads them in French */
const form = reactive({
  label: props.reason?.label ?? '',
  description: props.reason?.description ?? '',
});
const [title, submitLabel, done] = !props.reason
  ? [t('Add a reason'), t('Add'), t('Reason added')]
  : proposed
    ? [t('Keep this reason'), t('Keep'), t('Kept')]
    : [t('Edit this reason'), t('Save'), t('Saved')];

async function submit() {
  const label = oneLine(form.label, LIMITS.label);
  const twin = props.reasons.find(
    ({ id, ...other }) =>
      id !== props.reason?.id &&
      [other.label, other.name].some((name) => comparable(name) === comparable(label)),
  );
  if (twin)
    throw new Error(
      t('You already have a reason {reason}: merge them instead.', { reason: quoted(twin.name) }),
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
    <Field :label="t('Its name')">
      <input v-model="form.label" :maxlength="LIMITS.label" autocomplete="off" required />
    </Field>
    <Field
      :label="t('When to pick it (optional)')"
      :hint="t('I use it to sort the next refusals.')"
    >
      <textarea v-model="form.description" :maxlength="LIMITS.line" rows="3"></textarea>
    </Field>
  </Dialog>
</template>
