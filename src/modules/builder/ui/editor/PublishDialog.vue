<script setup lang="ts">
/** Avant la première mise en ligne, ou quand le module en demande plus : ce qu'il aura le droit de faire */
import { computed } from 'vue';

import { FormDialog } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import { permissionText } from '../apps';
import type { Editor } from './editor';

const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { draft, publish } = props.editor;
const rights = computed(() => [
  ...(draft.value?.missing.permissions ?? []).map(permissionText),
  ...(draft.value?.missing.hosts ?? []).map((host) => tr('Parler au site {host}', { host })),
]);
async function submit(): Promise<void> {
  if (await publish(true)) emit('done');
}
</script>

<template>
  <FormDialog
    :title="tr('Mettre {name} en ligne ?', { name: draft?.manifest?.name ?? '' })"
    :hint="tr('Toute l’équipe le verra. Voici ce qu’il pourra faire :')"
    :submit-label="tr('Accepter et mettre en ligne')"
    :submit="submit"
    @close="emit('close')"
  >
    <ul class="rights">
      <li v-for="right in rights" :key="right">{{ right }}</li>
    </ul>
    <p class="muted small">
      {{ tr('Chacun n’y voit que ses clients, comme partout ailleurs.') }}
    </p>
  </FormDialog>
</template>

<style scoped>
.rights {
  display: grid;
  gap: 6px;
  margin: 0;
  padding-left: 20px;
}
</style>
