<script setup lang="ts">
/** Before the first publishing, or when the module asks for more: what it will be allowed to do */
import { computed } from 'vue';

import { FormDialog } from '../../../../sdk/components';
import { tr } from '../../../../sdk/ui';

import { liveApps, permissionText } from '../apps';
import type { Editor } from './editor';

const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ close: []; done: [] }>();
const { draft, publish } = props.editor;
const rights = computed(() => [
  ...(draft.value?.missing.permissions ?? []).map(permissionText),
  ...(draft.value?.missing.hosts ?? []).map((host) => tr('Talk to the site {host}', { host })),
  ...(draft.value?.missing.reads ?? []).map((id) =>
    tr('Read the data of “{name}”, without changing it', {
      name: tr(liveApps.value.find((app) => app.id === id)?.name ?? id),
    }),
  ),
]);
async function submit(): Promise<void> {
  if (await publish(true)) emit('done');
}
</script>

<template>
  <FormDialog
    :title="tr('Publish {name}?', { name: draft?.manifest?.name ?? '' })"
    :hint="tr('The whole team will see it. Here is what it will be able to do:')"
    :submit-label="tr('Accept and publish')"
    :submit="submit"
    @close="emit('close')"
  >
    <ul class="rights">
      <li v-for="right in rights" :key="right">{{ right }}</li>
    </ul>
    <p class="muted small">
      {{ tr('Each person only sees their own clients in it, as everywhere else.') }}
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
