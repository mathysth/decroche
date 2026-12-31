<script setup lang="ts">
/** Deux raisons qui n'en font qu'une : les refus de la première passent dans la seconde */
import { ref } from 'vue';

import { FormDialog, UiField, UiSelect } from '../../../sdk/components';
import { api, quoted, tr } from '../../../sdk/ui';

import type { Reason } from './reasons';

const props = defineProps<{ reason: Reason; reasons: readonly Reason[] }>();
const emit = defineEmits<{ merged: [into: number]; close: [] }>();

const into = ref<number | null>(null);
const options = props.reasons
  .filter(({ theme }) => theme.id !== props.reason.theme.id)
  .map(({ theme, label, count }) => ({ value: theme.id, label, count }));

async function submit(): Promise<void> {
  if (into.value === null) return;
  await api.post(`/modules/refusals/themes/${props.reason.theme.id}/merge`, { intoId: into.value });
  emit('merged', into.value);
}
</script>

<template>
  <FormDialog
    :title="tr('Fusionner {reason}', { reason: quoted(reason.label) })"
    :hint="
      reason.theme.solutionText
        ? tr('Ses refus passent dans l’autre raison, puis elle disparaît avec ta réponse.')
        : tr('Ses refus passent dans l’autre raison, puis elle disparaît.')
    "
    :submit-label="tr('Fusionner')"
    danger
    :disabled="into === null"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Avec')" group>
      <UiSelect
        v-model="into"
        :options="options"
        :placeholder="tr('Choisis une raison')"
        :aria-label="tr('Avec')"
      />
    </UiField>
  </FormDialog>
</template>
