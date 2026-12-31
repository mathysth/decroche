<script setup lang="ts">
/** Un modèle sorti trop récemment pour être dans la liste : on tape son nom exact */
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
    throw new Error(tr('Recopie le nom tel que le donne le fournisseur, sans espace ni accent.'));
  await props.submit({ provider: choice.provider, model });
}
</script>

<template>
  <FormDialog
    :title="tr('Un autre modèle')"
    :hint="tr('Son prix n’est pas connu ici : il sera compté comme le modèle le plus cher.')"
    :submit-label="tr('Choisir')"
    :disabled="!choice.model.trim()"
    :submit="save"
    @close="emit('close')"
  >
    <UiField v-if="openai" :label="tr('Fournisseur')" group>
      <UiSelect v-model="choice.provider" :options="PROVIDERS" :aria-label="tr('Fournisseur')" />
    </UiField>
    <UiField :label="tr('Nom exact du modèle')">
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
