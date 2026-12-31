<script setup lang="ts">
/** Comment on commence avec les nouveaux clients : les appeler, leur écrire ou passer par le formulaire de leur site */
import { tr } from '../../shared/i18n';
import { JOURNEY_LABELS, NEW_LEAD_JOURNEYS, type Journey } from '../../shared/outbox';
import UiSelect from './ui/UiSelect.vue';
import UiField from './UiField.vue';

defineProps<{ label: string }>();
const model = defineModel<Journey>({ required: true });

const HINTS: Partial<Record<Journey, string>> = {
  call_first: tr('Tu les appelles, puis tu leur écris.'),
  email_first: tr('Tu leur écris. Sans réponse, ils passent dans tes appels.'),
  form_first: tr('Tu leur écris par le formulaire de leur site, puis tu les relances par e-mail.'),
};
const OPTIONS = NEW_LEAD_JOURNEYS.map((value) => ({
  value: value as Journey,
  label: JOURNEY_LABELS[value],
  hint: HINTS[value],
}));
</script>

<template>
  <UiField :label="label" :hint="HINTS[model]" group>
    <UiSelect v-model="model" :options="OPTIONS" :searchable="false" :aria-label="label" />
  </UiField>
</template>
