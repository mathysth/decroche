<script setup lang="ts">
/**
 * Une liste à gauche, un contenu à droite. Sur téléphone, une colonne à la fois : la liste, puis le contenu en plein écran
 * quand `open` est vrai (la navigation du bas se cache).
 */
import { useId } from 'vue';
import { useRoute } from 'vue-router';

import { PHONE_QUERY, useMediaQuery } from '../viewport';

import { usePane, useSplit } from './layout';
import SplitColumns from './SplitColumns.vue';
import SplitToggle from './SplitToggle.vue';

const props = defineProps<{
  open: boolean;
  /** Nom de la liste, pour les lecteurs d'écran */
  label: string;
}>();

const { width, collapsed } = useSplit(useRoute().path.split('/')[1] ?? '');
const phone = useMediaQuery(PHONE_QUERY);
usePane(() => props.open);
const sideId = useId();
function showSidebar(): void {
  collapsed.value = false;
}
</script>

<template>
  <SplitColumns
    v-model:width="width"
    :side-id="sideId"
    :open="open"
    :label="label"
    :collapsed="collapsed"
  >
    <template #side><slot name="side" /></template>
    <slot :sidebar-collapsed="collapsed && !phone" :show-sidebar="showSidebar" />
  </SplitColumns>
  <SplitToggle v-model="collapsed" :controls="sideId" />
</template>
