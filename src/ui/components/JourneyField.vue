<script setup lang="ts">
/** How to start with new clients: call them, write to them or go through the form on their website */
import { tr } from '../../shared/i18n';
import { JOURNEY_LABELS, NEW_LEAD_JOURNEYS, type Journey } from '../../shared/outbox';
import UiSelect from './ui/UiSelect.vue';
import UiField from './UiField.vue';

defineProps<{ label: string }>();
const model = defineModel<Journey>({ required: true });

const HINTS: Partial<Record<Journey, string>> = {
  call_first: tr('You call them, then write to them.'),
  email_first: tr('You write to them. No reply, and they move to your calls.'),
  form_first: tr('You write through the form on their website, then follow up by email.'),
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
