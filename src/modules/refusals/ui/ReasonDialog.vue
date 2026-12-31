<script setup lang="ts">
/** Ajouter une raison, la renommer, ou garder sous un autre nom celle que l'IA propose */
import { reactive } from 'vue';

import { FormDialog, UiField } from '../../../sdk/components';
import { api, tr } from '../../../sdk/ui';

import { THEME_DESCRIPTION_MAX, THEME_LABEL_MAX, type RefusalTheme } from '../shared/refusals';

const props = defineProps<{
  /** Aucune : on en ajoute une */
  theme?: RefusalTheme;
}>();
const emit = defineEmits<{ saved: [done: string]; close: [] }>();

const proposed = props.theme?.status === 'pending';
/** Les textes enregistrés, jamais leur traduction : l'IA les lit en français */
const form = reactive({
  label: props.theme?.label ?? '',
  description: props.theme?.description ?? '',
});
const title = !props.theme
  ? tr('Ajouter une raison')
  : proposed
    ? tr('Garder cette raison')
    : tr('Modifier cette raison');
const submitLabel = !props.theme ? tr('Ajouter') : proposed ? tr('Garder') : tr('Enregistrer');

async function submit(): Promise<void> {
  if (!props.theme) {
    await api.post('/modules/refusals/themes', form);
    emit('saved', tr('Raison ajoutée'));
    return;
  }
  await api.patch(`/modules/refusals/themes/${props.theme.id}`, {
    ...form,
    ...(proposed && { accept: true }),
  });
  emit('saved', proposed ? tr('Gardée') : tr('Enregistré'));
}
</script>

<template>
  <FormDialog
    :title="title"
    :submit-label="submitLabel"
    :disabled="!form.label.trim()"
    :submit="submit"
    @close="emit('close')"
  >
    <UiField :label="tr('Son nom')">
      <input v-model="form.label" :maxlength="THEME_LABEL_MAX" autocomplete="off" required />
    </UiField>
    <UiField
      :label="tr('Quand la choisir (facultatif)')"
      :hint="tr('Je m’en sers pour ranger les prochains refus.')"
    >
      <textarea v-model="form.description" :maxlength="THEME_DESCRIPTION_MAX" rows="3"></textarea>
    </UiField>
  </FormDialog>
</template>
