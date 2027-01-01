<script setup lang="ts">
/** A model released too recently to be in the list: type its exact name */
import { reactive } from 'vue';

import type { AiProvider, ModelChoice } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import FormDialog from '../../components/FormDialog.vue';
import UiField from '../../components/UiField.vue';
import UiSelect from '../../components/ui/UiSelect.vue';
import { providerName } from '../../providers';

const props = defineProps<{
  openai: boolean;
  submit: (choice: ModelChoice) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();

const PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: 'claude', label: providerName('claude') },
  { value: 'openai', label: providerName('openai') },
];
const choice = reactive<ModelChoice>({ provider: 'claude', model: '' });

async function save(): Promise<void> {
  const model = choice.model.trim();
  if (!/^[A-Za-z0-9._:/-]+$/.test(model))
    throw new Error(
      tr('Copy the name exactly as the provider gives it, without spaces or accents.'),
    );
  await props.submit({ provider: choice.provider, model });
}
</script>

<template>
  <FormDialog
    :title="tr('Another model')"
    :hint="
      tr('Its price isn’t known here: it will be counted as if it were the most expensive model.')
    "
    :submit-label="tr('Choose')"
    :disabled="!choice.model.trim()"
    :submit="save"
    @close="emit('close')"
  >
    <UiField v-if="openai" :label="tr('Provider')" group>
      <UiSelect v-model="choice.provider" :options="PROVIDERS" :aria-label="tr('Provider')" />
    </UiField>
    <UiField :label="tr('Exact name of the model')">
      <input
        v-model="choice.model"
        maxlength="100"
        placeholder="claude-sonnet-5-5"
        autocomplete="off"
        spellcheck="false"
      />
    </UiField>
  </FormDialog>
</template>
