<script setup lang="ts">
/**
 * A list and content, in the isolated page: its width and the button that collapses it belong to the application around
 */
import { onScopeDispose, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import PaneHead from '../layout/PaneHead.vue';
import SplitColumns from '../layout/SplitColumns.vue';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import { context, go, kitHost, splits } from './host';

const props = defineProps<{
  label: string;
  /** The content is open: on phones, it takes the list's place */
  open: boolean;
  title?: string;
  /** Module page to go back to: “” for the first one */
  back?: string;
}>();

const phone = useMediaQuery(PHONE_QUERY);
const tell = (state: object) => void kitHost().call('ui.split', state);
watch([() => props.open, phone], ([open, narrow]) => tell({ on: !narrow, open }), {
  immediate: true,
});
splits.mounted += 1;
onScopeDispose(() => {
  splits.mounted -= 1;
  tell({ on: false, open: false });
});

const width = ref(context.value.split?.width ?? 320);
let timer = 0;
watch(width, (value) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => tell({ width: value }), 200);
});
</script>

<template>
  <SplitColumns
    v-model:width="width"
    :open="open"
    :label="label"
    :collapsed="context.split?.collapsed ?? false"
  >
    <template #side><slot name="side" /></template>
    <PaneHead
      v-if="title !== undefined"
      :back="() => go(back ?? '')"
      :back-label="tr('Retour')"
      :title="title"
    >
      <template v-if="$slots.actions" #actions><slot name="actions" /></template>
    </PaneHead>
    <slot />
  </SplitColumns>
</template>
