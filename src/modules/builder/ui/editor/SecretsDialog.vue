<script setup lang="ts">
/** Les clés dont un module a besoin. Écrites une fois, jamais relues : même l'IA ne les voit pas. */
import { ref } from 'vue';

import { FormDialog, UiField } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import type { Editor } from './editor';

const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ close: [] }>();
const { draft, saveSecret } = props.editor;
const secrets = draft.value?.secrets ?? [];
const typed = ref<Record<string, string>>({});

async function save(): Promise<void> {
  for (const [name, value] of Object.entries(typed.value))
    if (value.trim() && !(await saveSecret(name, value.trim()))) return;
  emit('close');
}
</script>

<template>
  <FormDialog
    :title="tr('Clés du module')"
    :hint="tr('Elles restent sur le serveur. Ni l’IA ni les pages du module ne les lisent.')"
    :submit-label="tr('Enregistrer')"
    :submit="save"
    :disabled="!Object.values(typed).some((value) => value.trim())"
    @close="emit('close')"
  >
    <UiField v-for="{ name, label, set } in secrets" :key="name" :label="label">
      <input
        v-model="typed[name]"
        type="password"
        autocomplete="off"
        :placeholder="set ? tr('Déjà en place') : ''"
      />
    </UiField>
  </FormDialog>
</template>
