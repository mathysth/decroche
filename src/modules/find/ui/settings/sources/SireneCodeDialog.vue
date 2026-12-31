<script setup lang="ts">
/** Un code d'activité à chercher dans Sirene : le code, ce que c'est, et les mots à trouver dans le nom */
import { ref } from 'vue';

import { ChipsInput, FormDialog, UiField, UiSegmented } from '../../../../../sdk/components';
import { kindChoices, kindLabel, tr, usualKind } from '../../../../../sdk/ui';

import type { SireneNafRule } from '../../../shared/types';

const props = defineProps<{
  /** Absent : un nouveau code */
  rule: SireneNafRule | null;
  submit: (rule: SireneNafRule) => Promise<void>;
}>();
defineEmits<{ close: [] }>();

const code = ref(props.rule?.code ?? '');
const entityType = ref<SireneNafRule['entityType']>(props.rule?.entityType ?? usualKind().id);
const keywords = ref(props.rule?.keywords ?? []);

const TYPES = kindChoices().map(({ id }) => ({ value: id, label: kindLabel(id) }));

const save = () =>
  props.submit({
    code: code.value.trim().toUpperCase(),
    label: props.rule?.label ?? '',
    entityType: entityType.value,
    keywords: keywords.value,
    enabled: true,
  });
</script>

<template>
  <FormDialog
    :title="rule ? tr('Modifier ce code') : tr('Ajouter un code')"
    :submit-label="rule ? tr('Enregistrer') : tr('Ajouter')"
    :disabled="!code.trim()"
    :submit="save"
    @close="$emit('close')"
  >
    <UiField :label="tr('Code d’activité')">
      <input v-model="code" placeholder="59.20Z" maxlength="6" autocomplete="off" />
    </UiField>
    <UiField v-if="TYPES.length > 1" :label="tr('C’est')" group>
      <UiSegmented v-model="entityType" :options="TYPES" :label="tr('C’est')" />
    </UiField>
    <UiField
      :label="tr('Mots à trouver dans le nom')"
      :hint="tr('Facultatif. Sans mot, toutes les entreprises de ce code.')"
      group
    >
      <ChipsInput v-model="keywords" :label="tr('Mots à trouver dans le nom')" :max="10" />
    </UiField>
  </FormDialog>
</template>
