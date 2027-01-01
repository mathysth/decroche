<script setup lang="ts">
/**
 * A list on the left, content on the right. On phones, one column at a time: the list, then the content full screen
 * when `open` is true (the bottom navigation hides).
 */
import { useId } from 'vue';
import { useRoute } from 'vue-router';

import { PHONE_QUERY, useMediaQuery } from '../viewport';

import { usePane, useSplit } from './layout';
import SplitColumns from './SplitColumns.vue';
import SplitToggle from './SplitToggle.vue';

const props = defineProps<{
  open: boolean;
  /** Name of the list, for screen readers */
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
