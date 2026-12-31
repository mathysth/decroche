<script setup lang="ts">
/** Une liste et un contenu, dans la page isolée : sa largeur et le bouton qui la replie sont à l'application autour */
import { onScopeDispose, ref, watch } from 'vue';

import { tr } from '../../shared/i18n';
import PaneHead from '../layout/PaneHead.vue';
import SplitColumns from '../layout/SplitColumns.vue';
import { PHONE_QUERY, useMediaQuery } from '../viewport';
import { context, go, kitHost, splits } from './host';

const props = defineProps<{
  label: string;
  /** Le contenu est ouvert : sur téléphone, il prend la place de la liste */
  open: boolean;
  title?: string;
  /** Page du module où revenir : « » pour la première */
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
