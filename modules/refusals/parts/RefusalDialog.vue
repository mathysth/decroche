<script setup>
/** Correct what the AI understood of a refusal. The note itself does not change. */
import { reactive } from 'vue';
import { t } from 'decroche';

import { LIMITS, oneLine } from '../refusals.js';
import { correct } from '../store.js';

const props = defineProps({ refusal: Object, reasons: Array });
const emit = defineEmits(['saved', 'close']);

const form = reactive({
  summary: props.refusal.summary ?? '',
  quote: props.refusal.quote ?? '',
  reasonIds: [...props.refusal.reasonIds],
});
/** The ones the AI suggests go last */
const choices = [
  ...props.reasons.filter(({ status }) => status === 'active'),
  ...props.reasons.filter(({ status }) => status !== 'active'),
];
const toggle = (id) =>
  (form.reasonIds = form.reasonIds.includes(id)
    ? form.reasonIds.filter((other) => other !== id)
    : [...form.reasonIds, id]);
async function submit() {
  await correct(props.refusal.id, {
    summary: oneLine(form.summary) || null,
    quote: oneLine(form.quote) || null,
    reasonIds: form.reasonIds,
  });
  emit('saved');
}
</script>

<template>
  <Dialog
    :title="t('Fix this refusal')"
    :submit-label="t('Save')"
    :submit="submit"
    @close="emit('close')"
  >
    <Field :label="t('Why they said no, in one sentence')">
      <textarea v-model="form.summary" :maxlength="LIMITS.line" rows="2"></textarea>
    </Field>
    <Field :label="t('Reasons')" group>
      <div class="chips">
        <button
          v-for="{ id, name } in choices"
          :key="id"
          type="button"
          class="chip sm"
          :aria-pressed="form.reasonIds.includes(id)"
          @click="toggle(id)"
        >
          {{ name }}
        </button>
      </div>
    </Field>
    <Field :label="t('Their words, exactly as they said them')">
      <input v-model="form.quote" :maxlength="LIMITS.line" autocomplete="off" />
    </Field>
  </Dialog>
</template>
