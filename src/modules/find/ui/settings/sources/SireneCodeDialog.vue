<script setup lang="ts">
/** An activity code to search in Sirene: the code, what it is, and the words to find in the name */
import { ref } from 'vue';

import { ChipsInput, FormDialog, UiField, UiSegmented } from '../../../../../sdk/components';
import { kindChoices, kindLabel, tr, usualKind } from '../../../../../sdk/ui';

import type { SireneNafRule } from '../../../shared/types';

const props = defineProps<{
  /** Absent: a new code */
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
    :title="rule ? tr('Edit this code') : tr('Add a code')"
    :submit-label="rule ? tr('Save') : tr('Add')"
    :disabled="!code.trim()"
    :submit="save"
    @close="$emit('close')"
  >
    <UiField :label="tr('Activity code')">
      <input v-model="code" placeholder="59.20Z" maxlength="6" autocomplete="off" />
    </UiField>
    <UiField v-if="TYPES.length > 1" :label="tr('It’s')" group>
      <UiSegmented v-model="entityType" :options="TYPES" :label="tr('It’s')" />
    </UiField>
    <UiField
      :label="tr('Words to find in the name')"
      :hint="tr('Optional. Without any words, every company with this code.')"
      group
    >
      <ChipsInput v-model="keywords" :label="tr('Words to find in the name')" :max="10" />
    </UiField>
  </FormDialog>
</template>
